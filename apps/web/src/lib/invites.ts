import { prisma } from "@dowser/db";

/** Davetler sayfasına son bakılma zamanı; bundan sonraki kabuller "yeni" sayılır */
export async function getInvitesSeenAt(): Promise<Date | null> {
  const row = await prisma.setting.findUnique({ where: { key: "invitesSeenAt" } });
  return typeof row?.value === "string" ? new Date(row.value) : null;
}

/** Son bakıştan beri kabul edilen davet sayısı (menüdeki bildirim rozeti) */
export async function countUnseenAcceptances(): Promise<number> {
  const seenAt = await getInvitesSeenAt();
  return prisma.actionLog.count({
    where: { type: "ACCEPTANCE_CHECK", result: "OK", prospectId: { not: null }, ...(seenAt ? { createdAt: { gt: seenAt } } : {}) },
  });
}
