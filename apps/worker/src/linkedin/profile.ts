import type { Page } from "playwright-core";
import { normalizeCompanyUrl } from "@dowser/shared";
import { assertNotBlocked } from "../guard";
import { humanScroll, pause } from "../humanize";
import { S } from "../selectors";

export type ProfileData = {
  fullName: string | null;
  headline: string | null;
  location: string | null;
  degree: string | null;
  about: string | null;
  companyName: string | null;
  companyUrl: string | null;
  /** Sayfanın ham metni (AI'a verilir) */
  text: string;
};

const txt = async (page: Page, sel: string) =>
  (await page.locator(sel).first().innerText({ timeout: 3_000 }).catch(() => ""))
    .replace(/\s+\n/g, "\n")
    .trim() || null;

const EMPLOYMENT = /\s+·\s+(full-time|part-time|self-employed|freelance|contract|internship|seasonal|tam zamanlı|yarı zamanlı|serbest|sözleşmeli|stajyer|mevsimlik)\b.*$/i;
const ONGOING = /\b(present|halen|hâlâ|günümüz|devam ediyor)\b/i;

/**
 * Üst kartta güncel şirket yoksa link deneyim bölümünden gelir: satırlar "Unvan", "ŞİRKET · Full-time", "Tarih".
 * İlk satır unvandır; şirket "· çalışma türü" satırındadır. Deneyim bitmişse güncel şirket yok sayılır.
 */
export function companyFromExperienceLink(text: string): string | null {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const typed = lines.find((l) => EMPLOYMENT.test(l));
  if (!typed) return lines[0];
  return ONGOING.test(text) ? typed.replace(EMPLOYMENT, "").trim() || null : null;
}

export async function fetchProfile(page: Page, url: string): Promise<ProfileData> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await pause(2000, 4500);
  await assertNotBlocked(page);
  await humanScroll(page, 5);
  // Deneyim/eğitim kartları ancak görünüme gelince yüklenir
  const anchors = page.locator(S.profileLazyAnchors);
  for (let i = 0, n = await anchors.count(); i < n; i++) {
    await anchors.nth(i).scrollIntoViewIfNeeded({ timeout: 3_000 }).catch(() => {});
    await pause(700, 1500);
  }

  // Üst karttaki görünür <p>'ler sırayla: "· 1st", başlık, konum, ...
  const topLines = (await page.locator(S.profileTopCard).first().locator("p").filter({ visible: true }).allInnerTexts().catch(() => []))
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const degreeAt = topLines.findIndex((l) => /^·\s*\d/.test(l));
  const headline = topLines.slice(degreeAt + 1).find((l) => !l.startsWith("·")) ?? null;

  // "You both work at …" vurgu linki de şirkete gider; onu değil şirket adının yazdığı linki al
  const companyLink = page.locator(S.profileCompanyLink).filter({ hasText: /\S/ }).filter({ hasNotText: S.profileCompanyNoise }).first();
  const companyHref = await companyLink.getAttribute("href", { timeout: 3_000 }).catch(() => null);
  const companyLabel = await companyLink.getAttribute("aria-label").catch(() => null);
  const companyButtonText = (await page.locator(S.profileCompanyButton).filter({ visible: true }).first().innerText({ timeout: 2_000 }).catch(() => ""))
    .split("\n")[0]
    .trim();
  const companyName =
    companyButtonText ||
    companyLabel?.replace(/^(current company|mevcut şirket|şu anki şirket)\s*:\s*/i, "").replace(/\.\s*click.*$/i, "").trim() ||
    companyFromExperienceLink(await companyLink.innerText().catch(() => ""));

  const about = await txt(page, S.profileAboutSection);
  const experience = await txt(page, S.profileExperienceSection);
  const top = await txt(page, S.profileTopCard);

  return {
    fullName: await txt(page, S.profileName),
    headline,
    location: await txt(page, S.profileLocation),
    degree: (await txt(page, S.profileDegree))?.replace(/[^\w.+]/g, "") ?? null,
    about: about?.replace(/^(About|Hakkında)\s*/i, "").slice(0, 2500) ?? null,
    companyName,
    companyUrl: companyHref ? normalizeCompanyUrl(companyHref) : null,
    text: [top, about, experience].filter(Boolean).join("\n\n").slice(0, 8000),
  };
}
