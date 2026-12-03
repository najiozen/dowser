import type { Page } from "playwright-core";
import { prisma } from "@dowser/db";
import { logAction, pauseBot, raiseAlert, screenshot } from "./log";
import { acct } from "./account";
import { config } from "./config";
import { S } from "./selectors";

export class BlockedError extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}

/** Oturum düştü, güvenlik doğrulaması istendi veya kısıtlama uyarısı çıktıysa fırlatır. */
export async function assertNotBlocked(page: Page) {
  const url = page.url();
  if (/\/(checkpoint|authwall)\b/.test(url)) throw new BlockedError("LinkedIn güvenlik doğrulaması istiyor (checkpoint)");
  if (/\/(login|uas\/login|signup)\b/.test(url)) throw new BlockedError("LinkedIn oturumu kapanmış");
  const body = await page.locator("body").innerText({ timeout: 5_000 }).catch(() => "");
  if (S.restrictionText.test(body)) throw new BlockedError("LinkedIn olağandışı etkinlik / kısıtlama uyarısı gösterdi");
  // Mesajlaşma sayfasında 0x0 boyutlu görünmez bir reCAPTCHA iframe'i hep var; yalnız görünen captcha engeldir
  if (await page.locator(S.captchaFrame).filter({ visible: true }).count()) throw new BlockedError("Captcha çıktı");
}

/** Engel algılandığında: ekran görüntüsü al, botu durdur, kritik uyarı oluştur. */
export async function handleBlocked(page: Page | null, err: BlockedError) {
  const shot = page ? await screenshot(page, "blocked") : undefined;
  await pauseBot(err.reason);
  await prisma.accountHealth.update({
    where: { id: acct().id },
    data: { sessionOk: !/oturum/i.test(err.reason) },
  });
  await raiseAlert("CRITICAL", "Bot durduruldu", `${err.reason}. LinkedIn Bağlantısı ekranından kontrol edip botu yeniden başlatın.`);
  await logAction("SYSTEM", "BLOCKED", { error: err.reason, screenshot: shot });
}
