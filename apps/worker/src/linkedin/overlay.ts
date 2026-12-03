import type { Page } from "playwright-core";
import { pause } from "../humanize";
import { S } from "../selectors";

/**
 * Sayfanın üstünde açık kalan sohbet pencerelerini kapatır. LinkedIn son sohbeti sayfa açılınca yeniden
 * açabiliyor; pencere profildeki "Mesaj gönder / Daha fazla" düğmelerinin üstüne biniyor ve menü tıklanamıyor.
 * 2026 arayüzünde pencere gölge DOM'da (#interop-outlet); Playwright locator'ları gölge DOM'u deler.
 * Kapat düğmesinin aria-label'ı yok, adı gizli yazıdan geliyor: "... kişisiyle tartışmanızı kapatın".
 */
export async function closeChatWindows(page: Page) {
  const close = page
    .locator(S.chatHeaderControl)
    .filter({ hasText: S.chatCloseText })
    .or(page.getByRole("button", { name: S.chatCloseText }))
    .filter({ visible: true });
  for (let i = 0; i < 5; i++) {
    const btn = close.first();
    if (!(await btn.isVisible().catch(() => false))) return;
    await btn.click().catch(() => {});
    await pause(500, 1000);
  }
}
