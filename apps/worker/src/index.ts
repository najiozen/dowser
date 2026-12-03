import type { Page } from "playwright-core";
import { prisma } from "@dowser/db";
import { getLimits, getSenderAccountId } from "@dowser/db/settings";
import { humanDelayMs, startSlot } from "@dowser/shared";
import { acct, roleLabel, runAs, type Account } from "./account";
import { closeBrowser, getPage, resetPage } from "./browser";
import { config } from "./config";
import { BlockedError, handleBlocked } from "./guard";
import { PausedError, sleep } from "./humanize";
import { logAction, pauseBot, raiseAlert, screenshot, setActivity } from "./log";
import { chooseTask, type Task } from "./scheduler";
import { gatherState } from "./state";
import * as tasks from "./tasks";

const RUNNERS: Record<Exclude<Task, "IDLE">, (page: Page) => Promise<unknown>> = {
  SESSION_CHECK: tasks.runSessionCheck,
  INVITE: tasks.runInvite,
  MESSAGE: tasks.runMessage,
  INBOX_SCAN: tasks.runInboxScan,
  ACCEPTANCE_CHECK: tasks.runAcceptanceCheck,
  ENRICH_PROFILE: tasks.runEnrichProfile,
  TARGET_SEARCH: tasks.runTargetSearch,
  SEARCH: tasks.runSearch,
};

/** Art arda bu kadar beklenmedik hata olursa (muhtemelen LinkedIn arayüzü değişti) o hesap durur */
const MAX_CONSECUTIVE_FAILURES = 5;
/** Sekme ölmüş demek; yeni sekmeyle devam edilir */
const DEAD_TAB = /Target page, context or browser has been closed|Target crashed|Page crashed/i;
/**
 * İnternet/DNS kopması: LinkedIn'le ilgisi yok, hesabı durdurmak gereksiz. Hata sayacına katılmaz;
 * artan aralıklarla (2, 4, 8 … en fazla 15 dk) yeniden denenir, 15 dakikayı geçerse bir kez uyarı verilir.
 */
const NETWORK = /net::ERR_(NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|NETWORK_CHANGED|CONNECTION_(RESET|REFUSED|CLOSED|TIMED_OUT|FAILED)|TIMED_OUT|ADDRESS_UNREACHABLE|PROXY_CONNECTION_FAILED)/;
let stopping = false;

/** Canlı akışta gösterilen iş adları */
const TASK_LABELS: Record<Exclude<Task, "IDLE">, string> = {
  SESSION_CHECK: "LinkedIn oturumu kontrol ediliyor",
  INVITE: "Bağlantı daveti gönderiliyor",
  MESSAGE: "Mesaj gönderiliyor",
  INBOX_SCAN: "Gelen kutusu taranıyor",
  ACCEPTANCE_CHECK: "Kabul edilen davetlere bakılıyor",
  ENRICH_PROFILE: "Profil okunuyor",
  TARGET_SEARCH: "Hedef şirkette kişi aranıyor",
  SEARCH: "Yeni aday aranıyor",
};

const after = (ms: number) => new Date(Date.now() + ms);

type LoopState = { n: number; offlineSince: Date | null; offlineWarned: boolean };

async function runOnce(failures: LoopState): Promise<number> {
  const state = await gatherState();
  const { task, reason } = chooseTask(state);
  if (task === "IDLE") {
    await setActivity(null, reason, after(config.idleTickSec * 1000));
    return config.idleTickSec * 1000;
  }

  let page: Page | null = null;
  try {
    page = await getPage();
  } catch (e) {
    await logAction("SYSTEM", "FAILED", { error: `Bot tarayıcısına bağlanılamadı: ${(e as Error).message}` });
    await setActivity(null, "Bot tarayıcısına bağlanılamadı, tekrar denenecek", after(60_000));
    return 60_000;
  }

  console.log(`→ [${acct().label}] ${task} (${reason})`);
  await setActivity(TASK_LABELS[task], reason);
  try {
    await RUNNERS[task](page);
    failures.n = 0;
    if (failures.offlineSince) {
      await logAction("SYSTEM", "OK", { detail: `İnternet bağlantısı geri geldi (${Math.round((Date.now() - failures.offlineSince.getTime()) / 60_000)} dk kesinti)` });
      failures.offlineSince = null;
      failures.offlineWarned = false;
    }
  } catch (e) {
    if (e instanceof PausedError) {
      // Yarım kalan pencereyi (davet notu, mesaj kutusu) kapat; iş onaylı hâliyle sırada kalır, bot açılınca baştan denenir
      await page.keyboard.press("Escape").catch(() => {});
      await logAction("SYSTEM", "SKIPPED", { detail: `${task}: bot durduruldu, süren iş yarıda bırakıldı` });
      await setActivity(null, "Bot duraklatıldı");
      return config.idleTickSec * 1000;
    }
    if (e instanceof BlockedError) {
      await handleBlocked(page, e);
      await setActivity(null, `Bot durduruldu: ${e.reason}`);
      return config.idleTickSec * 1000;
    }
    const err = e as Error;
    if (NETWORK.test(err.message)) {
      failures.offlineSince ??= new Date();
      const downMin = (Date.now() - failures.offlineSince.getTime()) / 60_000;
      const wait = Math.min(15, 2 ** Math.max(1, Math.ceil(Math.log2(downMin + 1)))) * 60_000;
      await logAction("SYSTEM", "FAILED", { detail: task, error: `İnternet/DNS bağlantısı yok, ${wait / 60_000} dk sonra tekrar denenecek: ${err.message.split("\n")[0].slice(0, 200)}` });
      if (downMin >= 15 && !failures.offlineWarned) {
        failures.offlineWarned = true;
        await raiseAlert("WARNING", "İnternet bağlantısı yok", "Bot tarayıcısı 15 dakikadır LinkedIn'e ulaşamıyor. Bot durdurulmadı; bağlantı gelince kendiliğinden devam eder.");
      }
      await setActivity(null, "İnternet bağlantısı bekleniyor", after(wait));
      return wait;
    }
    failures.n++;
    if (DEAD_TAB.test(err.message)) resetPage();
    await logAction("SYSTEM", "FAILED", { detail: task, error: err.message.slice(0, 500), screenshot: await screenshot(page, task.toLowerCase()) });
    if (failures.n >= MAX_CONSECUTIVE_FAILURES) {
      await pauseBot(`Art arda ${failures.n} hata (son: ${task})`);
      await raiseAlert("CRITICAL", "Bot çok fazla hata aldı ve durdu", "Worker loglarını ve ekran görüntülerini kontrol edin; tarayıcı sekmesi çökmüş ya da LinkedIn arayüzü değişmiş olabilir.");
      failures.n = 0;
    }
  }
  // Oturum kontrolü hafif bir işlem; diğerlerinden sonra insan benzeri uzun bekleme
  const wait = task === "SESSION_CHECK" ? 10_000 : humanDelayMs(await getLimits());
  await setActivity(null, task === "SESSION_CHECK" ? "Sıradaki işe geçiliyor" : "İki iş arasında insan benzeri bekleme", after(wait));
  return wait;
}

