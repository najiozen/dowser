/**
 * Seçici test aracı: LinkedIn'de SADECE OKUMA yapar ve ne çıkardığını ekrana basar.
 * LinkedIn arayüzü değiştiğinde selectors.ts'i düzeltmek için kullanılır.
 *
 *   docker compose exec worker npm run probe -w @dowser/worker -- session
 *   docker compose exec worker npm run probe -w @dowser/worker -- search '("Genel Müdür" OR CFO) AND ERP'
 *   docker compose exec worker npm run probe -w @dowser/worker -- profile https://www.linkedin.com/in/xxx/
 *   docker compose exec worker npm run probe -w @dowser/worker -- inbox "Ad Soyad"
 *   docker compose exec worker npm run probe -w @dowser/worker -- connections
 *
 * Varsayılan hesap ana hesaptır (linkedin); başka hesap için: PROBE_ACCOUNT=<hesap id> ortam değişkeni.
 */
import { prisma } from "@dowser/db";
import { runAs } from "./account";
import { closeBrowser, getPage } from "./browser";
import { getRecentConnections } from "./linkedin/acceptance";
import { foldName, scanInbox } from "./linkedin/inbox";
import { fetchProfile } from "./linkedin/profile";
import { searchPeople } from "./linkedin/search";
import { checkSession } from "./linkedin/session";

async function probe() {
  const [cmd, arg] = process.argv.slice(2);
  const page = await getPage();
  let out: unknown;
  switch (cmd) {
    case "session":
      out = await checkSession(page);
      break;
    case "search":
      out = await searchPeople(page, { keywords: arg ?? "", titles: [], industries: [], locations: [], companySizes: [], audience: "CUSTOMER" }, 1);
      break;
    case "profile":
      out = await fetchProfile(page, arg);
      break;
    case "inbox":
      out = await scanInbox(page, new Set([foldName(arg ?? "")]), 10);
      break;
    case "connections":
      out = [...(await getRecentConnections(page))];
      break;
    default:
      console.log("Kullanım: probe session|search <kelimeler>|profile <url>|inbox <isim>|connections");
  }
  console.log(JSON.stringify(out, null, 2));
  await closeBrowser();
}


async function main() {
  const id = process.env.PROBE_ACCOUNT ?? "linkedin";
  const row = await prisma.accountHealth.findUnique({ where: { id } });
  if (row?.slot == null) throw new Error(`Hesap bulunamadı ya da yuvası yok: ${id}`);
  // Okuma aracı; gönderici yetkisi gerekmez
  await runAs({ id, slot: row.slot, label: row.label || row.accountName || id, canRead: true, canInvite: false }, probe);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
