import { lookup } from "node:dns/promises";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { acct } from "./account";
import { config } from "./config";

type Conn = { browser: Browser | null; page: Page | null };
/** Hesap başına tarayıcı bağlantısı ve botun sekmesi (yuva N → CDP 9300+N) */
const conns = new Map<string, Conn>();
const connOf = (id: string) => conns.get(id) ?? conns.set(id, { browser: null, page: null }).get(id)!;

/**
 * Hesabın yuvasındaki gerçek Chromium'a bağlanır. Kullanıcının noVNC'den açtığı oturum
 * aynı profilde olduğundan bot, kullanıcıyla aynı çerezleri kullanır.
 * Chrome, CDP isteklerinde IP olmayan Host başlığını reddettiği için host önce IP'ye çözülür.
 */
export async function getPage(): Promise<Page> {
  const a = acct();
  const c = connOf(a.id);
  if (c.browser?.isConnected() && c.page && !c.page.isClosed()) return c.page;
  const port = config.cdpBasePort + a.slot;
  const { address } = await lookup(config.cdpHost, { family: 4 });
  await closeFrozenTabs(`${address}:${port}`);
  await closePreviousBotTab(`${address}:${port}`, a.id);
  const browser = await chromium.connectOverCDP(`http://${address}:${port}`, { timeout: 30_000 });
  c.browser = browser;
  browser.on("disconnected", () => {
    if (c.browser === browser) {
      c.browser = null;
      c.page = null;
    }
  });
  const context: BrowserContext = browser.contexts()[0] ?? (await browser.newContext());
  // Bot kendi sekmesinde çalışır; kullanıcı noVNC'den canlı izleyebilir
  const p = await context.newPage();
  p.setDefaultTimeout(20_000);
  // LinkedIn sayfaları zaman zaman 20 sn'den geç açılıyor; tek yavaş açılış art arda hata sayılıp botu durdurmasın
  p.setDefaultNavigationTimeout(45_000);
  // Sekme çökerse ya da kapanırsa bir sonraki getPage() yeni sekme açsın; ölü sekmeyle devam etmesin
  const drop = () => {
    if (c.page === p) c.page = null;
  };
  p.on("crash", () => {
    drop();
    p.close().catch(() => {});
  });
  p.on("close", drop);
  // Yarım kalmış mesaj taslağı sayfadan çıkarken "ayrılmak istiyor musunuz?" penceresi açar.
  // Dinleyici yoksa Playwright pencereyi kendisi kapatmaya çalışıyor ve yarışta hata verip worker'ı düşürüyor
  p.on("dialog", (d) => d.accept().catch(() => {}));
  c.page = p;
  await rememberBotTab(context, p, a.id);
  return p;
}

/**
 * Bot her yeniden bağlanışta (worker yeniden başlayınca, sekme çökünce) yeni sekme açıyor; eskileri açık kalıp
 * tarayıcının belleğini dolduruyordu (sayfa çökmeleri, açılmayan sayfalar). Botun sekmesinin kimliği dosyada tutulur,
 * yeni sekmeden önce eskisi kapatılır. Kullanıcının noVNC'den açtığı sekmelere dokunulmaz.
 */
const botTabFile = (id: string) => join(config.screenshotDir, "bot-tabs", `${id}.txt`);

async function closePreviousBotTab(host: string, id: string) {
  const prev = (await readFile(botTabFile(id), "utf8").catch(() => "")).trim();
  if (!prev) return;
  const r = await fetch(`http://${host}/json/close/${prev}`, { method: "PUT" }).catch(() => null);
  if (r?.ok) console.log(`Botun önceki sekmesi kapatıldı (${prev.slice(0, 8)})`);
}

async function rememberBotTab(context: BrowserContext, p: Page, id: string) {
  try {
    const cdp = await context.newCDPSession(p);
    const { targetInfo } = (await cdp.send("Target.getTargetInfo")) as { targetInfo: { targetId: string } };
    await cdp.detach().catch(() => {});
    await mkdir(dirname(botTabFile(id)), { recursive: true });
    await writeFile(botTabFile(id), targetInfo.targetId);
  } catch (e) {
    console.log(`Bot sekmesinin kimliği kaydedilemedi: ${(e as Error).message}`);
  }
}

/** Sekme ölmüşse (Target closed / crashed) bir sonraki işte yeni sekme açılır */
export function resetPage() {
  const c = conns.get(acct().id);
  if (c) c.page = null;
}

/** Hesabın bağlantısını keser; tarayıcı yuvada açık kalır */
export async function closeBrowser(id = acct().id) {
  const c = conns.get(id);
  if (!c) return;
  await c.page?.close().catch(() => {});
  // connectOverCDP ile bağlanınca close() sadece bağlantıyı keser, tarayıcıyı kapatmaz
  await c.browser?.close().catch(() => {});
  conns.delete(id);
}

export const connectedAccounts = () => [...conns.keys()];

/**
 * connectOverCDP her sekmeye bağlanıp cevap bekler; donmuş tek bir sekme (yanıt vermeyen sayfa) bütün
 * bağlantıyı zaman aşımına düşürüyor. Bağlanmadan önce her sekmeye kısa bir komut gönderilir,
 * cevap vermeyenler kapatılır.
 */
async function closeFrozenTabs(host: string) {
  const targets: { id: string; type: string; url: string; webSocketDebuggerUrl?: string }[] = await fetch(`http://${host}/json/list`)
    .then((r) => r.json())
    .catch(() => []);
  for (const t of targets) {
    if (t.type !== "page" || !t.webSocketDebuggerUrl) continue;
    const alive = await new Promise<boolean>((resolve) => {
      const ws = new WebSocket(t.webSocketDebuggerUrl!.replace(/^ws:\/\/[^/]+/, `ws://${host}`));
      const done = (ok: boolean) => {
        clearTimeout(timer);
        ws.close();
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), 8_000);
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "1" } }));
      ws.onmessage = () => done(true);
      ws.onerror = () => done(false);
    });
    if (!alive) {
      await fetch(`http://${host}/json/close/${t.id}`, { method: "PUT" }).catch(() => {});
      console.log(`Donmuş sekme kapatıldı: ${t.url}`);
    }
  }
}
