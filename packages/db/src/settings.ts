import { prisma } from "./index";
import {
  DEFAULT_LIMITS,
  aiSettingsSchema,
  type AiSettings,
  DEFAULT_WORKING_HOURS,
  limitsSchema,
  workingHoursSchema,
  type Limits,
  type WorkingHours,
} from "@dowser/shared";

export async function getLimits(): Promise<Limits> {
  const row = await prisma.setting.findUnique({ where: { key: "limits" } });
  const parsed = limitsSchema.safeParse({ ...DEFAULT_LIMITS, ...((row?.value as object) ?? {}) });
  return parsed.success ? parsed.data : DEFAULT_LIMITS;
}

export async function getWorkingHours(): Promise<WorkingHours> {
  const row = await prisma.setting.findUnique({ where: { key: "workingHours" } });
  const parsed = workingHoursSchema.safeParse({ ...DEFAULT_WORKING_HOURS, ...((row?.value as object) ?? {}) });
  return parsed.success ? parsed.data : DEFAULT_WORKING_HOURS;
}

/** Davet ve mesajları gönderen LinkedIn hesabı (AccountHealth.id). Diğer bütün hesaplar analiz hesabıdır */
export async function getSenderAccountId(): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { key: "senderAccountId" } });
  return typeof row?.value === "string" ? row.value : null;
}

export async function getAiSettings(): Promise<AiSettings> {
  const row = await prisma.setting.findUnique({ where: { key: "ai" } });
  return aiSettingsSchema.catch(aiSettingsSchema.parse({})).parse(row?.value ?? {});
}

/** Bugünkü claude -p çağrı sayısı ve toplam maliyet */
export async function getAiUsageToday() {
  const agg = await prisma.actionLog.aggregate({
    where: { type: "AI_TASK", createdAt: { gte: startOfTodayTR() } },
    _count: true,
    _sum: { costUsd: true },
  });
  return { calls: agg._count, costUsd: agg._sum.costUsd ?? 0 };
}

export function startOfTodayTR(now = new Date()) {
  const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Istanbul" }));
  const offset = now.getTime() - d.getTime();
  d.setHours(0, 0, 0, 0);
  return new Date(d.getTime() + offset);
}

export function startOfWeekTR(now = new Date()) {
  const today = startOfTodayTR(now);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Istanbul", weekday: "short" }).format(now);
  const idx = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday);
  return new Date(today.getTime() - idx * 86_400_000);
}

/**
 * Bugünkü ve bu haftaki LinkedIn işlem sayıları (DRY_RUN dahil — limit testleri gerçekçi olsun).
 * accountId verilirse yalnız o hesabın işlemleri sayılır; limitler her LinkedIn hesabı için ayrıdır.
 */
export async function getUsage(accountId?: string) {
  const today = startOfTodayTR();
  const week = startOfWeekTR();
  const counted = { in: ["OK", "DRY_RUN"] as ("OK" | "DRY_RUN")[] };
  const acc = accountId ? { accountId } : {};
  const [invitesToday, invitesWeek, messagesToday, viewsToday, searchesToday] = await Promise.all([
    prisma.actionLog.count({ where: { ...acc, type: "INVITE", result: counted, createdAt: { gte: today } } }),
    prisma.actionLog.count({ where: { ...acc, type: "INVITE", result: counted, createdAt: { gte: week } } }),
    prisma.actionLog.count({ where: { ...acc, type: "MESSAGE", result: counted, createdAt: { gte: today } } }),
    // Profil ve şirket sayfası görüntülemeleri aynı limiti paylaşır
    prisma.actionLog.count({ where: { ...acc, type: { in: ["VIEW_PROFILE", "VIEW_COMPANY"] }, result: counted, createdAt: { gte: today } } }),
    prisma.actionLog.count({ where: { ...acc, type: "SEARCH", result: counted, createdAt: { gte: today } } }),
  ]);
  return { invitesToday, invitesWeek, messagesToday, viewsToday, searchesToday };
}
