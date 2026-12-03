import type { Page } from "playwright-core";
import { normalizeProfileUrl, type CampaignFilters } from "@dowser/shared";
import { assertNotBlocked } from "../guard";
import { humanScroll, pause } from "../humanize";
import { S } from "../selectors";

export type SearchHit = { linkedinUrl: string; fullName: string; headline: string | null; location: string | null };

const quote = (s: string) => (/\s/.test(s) ? `"${s}"` : s);

/**
 * Kampanya filtrelerinden standart LinkedIn kişi arama URL'si üretir.
 * Not: Sales Navigator sonuç sayfası farklı DOM'a sahip; ayrıştırıcısı yazılana kadar kullanılmaz.
 */
export function buildSearchUrl(filters: CampaignFilters, page: number): string {
  const parts: string[] = [];
  if (filters.titles.length) parts.push(`(${filters.titles.map(quote).join(" OR ")})`);
  if (filters.keywords.trim()) parts.push(filters.titles.length ? `(${filters.keywords.trim()})` : filters.keywords.trim());
  const u = new URL("https://www.linkedin.com/search/results/people/");
  u.searchParams.set("keywords", parts.join(" AND "));
  u.searchParams.set("origin", "GLOBAL_SEARCH_HEADER");
  if (page > 1) u.searchParams.set("page", String(page));
  return u.toString();
}

const NOISE =
  /^(•\s*)?(1st|2nd|3rd\+?|1\.|2\.|3\.\+?)(\s+degree connection)?$|^(connect|message|follow|bağlantı kur|mesaj|takip et|pending|beklemede)$|^(view .* profile|.* profilini görüntüle)$|^status is |^(current|geçmiş|past|şu anki):|mutual connection|ortak bağlantı|^provides services/i;

/** Bir arama kartının metin satırlarından isim / unvan / lokasyon çıkarır. */
export function parseResultCard(lines: string[]): { fullName: string; headline: string | null; location: string | null } | null {
  const clean = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l && !NOISE.test(l));
  // LinkedIn isimleri bazen iki kez yazar ("Ahmet Yılmaz" + "Ahmet Yılmaz'ın profilini görüntüle")
  const unique = clean.filter((l, i) => clean.indexOf(l) === i);
  const fullName = unique[0]?.replace(/\s*[•·].*$/, "").trim();
  if (!fullName || /^linkedin (member|üyesi)$/i.test(fullName)) return null;
  return { fullName, headline: unique[1] ?? null, location: unique[2] ?? null };
}

const fold = (s: string) => s.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");

/** Lokasyon filtresi verilmişse, kart lokasyonu bunlardan birini içermeli. */
export function matchesLocation(location: string | null, wanted: string[]): boolean {
  if (!wanted.length) return true;
  if (!location) return false;
  const loc = fold(location);
  return wanted.some((w) => loc.includes(fold(w)));
}

export async function searchPeople(page: Page, filters: CampaignFilters, pageNo: number): Promise<{ hits: SearchHit[]; exhausted: boolean }> {
  await page.goto(buildSearchUrl(filters, pageNo), { waitUntil: "domcontentloaded" });
  await pause(2000, 4000);
  await assertNotBlocked(page);
  const bodyText = await page.locator("main").innerText().catch(() => "");
  if (S.searchNoResultsText.test(bodyText)) return { hits: [], exhausted: true };
  await humanScroll(page, 3);

  const cards = page.locator(S.searchResultItem);
  const count = await cards.count();
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    const href = await card.locator(S.searchResultProfileLink).first().getAttribute("href").catch(() => null);
    const url = href ? normalizeProfileUrl(href) : null;
    if (!url || seen.has(url)) continue;
    const parsed = parseResultCard((await card.innerText().catch(() => "")).split("\n"));
    if (!parsed) continue;
    seen.add(url);
    hits.push({ linkedinUrl: url, ...parsed });
  }
  return { hits: hits.filter((h) => matchesLocation(h.location, filters.locations)), exhausted: count === 0 };
}
