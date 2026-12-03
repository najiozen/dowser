"use server";

import { revalidatePath } from "next/cache";
import { prisma, type BlacklistKind } from "@dowser/db";
import { aiSettingsSchema, limitsSchema, workingHoursSchema } from "@dowser/shared";
import { requireSession } from "@/lib/session";

const num = (f: FormData, k: string) => Number(f.get(k));

export async function saveLimits(form: FormData) {
  await requireSession();
  const limits = limitsSchema.parse({
    invitesPerDay: num(form, "invitesPerDay"),
    invitesPerWeek: num(form, "invitesPerWeek"),
    messagesPerDay: num(form, "messagesPerDay"),
    profileViewsPerDay: num(form, "profileViewsPerDay"),
    searchesPerDay: num(form, "searchesPerDay"),
    minDelaySec: num(form, "minDelaySec"),
    maxDelaySec: Math.max(num(form, "maxDelaySec"), num(form, "minDelaySec") + 10),
    warmupDays: num(form, "warmupDays"),
    warmupFactor: num(form, "warmupFactor"),
  });
  const workingHours = workingHoursSchema.parse({
    days: form.getAll("days").map(Number),
    startHour: num(form, "startHour"),
    endHour: num(form, "endHour"),
    timezone: "Europe/Istanbul",
  });
  await prisma.$transaction([
    prisma.setting.upsert({ where: { key: "limits" }, create: { key: "limits", value: limits }, update: { value: limits } }),
    prisma.setting.upsert({ where: { key: "workingHours" }, create: { key: "workingHours", value: workingHours }, update: { value: workingHours } }),
  ]);
  revalidatePath("/settings");
}

/**
 * Kuru çalıştırmada "gönderildi" sayılan davet ve mesajları geri alır:
 * mesajlar tekrar onaylı kuyruğa döner, kişiler gönderim öncesi duruma geri çekilir.
 */
export async function resetDryRun() {
  await requireSession();
  const msgs = await prisma.message.findMany({ where: { dryRun: true }, orderBy: { step: "asc" } });
  const firstStepByProspect = new Map<string, (typeof msgs)[number]>();
  // Cevap mesajları dizi adımını etkilemez; kişinin durumu yalnızca davet/dizi mesajlarına göre geri alınır
  for (const m of msgs) if (m.kind !== "REPLY" && !firstStepByProspect.has(m.prospectId)) firstStepByProspect.set(m.prospectId, m);

  await prisma.$transaction([
    prisma.message.updateMany({ where: { dryRun: true }, data: { status: "APPROVED", dryRun: false, sentAt: null } }),
    ...[...firstStepByProspect.values()].map((m) =>
      prisma.prospect.update({
        where: { id: m.prospectId },
        data:
          m.kind === "INVITE_NOTE"
            ? { status: "INVITE_PENDING", sequenceStep: 0, nextActionAt: null, lastContactAt: null }
            : { status: "CONNECTED", sequenceStep: m.step, nextActionAt: null },
      }),
    ),
  ]);
  revalidatePath("/settings");
  revalidatePath("/");
}

/** Davet ve mesajları gönderecek hesap; diğer bütün hesaplar analiz hesabı olur. Worker değişikliği bir sonraki turda uygular */
export async function saveSender(form: FormData) {
  await requireSession();
  const id = String(form.get("sender") ?? "");
  if (!(await prisma.accountHealth.findUnique({ where: { id } }))) throw new Error("Hesap bulunamadı");
  await prisma.setting.upsert({ where: { key: "senderAccountId" }, create: { key: "senderAccountId", value: id }, update: { value: id } });
  revalidatePath("/settings");
  revalidatePath("/linkedin");
  revalidatePath("/");
}

export async function saveAiSettings(form: FormData) {
  await requireSession();
  const value = aiSettingsSchema.parse({
    meetingLink: String(form.get("meetingLink") ?? "").trim(),
    signature: "",
    maxCallsPerDay: num(form, "maxCallsPerDay"),
    maxCostUsdPerDay: num(form, "maxCostUsdPerDay"),
  });
  await prisma.setting.upsert({ where: { key: "ai" }, create: { key: "ai", value }, update: { value } });
  revalidatePath("/settings");
}

export async function addBlacklist(form: FormData) {
  await requireSession();
  const kind = String(form.get("kind")) as BlacklistKind;
  const value = String(form.get("value") ?? "").trim();
  if (!value) return;
  await prisma.blacklist.upsert({
    where: { kind_value: { kind, value } },
    update: { reason: String(form.get("reason") ?? "") || null },
    create: { kind, value, reason: String(form.get("reason") ?? "") || null },
  });
  revalidatePath("/settings");
}

export async function removeBlacklist(form: FormData) {
  await requireSession();
  await prisma.blacklist.delete({ where: { id: String(form.get("id")) } });
  revalidatePath("/settings");
}
