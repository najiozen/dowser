import path from "node:path";

const root = path.resolve(__dirname, "..");

export const config = {
  claudeBin: process.env.CLAUDE_BIN ?? "claude",
  /** claude -p bu klasörde çalışır. Bilgi bankası dosyası knowledge.ts ile seçilir */
  knowledgeDir: path.join(root, "knowledge"),
  /** Bilgi bankası dosyası (mutlak ya da knowledgeDir'e göre). Boşsa company.md, o da yoksa knowledge.example.md */
  knowledgeFile: process.env.KNOWLEDGE_FILE ?? "",
  promptsDir: path.join(root, "prompts"),
  timezone: process.env.TZ ?? "Europe/Istanbul",
  models: {
    research: process.env.AI_MODEL_RESEARCH ?? "sonnet",
    score: process.env.AI_MODEL_SCORE ?? "haiku",
    draft: process.env.AI_MODEL_DRAFT ?? "sonnet",
    classify: process.env.AI_MODEL_CLASSIFY ?? "sonnet",
  },
  /** Tek çağrı için üst sınırlar */
  maxBudgetUsdPerCall: Number(process.env.AI_MAX_USD_PER_CALL ?? 1),
  timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 10 * 60_000),
  batch: { research: 3, score: 8, draft: 6, classify: 10 },
  /** node-cron ifadeleri (İstanbul saati) */
  cron: {
    classify: process.env.AI_CRON_CLASSIFY ?? "*/10 * * * *",
    draft: process.env.AI_CRON_DRAFT ?? "5-59/10 7-19 * * 1-5",
    score: process.env.AI_CRON_SCORE ?? "*/15 * * * *",
    research: process.env.AI_CRON_RESEARCH ?? "*/30 * * * *",
  },
};
