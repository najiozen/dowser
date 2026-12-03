import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { config } from "./config";
import { loadKnowledge } from "./knowledge";

export type ClaudeResult<T> = { data: T; costUsd: number; durationMs: number };

export class ClaudeError extends Error {
  constructor(
    message: string,
    public costUsd = 0,
  ) {
    super(message);
  }
}

/** Görev prompt'u + JSON girdi → claude -p'ye stdin ile verilecek tam metin */
export async function buildPrompt(promptName: string, input: unknown, extra?: string) {
  const template = await readFile(path.join(config.promptsDir, `${promptName}.md`), "utf8");
  return `${template.trim()}\n\n${extra ? `${extra}\n\n` : ""}## GİRDİ\n\`\`\`json\n${JSON.stringify(input, null, 2)}\n\`\`\`\n`;
}

/**
 * claude -p'yi headless çalıştırır, yapılandırılmış çıktıyı (--json-schema) zod ile doğrular.
 * - Bilgi bankası: knowledge/company.md (yoksa knowledge.example.md) sistem prompt'una eklenir
 * - Araçlar: yalnızca `tools` listesindekiler; diğerleri sormadan reddedilir (dontAsk)
 */
export async function runClaude<S extends z.ZodTypeAny>(opts: {
  prompt: string;
  schema: S;
  model: string;
  tools?: string[];
  maxBudgetUsd?: number;
}): Promise<ClaudeResult<z.infer<S>>> {
  const tools = opts.tools ?? [];
  const knowledge = await loadKnowledge();
  const jsonSchema = zodToJsonSchema(opts.schema, { $refStrategy: "none", target: "jsonSchema7" });
  const args = [
    "-p",
    "--output-format", "json",
    "--model", opts.model,
    "--json-schema", JSON.stringify(jsonSchema),
    "--append-system-prompt", knowledge,
    "--tools", tools.join(","),
    ...(tools.length ? ["--allowedTools", tools.join(",")] : []),
    "--permission-mode", "dontAsk",
    "--max-budget-usd", String(opts.maxBudgetUsd ?? config.maxBudgetUsdPerCall),
    "--no-session-persistence",
    "--strict-mcp-config",
  ];

  const started = Date.now();
  const stdout = await new Promise<string>((resolve, reject) => {
    const child = spawn(config.claudeBin, args, { cwd: config.knowledgeDir, env: process.env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new ClaudeError(`claude -p zaman aşımı (${config.timeoutMs / 1000} sn)`));
    }, config.timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new ClaudeError(`claude çalıştırılamadı: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !out) reject(new ClaudeError(`claude çıkış kodu ${code}: ${err.slice(0, 500)}`));
      else resolve(out);
    });
    child.stdin.end(opts.prompt);
  });

  let json: { is_error?: boolean; subtype?: string; result?: string; structured_output?: unknown; total_cost_usd?: number };
  try {
    json = JSON.parse(stdout);
  } catch {
    throw new ClaudeError(`claude çıktısı JSON değil: ${stdout.slice(0, 300)}`);
  }
  const costUsd = json.total_cost_usd ?? 0;
  if (json.is_error || json.subtype !== "success") {
    throw new ClaudeError(`claude hata döndürdü (${json.subtype}): ${String(json.result ?? "").slice(0, 300)}`, costUsd);
  }
  const parsed = opts.schema.safeParse(json.structured_output);
  if (!parsed.success) throw new ClaudeError(`Çıktı şemaya uymuyor: ${parsed.error.message.slice(0, 300)}`, costUsd);
  return { data: parsed.data, costUsd, durationMs: Date.now() - started };
}
