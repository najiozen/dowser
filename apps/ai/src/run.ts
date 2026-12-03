/**
 * Bir AI görevini hemen bir kez çalıştırır (test veya sistem cron'u için):
 *   docker compose exec ai npm run task -- draft
 *   docker compose exec ai npm run task -- all
 *   docker compose exec ai npm run task -- rescore   (raporu olmayan eski puanları yeniden hesaplar)
 */
import { prisma } from "@dowser/db";
import { JOBS, withJobLock, type JobName } from "./jobs";
import { rescoreProspects } from "./tasks/score";

async function main() {
  const arg = process.argv[2] as JobName | "all" | "rescore" | undefined;
  if (arg === "rescore") {
    console.log(`Yeniden puanlama: ${await rescoreProspects()} kişi`);
    await prisma.$disconnect();
    return;
  }
  const names = arg === "all" ? (Object.keys(JOBS) as JobName[]) : arg && arg in JOBS ? [arg] : null;
  if (!names) {
    console.log(`Kullanım: npm run task -- ${Object.keys(JOBS).join("|")}|all`);
    process.exit(1);
  }
  for (const n of names) {
    const count = await withJobLock(n, JOBS[n].run);
    console.log(count === null ? `${JOBS[n].label}: şu an zamanlayıcıda çalışıyor, atlandı (biraz sonra tekrar dene)` : `${JOBS[n].label}: ${count} öğe işlendi`);
  }
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
