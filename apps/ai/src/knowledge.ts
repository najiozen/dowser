import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config";

/** Gerçek bilgi bankası (git'e girmez) ve depodaki kurgusal örnek */
export const KNOWLEDGE_FILE = "company.md";
export const KNOWLEDGE_EXAMPLE = "knowledge.example.md";

/**
 * Kullanılacak bilgi bankası dosyası:
 *  1. KNOWLEDGE_FILE ortam değişkeni (mutlak yol ya da knowledge klasörüne göre)
 *  2. knowledge/company.md
 *  3. knowledge/knowledge.example.md (kurgusal örnek şirket)
 */
export function resolveKnowledgeFile(dir: string, override = "", exists: (p: string) => boolean = existsSync): { file: string; isExample: boolean } {
  if (override.trim()) return { file: path.resolve(dir, override.trim()), isExample: false };
  const real = path.join(dir, KNOWLEDGE_FILE);
  if (exists(real)) return { file: real, isExample: false };
  return { file: path.join(dir, KNOWLEDGE_EXAMPLE), isExample: true };
}

let warned = false;

/** Bilgi bankasının metni. Her çağrıda yeniden okunur; dosya değişince servisi yeniden başlatmak gerekmez */
export async function loadKnowledge(): Promise<string> {
  const { file, isExample } = resolveKnowledgeFile(config.knowledgeDir, config.knowledgeFile);
  if (isExample && !warned) {
    warned = true;
    console.warn(`Bilgi bankası bulunamadı (${path.join(config.knowledgeDir, KNOWLEDGE_FILE)}); kurgusal örnek kullanılıyor: ${file}`);
  }
  return readFile(file, "utf8");
}
