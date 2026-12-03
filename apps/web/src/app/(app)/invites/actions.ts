"use server";

import { prisma } from "@dowser/db";
import { requireSession } from "@/lib/session";

/** Davetler sayfası açılınca kabul bildirimleri görülmüş sayılır (menüdeki rozet sıfırlanır) */
export async function markInvitesSeen() {
  await requireSession();
  const now = new Date().toISOString();
  await prisma.setting.upsert({ where: { key: "invitesSeenAt" }, create: { key: "invitesSeenAt", value: now }, update: { value: now } });
}
