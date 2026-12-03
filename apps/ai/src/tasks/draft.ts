import { prisma, type Prisma } from "@dowser/db";
import { getAiSettings, getSenderAccountId } from "@dowser/db/settings";
import { campaignFiltersSchema, draftMessageResultSchema, resultsOf, sequenceSchema } from "@dowser/shared";
import { config } from "../config";
import { cleanBody, decideDraft, stripSignature } from "../rules";
import { callAi } from "../runner";

const prospectInclude = {
  company: true,
  campaign: true,
  messages: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.ProspectInclude;
type P = Prisma.ProspectGetPayload<{ include: typeof prospectInclude }>;

/** Bu adım için zaten bekleyen/gönderilmiş/başarısız bir mesaj varsa yeniden yazılmaz */
const BLOCKING = ["DRAFT", "APPROVED", "SENT", "FAILED"];
const hasActive = (p: P, step: number, kind?: string) =>
  p.messages.some((m) => m.direction === "OUTBOUND" && m.step === step && (!kind || m.kind === kind) && BLOCKING.includes(m.status));

/**
 * Taslak yazılacak kişiler:
 *  - puanı eşiği geçmiş (SCORED) ve davet notu olmayanlar → INVITE_NOTE
 *  - bağlantı kurulmuş, dizideki sıradaki adımı için mesajı olmayanlar → FIRST_MESSAGE / FOLLOW_UP
 * "Yeniden yazdır" denen taslaklar REJECTED olduğu için doğal olarak yeniden seçilir.
 */
const DAY = 86_400_000;
const isPartner = (p: P) => campaignFiltersSchema.catch(campaignFiltersSchema.parse({})).parse(p.campaign!.filters).audience === "PARTNER";

/**
 * İş ortağı kampanyalarında şirket başına aynı anda tek kişiyle temas kurulur. Şirkette başka biriyle süren bir temas
 * varsa (taslak/onaylı davet, bekleyen davet, açık sohbet, son 14 günde mesaj) yeni kişiye davet yazılmaz.
 * Kabul edilmeyen davet 21 gün, cevapsız biten dizi 14 gün sonra şirketi serbest bırakır.
 */
export async function busyCompanies(companyIds: string[], now = new Date()): Promise<Set<string>> {
  if (!companyIds.length) return new Set();
  const rows = await prisma.prospect.findMany({
    where: {
      companyId: { in: companyIds },
      OR: [
        { status: { in: ["INVITE_PENDING", "CONNECTED", "REPLIED", "MEETING", "WON"] } },
        { status: "INVITED", lastContactAt: { gt: new Date(now.getTime() - 21 * DAY) } },
        { status: "MESSAGED", OR: [{ nextActionAt: { not: null } }, { lastContactAt: { gt: new Date(now.getTime() - 14 * DAY) } }] },
        { messages: { some: { direction: "OUTBOUND", kind: "INVITE_NOTE", status: { in: ["DRAFT", "APPROVED"] } } } },
      ],
    },
    select: { companyId: true },
  });
  return new Set(rows.map((r) => r.companyId!));
}

export async function pickDraftTargets(limit: number) {
  const scored = (
    await prisma.prospect.findMany({
      where: { status: "SCORED", campaign: { active: true } },
      orderBy: { score: "desc" },
      take: limit * 4,
      include: prospectInclude,
    })
  ).filter((p) => !hasActive(p, 0, "INVITE_NOTE"));
  // Puan sırasıyla gidildiği için her şirketin en uygun kişisi seçilir
  const busy = await busyCompanies([...new Set(scored.filter((p) => p.companyId && isPartner(p)).map((p) => p.companyId!))]);
  const invites = scored.filter((p) => {
    if (!p.companyId || !isPartner(p)) return true;
    if (busy.has(p.companyId)) return false;
    busy.add(p.companyId);
    return true;
  });

  const sequenced = (
    await prisma.prospect.findMany({
      where: { status: { in: ["CONNECTED", "MESSAGED"] }, campaign: { active: true } },
      orderBy: { nextActionAt: { sort: "asc", nulls: "first" } },
      take: limit * 3,
      include: prospectInclude,
    })
  ).filter((p) => {
    const step = sequenceSchema.catch([]).parse(p.campaign!.sequence).find((s) => s.step === p.sequenceStep);
    return step && step.kind !== "INVITE_NOTE" && !hasActive(p, p.sequenceStep);
  });

  // Bağlantı kurmuş kişilere yazmak, yeni davetlerden önceliklidir
  return [...sequenced, ...invites].slice(0, limit);
}

export async function draftMessages(): Promise<number> {
  const targets = await pickDraftTargets(config.batch.draft);
  if (!targets.length) return 0;
  const [ai, accounts, senderId] = await Promise.all([
    getAiSettings(),
    prisma.accountHealth.findMany({ select: { id: true, accountName: true } }),
    getSenderAccountId(),
  ]);
  // Mesaj, kişiye daveti gönderen hesaptan gider; AI kendini o hesabın sahibi olarak tanıtır. Mesajlar imzasızdır
  const nameOf = (id: string | null) => accounts.find((a) => a.id === (id ?? "linkedin"))?.accountName;
  // Davet henüz gönderilmediyse gönderecek hesap: Ayarlar'da seçilen gönderici
  const inviter = senderId ?? "linkedin";

  const input = targets.map((p) => {
    const seq = sequenceSchema.catch([]).parse(p.campaign!.sequence);
    const isInvite = p.status === "SCORED";
    const step = isInvite ? 0 : p.sequenceStep;
    const seqStep = seq.find((s) => s.step === step);
    const kind = isInvite ? "INVITE_NOTE" : (seqStep?.kind ?? "FOLLOW_UP");
    return {
      prospectId: p.id,
      kind,
      step,
      guidance: seqStep?.guidance ?? "",
      language: p.campaign!.language,
      audience: campaignFiltersSchema.catch(campaignFiltersSchema.parse({})).parse(p.campaign!.filters).audience,
      offering: p.campaign!.offering || p.suggestedOffering || null,
      prospect: { fullName: p.fullName, headline: p.headline, location: p.location, about: p.about, profileText: p.profileText?.slice(0, 2500) ?? null, scoreReason: p.scoreReason },
      company: p.company && { name: p.company.name, industry: p.company.industry, employeeCount: p.company.employeeCount, signals: p.company.signals, researchNote: p.company.researchNote },
      conversation: p.messages
        .filter((m) => m.status === "SENT" || m.status === "RECEIVED")
        .map((m) => ({ from: m.direction === "INBOUND" ? "aday" : "biz", kind: m.kind, body: m.body })),
      rejectedDrafts: p.messages.filter((m) => m.status === "REJECTED" && m.step === step && m.kind === kind).map((m) => m.body),
      sender: nameOf(p.senderAccount ?? inviter) ?? null,
      meetingLink: ai.meetingLink || null,
    };
  });

  const out = await callAi({
    task: `Mesaj yazımı (${targets.length})`,
    prompt: "draft-message",
    input,
    schema: resultsOf(draftMessageResultSchema),
    model: config.models.draft,
  });
  if (!out) return 0;

  let created = 0;
  for (const item of input) {
    const r = out.results.find((x) => x.prospectId === item.prospectId);
    const p = targets.find((x) => x.id === item.prospectId)!;
    if (!r) continue;
    const body = stripSignature(cleanBody(r.body), [item.sender, ai.signature]);
    const decision = decideDraft(item.kind, body, p.campaign!.mode, ai.meetingLink);
    await prisma.$transaction([
      prisma.message.create({
        data: {
          prospectId: p.id,
          direction: "OUTBOUND",
          kind: item.kind as "INVITE_NOTE" | "FIRST_MESSAGE" | "FOLLOW_UP",
          step: item.step,
          body,
          status: decision.status,
          aiReason: decision.warning ? `⚠ ${decision.warning}. ${r.reason}` : r.reason,
          ...(decision.status === "APPROVED" ? { approvedBy: "AI (otomatik mod)", approvedAt: new Date() } : {}),
        },
      }),
      ...(decision.status === "APPROVED" && item.kind === "INVITE_NOTE"
        ? [prisma.prospect.update({ where: { id: p.id }, data: { status: "INVITE_PENDING" } })]
        : []),
    ]);
    created++;
  }
  return created;
}
