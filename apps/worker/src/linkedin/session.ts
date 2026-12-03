import type { Page } from "playwright-core";
import { assertNotBlocked } from "../guard";
import { S } from "../selectors";

// Çıkış yapılmış ya da doğrulama istenen sayfalar
const loggedOutUrl = (url: string) =>
  /\/(login|uas\/login|signup|authwall|checkpoint|challenge)\b/.test(url) || url.startsWith("https://www.linkedin.com/home");

/** Ana akışı açar ve giriş yapılmış mı bakar. Checkpoint/kısıtlama varsa BlockedError fırlatır. */
export async function checkSession(page: Page): Promise<{ ok: boolean; name: string | null }> {
  await page.goto("https://www.linkedin.com/feed/", { waitUntil: "domcontentloaded" });
  // pause() duraklatılmış hesapta checkPaused ile fırlatır; "Giriş bekleniyor" kontrolü bitsin diye düz bekleme
  await page.waitForTimeout(1500 + Math.random() * 1500);
  if (loggedOutUrl(page.url())) return { ok: false, name: null };
  await assertNotBlocked(page);

  // Ağ yavaşken üst menü hiç çizilmeyebiliyor; akıştaki profil kartı da girişin kanıtı
  // (çıkış yapılmışsa /feed/ zaten login/authwall'a yönlenir, yukarıda yakalanır)
  const loggedIn = () =>
    page
      .getByRole("button", { name: S.navMeButton })
      .or(page.locator(S.navMe))
      .or(page.locator(S.feedMeLink).filter({ hasText: /\S/ }))
      .first()
      // isVisible() beklemez; üst menü sayfa açıldıktan birkaç saniye sonra çiziliyor
      .waitFor({ state: "visible", timeout: 20_000 })
      .then(() => true, () => false);

  let ok = await loggedIn();
  if (!ok) {
    if (loggedOutUrl(page.url())) return { ok: false, name: null };
    // Yönlenme yok ama sayfa eksik yüklendi: bir kez yenile, yine olmazsa hata say (hemen duraklatma yok)
    await page.reload({ waitUntil: "domcontentloaded" });
    if (loggedOutUrl(page.url())) return { ok: false, name: null };
    ok = await loggedIn();
    if (!ok) throw new Error("Oturum doğrulanamadı: sayfa eksik yüklendi");
  }

  // Ad önce akıştaki profil kartından, olmazsa üst menüden okunur
  const feedName = (
    await page
      .locator(S.feedMeLink)
      .filter({ hasText: /\S/ })
      .first()
      .innerText({ timeout: 8_000 })
      .catch(() => "")
  ).split("\n")[0];
  const name =
    feedName.trim() ||
    (await page.locator(S.navMeName).first().getAttribute("alt", { timeout: 2_000 }).catch(() => null)) ||
    (await page.locator(S.navMeLabel).first().getAttribute("aria-label", { timeout: 2_000 }).catch(() => null))?.replace(/\s+(Me|Ben)$/, "") ||
    null;
  return { ok, name: name?.trim() || null };
}
