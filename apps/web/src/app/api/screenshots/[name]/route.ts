import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const DIR = process.env.SCREENSHOT_DIR ?? "/data/screenshots";

/** Worker'ın hata anında aldığı ekran görüntülerini gösterir (middleware oturum ister). */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[\w.-]+\.png$/.test(name)) return new Response("Geçersiz dosya adı", { status: 400 });
  try {
    const file = await readFile(path.join(DIR, name));
    return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" } });
  } catch {
    return new Response("Bulunamadı", { status: 404 });
  }
}
