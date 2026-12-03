import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveKnowledgeFile } from "./knowledge";

describe("resolveKnowledgeFile", () => {
  const dir = "/srv/knowledge";
  it("gerçek dosya varsa onu kullanır", () => {
    expect(resolveKnowledgeFile(dir, "", () => true)).toEqual({ file: path.join(dir, "company.md"), isExample: false });
  });
  it("gerçek dosya yoksa örneğe düşer", () => {
    expect(resolveKnowledgeFile(dir, "", () => false)).toEqual({ file: path.join(dir, "knowledge.example.md"), isExample: true });
  });
  it("ortam değişkeni her şeyden önce gelir", () => {
    expect(resolveKnowledgeFile(dir, "other.md", () => false).file).toBe(path.join(dir, "other.md"));
    expect(resolveKnowledgeFile(dir, "/etc/kb.md", () => false).file).toBe("/etc/kb.md");
  });
});
