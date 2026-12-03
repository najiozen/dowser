import type { z } from "zod";
import { prisma } from "@dowser/db";
import { buildPrompt, ClaudeError, runClaude } from "./claude";
import { logAi, withinBudget } from "./log";

type CallOpts<S extends z.ZodTypeAny> = {
  task: string;
  prompt: string;
  input: unknown;
  schema: S;
  model: string;
  tools?: string[];
};

/**
 * Bütçe kontrolü + claude -p çağrısı + şema hatasında bir kez yeniden deneme + loglama.
 * Bütçe dolduysa veya iki deneme de başarısızsa null döner.
 */
export async function callAi<S extends z.ZodTypeAny>(opts: CallOpts<S>): Promise<z.infer<S> | null> {
  const budget = await withinBudget();
  if (!budget.ok) {
    await logAi("SKIPPED", opts.task, { error: budget.reason });
    return null;
  }

  // Canlı akıştaki "AI şu an" satırı; görev bitince (başarılı ya da değil) boşa döner
  await setAiActivity(opts.task);
  try {
    return await attempts(opts);
  } finally {
    await setAiActivity(null);
  }
}

const setAiActivity = (task: string | null) =>
  prisma.accountHealth.update({ where: { id: "linkedin" }, data: { aiActivity: task, aiActivitySince: new Date() } }).catch(() => {});

async function attempts<S extends z.ZodTypeAny>(opts: CallOpts<S>): Promise<z.infer<S> | null> {
  let feedback: string | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const prompt = await buildPrompt(opts.prompt, opts.input, feedback);
      const r = await runClaude({ prompt, schema: opts.schema, model: opts.model, tools: opts.tools });
      await logAi("OK", `${opts.task} (${(r.durationMs / 1000).toFixed(0)} sn)`, { costUsd: r.costUsd });
      return r.data;
    } catch (e) {
      const err = e as Error;
      await logAi("FAILED", `${opts.task} (deneme ${attempt})`, { error: err.message.slice(0, 500), costUsd: e instanceof ClaudeError ? e.costUsd : 0 });
      feedback = `ÖNCEKİ DENEMEDE HATA: ${err.message.slice(0, 300)}. Çıktıyı şemaya tam uygun ver.`;
    }
  }
  return null;
}
