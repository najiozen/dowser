import type { Page } from "playwright-core";
import { normalizeProfileUrl } from "@dowser/shared";
import { assertNotBlocked } from "../guard";
import { humanScroll, pause } from "../humanize";
import { S } from "../selectors";

/** "Bağlantılarım" sayfasındaki (en yeni eklenenler üstte) profil adreslerini döndürür. */
export async function getRecentConnections(page: Page): Promise<Set<string>> {
  await page.goto(S.connectionsPage, { waitUntil: "domcontentloaded" });
  await pause(2500, 4500);
  await assertNotBlocked(page);
  await humanScroll(page, 4);
  const hrefs = await page.locator(S.connectionCardLink).evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  return new Set(hrefs.map((h) => normalizeProfileUrl(h)).filter((u): u is string => !!u));
}