/** Hesabın güncel bağlamı: gönderici Ayarlar'dan okunur, değişirse bir sonraki turda geçerli olur */
async function contextOf(id: string): Promise<Account | null> {
  const [row, sender] = await Promise.all([prisma.accountHealth.findUnique({ where: { id } }), getSenderAccountId()]);
  if (!row || row.slot == null) return null;
  const canInvite = sender === id;
  const a = { id, slot: row.slot, label: row.label || row.accountName || id, canInvite, canRead: !canInvite };
  const role = roleLabel(a);
  if (row.role !== role) await prisma.accountHealth.update({ where: { id }, data: { role } });
  return a;
}

/** Bir hesabın sonsuz döngüsü; hesap silinince ya da yuvası kaldırılınca biter */
async function accountLoop(id: string) {
  const failures: LoopState = { n: 0, offlineSince: null, offlineWarned: false };
  let announced = false;
  while (!stopping) {
    const a = await contextOf(id).catch(() => undefined);
    if (a === null) break;
    let wait = 30_000;
    if (a) {
      wait = await runAs(a, async () => {
        if (!announced) {
          announced = true;
          await logAction("SYSTEM", "OK", { detail: `Hesap döngüsü başladı: ${a.label} · ${roleLabel(a)}${config.dryRun ? " (kuru çalıştırma)" : ""}` });
        }
        return runOnce(failures);
      }).catch(async (e) => {
        console.error(`[${a.label}] döngü hatası:`, e);
        return 30_000;
      });
    }
    // Uzun beklemeleri parçalara bölerek kapanma sinyaline hızlı tepki ver
    for (let waited = 0; waited < wait && !stopping; waited += 1000) await sleep(1000);
  }
  await closeBrowser(id);
  console.log(`Hesap döngüsü bitti: ${id}`);
}

const loops = new Map<string, Promise<void>>();

/** Veritabanındaki her yuvalı hesap için döngü açar; yuvası tarayıcı konteynerinde kapalıysa açtırır */
async function syncAccounts() {
  const rows = await prisma.accountHealth.findMany({ where: { slot: { not: null } }, select: { id: true, slot: true } });
  for (const r of rows) {
    if (loops.has(r.id)) continue;
    await startSlot(r.slot!).catch((e) => console.error(`Yuva ${r.slot} açılamadı:`, (e as Error).message));
    loops.set(
      r.id,
      accountLoop(r.id).finally(() => loops.delete(r.id)),
    );
  }
}

async function heartbeat() {
  await prisma.accountHealth.updateMany({ where: { id: { in: [...loops.keys()] } }, data: { workerHeartbeat: new Date() } }).catch(() => {});
}

async function main() {
  await prisma.accountHealth.upsert({ where: { id: "linkedin" }, update: {}, create: { id: "linkedin", slot: 0 } });
  console.log(`Worker başladı. DRY_RUN=${config.dryRun}`);
  await syncAccounts();
  await heartbeat();
  const hb = setInterval(heartbeat, 30_000);
  // Arayüzden eklenen hesaplar yarım dakika içinde çalışmaya başlar
  while (!stopping) {
    for (let i = 0; i < 30 && !stopping; i++) await sleep(1000);
    await syncAccounts().catch((e) => console.error("Hesap senkronu:", e));
  }
  clearInterval(hb);
}

async function shutdown() {
  stopping = true;
  console.log("Worker kapanıyor…");
  await prisma.accountHealth.updateMany({ where: { id: { in: [...loops.keys()] } }, data: { activity: null, activityDetail: "Worker kapatıldı" } }).catch(() => {});
  await Promise.race([Promise.all(loops.values()), sleep(10_000)]);
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

main();
