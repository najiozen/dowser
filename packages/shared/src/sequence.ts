import type { SequenceStep } from "./schemas";

const DAY = 86_400_000;

/**
 * Bir adım gönderildikten sonra kişinin bir sonraki adımı ne zaman alacağı.
 * Dizi bittiyse nextStep=null döner.
 */
export function afterStepSent(sequence: SequenceStep[], sentStep: number, now: Date): { nextStep: number | null; nextActionAt: Date | null } {
  const next = sequence.find((s) => s.step === sentStep + 1);
  if (!next) return { nextStep: null, nextActionAt: null };
  return { nextStep: next.step, nextActionAt: new Date(now.getTime() + next.delayDays * DAY) };
}

/** Davet kabul edildiğinde ilk mesajın zamanı (dizideki 1. adım). */
export function afterConnected(sequence: SequenceStep[], now: Date) {
  return afterStepSent(sequence, 0, now);
}

/** Kişi bu durumdayken dizi ilerlemez (cevap verdi, toplantı, vazgeçti…). */
export const SEQUENCE_STOP_STATUSES = ["REPLIED", "MEETING", "WON", "LOST", "OPTED_OUT", "DISQUALIFIED"] as const;

/** LinkedIn profil URL'sini tek biçime getirir: https://www.linkedin.com/in/<slug>/ */
export function normalizeProfileUrl(raw: string): string | null {
  try {
    const u = new URL(raw, "https://www.linkedin.com");
    const m = u.pathname.match(/^\/in\/([^/]+)/);
    if (!m) return null;
    return `https://www.linkedin.com/in/${decodeURIComponent(m[1]).toLowerCase()}/`;
  } catch {
    return null;
  }
}

/** LinkedIn şirket URL'sini tek biçime getirir: https://www.linkedin.com/company/<slug>/ */
export function normalizeCompanyUrl(raw: string): string | null {
  try {
    const u = new URL(raw, "https://www.linkedin.com");
    const m = u.pathname.match(/^\/(company|school|showcase)\/([^/]+)/);
    if (!m) return null;
    return `https://www.linkedin.com/${m[1]}/${decodeURIComponent(m[2]).toLowerCase()}/`;
  } catch {
    return null;
  }
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/\b(a\.?s\.?|ltd\.?|sti\.?|san\.?|tic\.?|inc\.?|gmbh|llc)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type BlacklistEntry = { kind: "COMPANY" | "PERSON" | "DOMAIN"; value: string };

/** Kişi/şirket kara listede mi? Şirket adı Türkçe karakter ve unvan eklerinden bağımsız karşılaştırılır. */
export function matchBlacklist(
  entries: BlacklistEntry[],
  target: { profileUrl?: string | null; companyName?: string | null; website?: string | null },
): BlacklistEntry | null {
  const profile = target.profileUrl ? normalizeProfileUrl(target.profileUrl) : null;
  const company = target.companyName ? fold(target.companyName) : null;
  let host: string | null = null;
  try {
    host = target.website ? new URL(target.website.startsWith("http") ? target.website : `https://${target.website}`).hostname.replace(/^www\./, "") : null;
  } catch {}
  for (const e of entries) {
    if (e.kind === "PERSON" && profile && normalizeProfileUrl(e.value) === profile) return e;
    if (e.kind === "COMPANY" && company && fold(e.value) && company.includes(fold(e.value))) return e;
    if (e.kind === "DOMAIN" && host) {
      const d = e.value.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase();
      if (host === d || host.endsWith(`.${d}`)) return e;
    }
  }
  return null;
}
