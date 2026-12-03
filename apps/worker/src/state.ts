import { prisma } from "@dowser/db";
import { getLimits, getUsage, getWorkingHours } from "@dowser/db/settings";
import { canPerform, isWithinWorkingHours } from "@dowser/shared";
import { acct } from "./account";
import { config } from "./config";
import type { SchedulerState } from "./scheduler";

/** Bu hesabın sorumlu olduğu kişiler: daveti bu hesaptan gitmiş olanlar */
export const mine = () => ({ senderAccount: acct().id });

/** Bu hesabın gönderebileceği davetler: henüz kimseye atanmamış ya da bu hesaba atanmış kişiler */
export const invitable = () => ({ status: "INVITE_PENDING" as const, OR: [{ senderAccount: null }, { senderAccount: acct().id }] });

export const ACTIVE_CONVERSATION = ["CONNECTED", "MESSAGED", "REPLIED", "MEETING"] as const;

/**
 * Gönderilecek mesajlar: önce onaylı cevaplar (canlı sohbet, diziye bağlı değil),
 * sonra zamanı gelmiş ve kişinin mevcut adımına ait dizi mesajları.
 */
export async function dueMessages(now = new Date()) {
  const replies = await prisma.message.findMany({
    where: { status: "APPROVED", direction: "OUTBOUND", kind: "REPLY", prospect: { ...mine(), status: { notIn: ["OPTED_OUT", "LOST", "DISQUALIFIED"] } } },
    orderBy: { approvedAt: "asc" },
    take: 20,
    include: { prospect: { include: { campaign: true, company: true } } },
  });
  const rows = await prisma.message.findMany({
    where: {
      status: "APPROVED",
      direction: "OUTBOUND",
      kind: { in: ["FIRST_MESSAGE", "FOLLOW_UP"] },
      prospect: { ...mine(), status: { in: ["CONNECTED", "MESSAGED"] }, OR: [{ nextActionAt: null }, { nextActionAt: { lte: now } }] },
    },
    orderBy: { approvedAt: "asc" },
    take: 50,
    include: { prospect: { include: { campaign: true, company: true } } },
  });
  return [...replies, ...rows.filter((m) => m.step === m.prospect.sequenceStep)];
}

/** LinkedIn'in haftalık davet sınırı hesaba özeldir; eski tek hesaplı kayıt anahtarı korunur */
export const cooldownKey = () => (acct().id === "linkedin" ? "inviteCooldownUntil" : `inviteCooldownUntil:${acct().id}`);

export async function inviteCooldownUntil(): Promise<Date | null> {
  const row = await prisma.setting.findUnique({ where: { key: cooldownKey() } });
  const v = row?.value as string | null | undefined;
  return v ? new Date(v) : null;
}

/** Kampanya başına profili okunmamış aday havuzu küçüldüyse arama yapılacak kampanya */
export async function campaignNeedingSearch(exclude: string[] = []) {
  const campaigns = await prisma.campaign.findMany({
    where: { active: true, searchExhausted: false, id: { notIn: exclude } },
    orderBy: [{ lastSearchAt: { sort: "asc", nulls: "first" } }],
  });
  for (const c of campaigns) {
    const pool = await prisma.prospect.count({ where: { campaignId: c.id, status: "FOUND", profileFetchedAt: null } });
    if (pool < config.minUnfetchedPool) return c;
  }
  return null;
}

export async function gatherState(now = new Date()): Promise<SchedulerState> {
  const [health, limits, wh, usage, cooldown] = await Promise.all([
    prisma.accountHealth.findUniqueOrThrow({ where: { id: acct().id } }),
    getLimits(),
    getWorkingHours(),
    getUsage(acct().id),
    inviteCooldownUntil(),
  ]);
  const warm = health.warmupStartedAt;
  const [approvedInvites, due, invitedCount, activeConversations, unfetchedProspects, needSearch, readyTargets] = await Promise.all([
    acct().canInvite ? prisma.message.count({ where: { status: "APPROVED", kind: "INVITE_NOTE", prospect: invitable() } }) : 0,
    dueMessages(now),
    prisma.prospect.count({ where: { ...mine(), status: "INVITED" } }),
    prisma.prospect.count({ where: { ...mine(), status: { in: [...ACTIVE_CONVERSATION] } } }),
    acct().canRead ? prisma.prospect.count({ where: { status: "FOUND", profileFetchedAt: null, campaign: { active: true } } }) : 0,
    acct().canRead ? campaignNeedingSearch() : null,
    acct().canRead ? prisma.campaignTarget.count({ where: { status: "READY", campaign: { active: true } } }) : 0,
  ]);

  return {
    now,
    paused: health.paused,
    sessionOk: health.sessionOk,
    withinHours: isWithinWorkingHours(now, wh),
    lastSessionCheckAt: health.lastCheckAt,
    lastInboxScanAt: health.lastInboxScanAt,
    lastAcceptanceCheckAt: health.lastAcceptanceCheckAt,
    approvedInvites,
    dueMessages: due.length,
    invitedCount,
    activeConversations,
    unfetchedProspects,
    readyTargets,
    campaignNeedsSearch: !!needSearch,
    allow: {
      invite:
        (!cooldown || cooldown <= now) &&
        canPerform("INVITE", { today: usage.invitesToday, thisWeek: usage.invitesWeek }, limits, warm, now).ok,
      message: canPerform("MESSAGE", { today: usage.messagesToday }, limits, warm, now).ok,
      view: canPerform("VIEW_PROFILE", { today: usage.viewsToday }, limits, warm, now).ok,
      search: canPerform("SEARCH", { today: usage.searchesToday }, limits, warm, now).ok,
    },
    every: { sessionMin: config.sessionCheckEveryMin, inboxMin: config.inboxScanEveryMin, acceptanceMin: config.acceptanceCheckEveryMin },
  };
}
