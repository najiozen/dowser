import { prisma, type ActionResult, type AlertLevel } from "@dowser/db";
import { getAiSettings, getAiUsageToday } from "@dowser/db/settings";

export async function logAi(result: ActionResult, detail: string, opts: { error?: string; costUsd?: number; prospectId?: string } = {}) {
  (result === "FAILED" ? console.error : console.log)(`[${new Date().toISOString()}] AI ${result} ${detail} ${opts.error ?? ""}`);
  await prisma.actionLog.create({ data: { type: "AI_TASK", result, detail, ...opts } });
}

export async function raiseAlert(level: AlertLevel, title: string, detail?: string) {
  await prisma.alert.create({ data: { level, title, detail } });
}

/** Günlük AI çağrı/maliyet bütçesi aşıldıysa false */
export async function withinBudget(): Promise<{ ok: boolean; reason?: string }> {
  const [s, u] = await Promise.all([getAiSettings(), getAiUsageToday()]);
  if (u.calls >= s.maxCallsPerDay) return { ok: false, reason: `Günlük AI çağrı limiti doldu (${u.calls}/${s.maxCallsPerDay})` };
  if (u.costUsd >= s.maxCostUsdPerDay) return { ok: false, reason: `Günlük AI bütçesi doldu ($${u.costUsd.toFixed(2)}/$${s.maxCostUsdPerDay})` };
  return { ok: true };
}
