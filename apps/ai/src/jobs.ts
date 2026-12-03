import { prisma } from "@dowser/db";
import { classifyReplies } from "./tasks/classify";
import { draftMessages } from "./tasks/draft";
import { researchCompanies } from "./tasks/research";
import { scoreProspects } from "./tasks/score";

export const JOBS = {
  classify: { label: "Cevap sınıflandırma", run: classifyReplies },
  research: { label: "Şirket araştırması", run: researchCompanies },
  score: { label: "Aday puanlama", run: scoreProspects },
  draft: { label: "Mesaj yazımı", run: draftMessages },
} as const;
export type JobName = keyof typeof JOBS;

/**
 * Aynı işin iki süreçte aynı anda çalışmasını önler (zamanlayıcı ve elle `npm run task`). Aynı anda çalışınca
 * iki süreç aynı kişileri seçip çift taslak yazıyordu. Kilit Setting tablosunda; süreç çökerse 60 dk sonra düşer.
 */
export async function withJobLock(name: JobName, fn: () => Promise<number>): Promise<number | null> {
  const key = `aiJobLock:${name}`;
  const got = await prisma.$queryRaw<{ key: string }[]>`
    INSERT INTO "Setting" (key, value, "updatedAt") VALUES (${key}, to_jsonb(${String(process.pid)}::text), now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()
    WHERE "Setting"."updatedAt" < now() - interval '60 minutes'
    RETURNING key`;
  if (!got.length) return null;
  try {
    return await fn();
  } finally {
    await prisma.setting.delete({ where: { key } }).catch(() => {});
  }
}

let chain: Promise<unknown> = Promise.resolve();
const queued = new Set<JobName>();

/**
 * İşleri sırayla çalıştırır (aynı anda tek claude -p). Aynı iş zaten kuyruktaysa tekrar eklenmez.
 */
export function enqueue(name: JobName): Promise<number> {
  if (queued.has(name)) return Promise.resolve(0);
  queued.add(name);
  const p = chain.then(async () => {
    try {
      const n = await withJobLock(name, JOBS[name].run);
      if (n === null) {
        console.log(`… ${JOBS[name].label}: başka bir süreçte çalışıyor, bu tur atlandı`);
        return 0;
      }
      if (n) console.log(`✓ ${JOBS[name].label}: ${n} öğe`);
      return n;
    } catch (e) {
      console.error(`✗ ${JOBS[name].label}:`, e);
      return 0;
    } finally {
      queued.delete(name);
    }
  });
  chain = p;
  return p;
}
