"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@dowser/db";
import { INVITE_NOTE_MAX } from "@dowser/shared";
import { requireSession } from "@/lib/session";

export async function approveMessage(id: string, body: string) {
  const s = await requireSession();
  const msg = await prisma.message.findUniqueOrThrow({ where: { id } });
  const text = body.trim();
  if (!text) throw new Error("Mesaj boş olamaz");
  if (msg.kind === "INVITE_NOTE" && text.length > INVITE_NOTE_MAX) throw new Error(`Davet notu en fazla ${INVITE_NOTE_MAX} karakter olabilir`);
  await prisma.$transaction([
    prisma.message.update({ where: { id }, data: { body: text, status: "APPROVED", approvedBy: s.email, approvedAt: new Date() } }),
    ...(msg.kind === "INVITE_NOTE"
      ? [prisma.prospect.update({ where: { id: msg.prospectId }, data: { status: "INVITE_PENDING" } })]
      : []),
  ]);
  revalidatePath("/queue");
}

/** Davet notu kullanılmadan gönderilir (aylık not hakkı bittiğinde) */
export async function approveWithoutNote(ids: string[]) {
  const s = await requireSession();
  const msgs = await prisma.message.findMany({ where: { id: { in: ids }, status: "DRAFT", kind: "INVITE_NOTE" } });
  await prisma.$transaction([
    prisma.message.updateMany({
      where: { id: { in: msgs.map((m) => m.id) } },
      data: { status: "APPROVED", withoutNote: true, approvedBy: s.email, approvedAt: new Date() },
    }),
    prisma.prospect.updateMany({ where: { id: { in: msgs.map((m) => m.prospectId) } }, data: { status: "INVITE_PENDING" } }),
  ]);
  revalidatePath("/queue");
}

export async function rejectMessage(id: string, rewrite: boolean) {
  const s = await requireSession();
  const msg = await prisma.message.update({
    where: { id },
    data: { status: "REJECTED", approvedBy: s.email, error: rewrite ? "REWRITE_REQUESTED" : null },
  });
  // Yeniden yazdırma istenmediyse kişi bu kampanyadan çıkarılır
  if (!rewrite) await prisma.prospect.update({ where: { id: msg.prospectId }, data: { status: "DISQUALIFIED" } });
  revalidatePath("/queue");
}

export async function approveAll(ids: string[]) {
  const s = await requireSession();
  const msgs = await prisma.message.findMany({ where: { id: { in: ids }, status: "DRAFT" } });
  const valid = msgs.filter((m) => m.kind !== "INVITE_NOTE" || m.body.length <= INVITE_NOTE_MAX);
  await prisma.$transaction([
    prisma.message.updateMany({ where: { id: { in: valid.map((m) => m.id) } }, data: { status: "APPROVED", approvedBy: s.email, approvedAt: new Date() } }),
    prisma.prospect.updateMany({
      where: { id: { in: valid.filter((m) => m.kind === "INVITE_NOTE").map((m) => m.prospectId) } },
      data: { status: "INVITE_PENDING" },
    }),
  ]);
  revalidatePath("/queue");
}
