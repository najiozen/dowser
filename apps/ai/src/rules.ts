import { INVITE_NOTE_MAX } from "@dowser/shared";

/** AI'ın bazen eklediği tırnakları / "Mesaj:" başlıklarını temizler. */
export function cleanBody(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^(mesaj|message|nachricht|davet notu)\s*:\s*/i, "");
  if (/^["“”'].*["“”']$/s.test(s)) s = s.slice(1, -1).trim();
  return s.replace(/\n{3,}/g, "\n\n");
}

const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/[^\p{L} ]/gu, "").replace(/\s+/g, " ").trim();

/** Mesajlar imzasız gider. AI yine de sona gönderenin adını ya da eski imzayı yazdıysa o satır atılır */
export function stripSignature(body: string, names: (string | null | undefined)[]): string {
  const sigs = names.filter((n): n is string => !!n?.trim()).map(fold);
  const lines = body.trimEnd().split("\n");
  const raw = (lines[lines.length - 1] ?? "").trim();
  const last = fold(raw);
  // "Jane Doe" ya da "Jane Doe · Acme Commerce" gibi kısa imza satırı; adla başlayan cümleye dokunulmaz
  const isSig = (s: string) => s === last || (last.startsWith(s) && raw.length <= 60 && !/[.?!,;:]$/.test(raw) && !/\s(olarak|ile|için)\s/i.test(raw));
  if (lines.length > 1 && last && sigs.some(isSig)) {
    lines.pop();
    // Adın üstündeki "Saygılarımla," gibi kapanış da imzanın parçası
    while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length > 1 && /^(saygılarımla|sevgilerimle|selamlar|best regards|kind regards|regards|mit freundlichen grüßen|viele grüße),?$/i.test(lines[lines.length - 1].trim())) lines.pop();
  }
  return lines.join("\n").trimEnd();
}

type SentLike = { direction: string; status: string; dryRun?: boolean; sentAt: Date | null };

/**
 * Gelen mesajdan sonra gönderilmiş bir mesajımız (bot ya da kullanıcının LinkedIn'den elle yazdığı) varsa
 * kişiye zaten cevap verilmiştir; yeni cevap taslağı gereksiz
 */
export const answeredAfter = (inboundAt: Date, messages: SentLike[]) =>
  messages.some((m) => m.direction === "OUTBOUND" && m.status === "SENT" && !m.dryRun && !!m.sentAt && m.sentAt > inboundAt);

export type DraftDecision = { status: "DRAFT" | "APPROVED"; warning: string | null };

/** "example.com, docs.example.com" → ["example.com", "docs.example.com"] (ALLOWED_LINK_DOMAINS) */
export function parseDomains(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[\s,]+/)
    .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, ""))
    .filter(Boolean);
}

/** Linkin alan adı izinli listedeki bir alan adı ya da onun alt alan adı mı */
export function isAllowedLink(link: string, domains: string[]): boolean {
  let host: string;
  try {
    host = new URL(link).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * Otomatik modda geçerli taslak doğrudan onaylanır.
 * Kural ihlali varsa (uzunluk, boş, link/fiyat şüphesi) otomatik modda bile insan onayına düşer.
 * İzinli link alanları ALLOWED_LINK_DOMAINS ortam değişkeninden gelir; toplantı linki her zaman izinlidir.
 */
export function decideDraft(
  kind: string,
  body: string,
  mode: "APPROVAL" | "AUTO",
  meetingLink: string,
  allowedDomains: string[] = parseDomains(process.env.ALLOWED_LINK_DOMAINS),
): DraftDecision {
  const warnings: string[] = [];
  if (!body) warnings.push("Boş mesaj");
  if (kind === "INVITE_NOTE" && body.length > INVITE_NOTE_MAX) warnings.push(`Davet notu ${body.length} karakter (en fazla ${INVITE_NOTE_MAX})`);
  if (kind !== "INVITE_NOTE" && body.length > 1500) warnings.push("Mesaj çok uzun");
  const links = (body.match(/https?:\/\/\S+/g) ?? []).filter((l) => !meetingLink || !l.startsWith(meetingLink));
  if (links.some((l) => !isAllowedLink(l, allowedDomains))) warnings.push("Bilinmeyen link içeriyor");
  if (/(\d[\d.,]*\s*(tl|₺|usd|\$|eur|€))|(₺|€)\s*\d/i.test(body)) warnings.push("Fiyat içeriyor olabilir");
  const warning = warnings.length ? warnings.join("; ") : null;
  return { status: mode === "AUTO" && !warning ? "APPROVED" : "DRAFT", warning };
}

export type ReplyClass = "INTERESTED" | "LATER" | "NOT_INTERESTED" | "REFERRAL" | "QUESTION" | "OTHER";

export type ReplyActions = {
  prospectStatus: "OPTED_OUT" | "LOST" | null;
  blacklist: boolean;
  hotLead: boolean;
  createReplyDraft: boolean;
};

/** Sınıflandırılan cevaba göre yapılacaklar. Cevap taslakları her zaman insan onayına düşer. */
export function replyActions(cls: ReplyClass, optOut: boolean, hasSuggestion: boolean): ReplyActions {
  if (optOut) return { prospectStatus: "OPTED_OUT", blacklist: true, hotLead: false, createReplyDraft: false };
  return {
    prospectStatus: cls === "NOT_INTERESTED" ? "LOST" : null,
    blacklist: cls === "NOT_INTERESTED",
    hotLead: cls === "INTERESTED" || cls === "QUESTION" || cls === "REFERRAL",
    createReplyDraft: hasSuggestion,
  };
}
