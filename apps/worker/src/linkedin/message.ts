import type { Page } from "playwright-core";
import { assertNotBlocked } from "../guard";
import { checkPaused, humanClick, pause, rand } from "../humanize";
import { S } from "../selectors";
import { closeChatWindows } from "./overlay";

export type MessageResult = "SENT" | "DRY_RUN" | "NOT_CONNECTED" | "COMPOSER_NOT_FOUND";

/** 1. derece bağlantıya profil sayfasındaki "Mesaj" butonu üzerinden mesaj gönderir. */
export async function sendMessage(page: Page, profileUrl: string, body: string, dryRun: boolean): Promise<MessageResult> {
  await page.goto(profileUrl, { waitUntil: "domcontentloaded" });
  await pause(2500, 5000);
  await assertNotBlocked(page);
  // Başka birinin açık kalmış sohbet penceresine yazılmasın
  await closeChatWindows(page);

  const top = page.locator("main section").first();
  const btn = top.getByRole("button", { name: S.messageButton }).or(top.getByRole("link", { name: S.messageButton })).filter({ visible: true }).first();
  if (!(await btn.isVisible().catch(() => false))) return "NOT_CONNECTED";
  // 2026 arayüzünde "Mesaj" /messaging/compose/ linki; tıklayınca sayfa boş kalıyor, adresi doğrudan açmak çalışıyor
  const href = await btn.getAttribute("href").catch(() => null);
  if (href?.includes("/messaging/compose")) {
    await page.goto(new URL(href, "https://www.linkedin.com").toString(), { waitUntil: "domcontentloaded" });
    await pause(2500, 4500);
    await assertNotBlocked(page);
  } else {
    await humanClick(btn);
    await pause(1500, 3000);
  }

  const composer = page.locator(S.msgComposer).last();
  // isVisible() beklemez; kutu sayfa açıldıktan birkaç saniye sonra yükleniyor
  if (!(await composer.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false))) return "COMPOSER_NOT_FOUND";
  await composer.click();
  // Önceden kalmış taslak varsa temizle
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await pause(400, 900);

  // Enter mesajı gönderebileceği için satır sonları Shift+Enter ile yazılır
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    await checkPaused();
    // Yavaş yazım varsayılan 20 sn sınırını aşıyor; süre satır uzunluğuna göre verilir
    if (lines[i]) await composer.pressSequentially(lines[i], { delay: rand(30, 95), timeout: 15_000 + lines[i].length * 150 });
    if (i < lines.length - 1) await page.keyboard.press("Shift+Enter");
    if (Math.random() < 0.3) await pause(400, 1400);
  }
  await pause(1000, 2500);

  if (dryRun) {
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Delete");
    await closeOverlay(page);
    return "DRY_RUN";
  }

  const send = page.locator(S.msgSendButton).filter({ visible: true }).last();
  // Buton metin yazılana kadar disabled; etkinleşmeden tıklanırsa mesaj gitmez
  let enabled = false;
  for (let i = 0; i < 10 && !enabled; i++) {
    enabled = await send.isEnabled().catch(() => false);
    if (!enabled) await page.waitForTimeout(500);
  }
  if (!enabled) return "COMPOSER_NOT_FOUND";
  await humanClick(send);
  await pause(1500, 3000);
  await assertNotBlocked(page);
  await closeOverlay(page);
  return "SENT";
}

async function closeOverlay(page: Page) {
  await closeChatWindows(page);
}
