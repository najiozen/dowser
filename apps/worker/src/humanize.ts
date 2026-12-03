import type { Locator, Page } from "playwright-core";
import { prisma } from "@dowser/db";
import { acct } from "./account";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Kullanıcı botu durdurduğunda süren iş (davet, mesaj, arama) bir sonraki adımda bırakılır */
export class PausedError extends Error {
  constructor() {
    super("Bot durduruldu, süren iş bırakıldı");
  }
}

const pausedCache = new Map<string, { at: number; paused: boolean }>();

/**
 * Hesap duraklatıldıysa PausedError fırlatır. Her tıklama, yazma ve beklemede çağrılır; böylece "Durdur" süren işi
 * de keser (yalnız iki iş arasında değil). Veritabanı en fazla saniyede bir sorulur. Hesap bağlamı yoksa (probe) atlanır.
 */
export async function checkPaused() {
  let id: string;
  try {
    id = acct().id;
  } catch {
    return;
  }
  const c = pausedCache.get(id);
  let paused = c?.paused ?? false;
  if (!c || Date.now() - c.at > 1000) {
    const h = await prisma.accountHealth.findUnique({ where: { id }, select: { paused: true } }).catch(() => null);
    paused = !!h?.paused;
    pausedCache.set(id, { at: Date.now(), paused });
  }
  if (paused) throw new PausedError();
}

/** Hesap arayüz dışında (ör. oturum açılınca kendiliğinden) başlatıldıysa önbellekteki duraklatma bilgisi atılır */
export const forgetPaused = (id: string) => pausedCache.delete(id);

/** Kısa, doğal duraklama (okuma, fare hareketi vb.) */
export const pause = async (min = 600, max = 1800) => {
  await sleep(rand(min, max));
  await checkPaused();
};

/** Sayfayı insan gibi parça parça aşağı kaydırır (lazy-load içerikleri de yükler). */
export async function humanScroll(page: Page, steps = 4) {
  for (let i = 0; i < steps; i++) {
    await checkPaused();
    await page.mouse.wheel(0, rand(300, 700));
    await pause(400, 1200);
  }
}

/** Metni tuş tuş, değişken hızla yazar. */
export async function humanType(target: Locator, text: string) {
  await checkPaused();
  await target.click();
  await pause(300, 800);
  let i = 0;
  for (const ch of text) {
    if (++i % 15 === 0) await checkPaused();
    await target.pressSequentially(ch, { delay: rand(35, 110) });
    if (ch === " " && Math.random() < 0.08) await pause(300, 900);
  }
}

/** Elemana fareyle gidip tıklar. */
export async function humanClick(target: Locator, timeout?: number) {
  await checkPaused();
  await target.scrollIntoViewIfNeeded({ timeout });
  await target.hover({ timeout });
  await pause(250, 700);
  // Gönder gibi geri alınamaz tıklamalardan hemen önce son kontrol
  pausedCache.clear();
  await checkPaused();
  await target.click({ timeout });
}
