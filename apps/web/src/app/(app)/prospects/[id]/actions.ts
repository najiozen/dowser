"use server";

import { revalidatePath } from "next/cache";
import { prisma, type ProspectStatus } from "@dowser/db";
import { PROSPECT_STATUS_LABELS } from "@dowser/shared";
import { requireSession } from "@/lib/session";

export async function setProspectStatus(form: FormData) {
  await requireSession();
  const id = String(form.get("id"));
  const status = String(form.get("status"));
  if (!(status in PROSPECT_STATUS_LABELS)) throw new Error("Geçersiz durum");
  const p = await prisma.prospect.update({ where: { id }, data: { status: status as ProspectStatus } });
  // İletişim istemeyen kişi bir daha hiçbir kampanyada aranmaz
  if (status === "OPTED_OUT") {
    await prisma.blacklist.upsert({
      where: { kind_value: { kind: "PERSON", value: p.linkedinUrl } },
      update: {},
      create: { kind: "PERSON", value: p.linkedinUrl, reason: "İletişim istemiyor" },
    });
    await prisma.message.updateMany({ where: { prospectId: id, status: { in: ["DRAFT", "APPROVED"] } }, data: { status: "REJECTED" } });
  }
  revalidatePath(`/prospects/${id}`);
}
