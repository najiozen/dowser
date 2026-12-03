/**
 * Tarayıcı konteynerindeki hesap yuvalarının kontrolü (docker/browser/control.py).
 * Yuva N: noVNC 6080+N, CDP 9300+N.
 */
const base = () => process.env.BROWSER_CONTROL_URL ?? "http://browser:7000";

export const NOVNC_BASE_PORT = 6080;
export const CDP_BASE_PORT = 9300;
export const MAX_SLOTS = 20;

export type SlotState = { slot: number; state: string };

export async function listSlots(): Promise<SlotState[]> {
  const r = await fetch(`${base()}/slots`, { signal: AbortSignal.timeout(5_000) });
  if (!r.ok) throw new Error(`Tarayıcı kontrol servisi: HTTP ${r.status}`);
  return ((await r.json()) as { slots: SlotState[] }).slots;
}

async function act(slot: number, action: "start" | "stop", wipe = false) {
  const r = await fetch(`${base()}/slots/${slot}/${action}${wipe ? "?wipe=1" : ""}`, { method: "POST", signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Yuva ${slot} ${action === "start" ? "açılamadı" : "kapatılamadı"}: HTTP ${r.status}`);
}
export const startSlot = (slot: number) => act(slot, "start");
export const stopSlot = (slot: number) => act(slot, "stop");
/** Yuvayı kapatır ve tarayıcı profilini (LinkedIn oturumu dahil) siler */
export const wipeSlot = (slot: number) => act(slot, "stop", true);

/** noVNC adresi. NOVNC_URL_TEMPLATE içindeki {port} yuvanın portuyla değişir (uzak kurulumda reverse proxy adresi verilebilir) */
export function novncUrl(slot: number, template = process.env.NOVNC_URL_TEMPLATE): string {
  const t = template || "http://localhost:{port}/vnc.html?autoconnect=1&resize=scale";
  return t.replaceAll("{port}", String(NOVNC_BASE_PORT + slot)).replaceAll("{slot}", String(slot));
}

/** İlk boş yuva; hepsi doluysa null */
export function freeSlot(used: (number | null)[]): number | null {
  for (let i = 0; i < MAX_SLOTS; i++) if (!used.includes(i)) return i;
  return null;
}
