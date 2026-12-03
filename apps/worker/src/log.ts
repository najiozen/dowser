import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { prisma, type ActionResult, type ActionType, type AlertLevel } from "@dowser/db";
import { acct } from "./account";
import { config } from "./config";

export async function logAction(
  type: ActionType,
  result: ActionResult,
  opts: { detail?: string; error?: string; prospectId?: string; screenshot?: string } = {},
) {
  const line = `[${new Date().toISOString()}] [${acct().label}] ${type} ${result} ${opts.detail ?? ""} ${opts.error ?? ""}`;
  (result === "FAILED" || result === "BLOCKED" ? console.error : console.log)(line);
  await prisma.actionLog.create({ data: { type, result, accountId: acct().id, ...opts } });
}

export async function raiseAlert(level: AlertLevel, title: string, detail?: string) {
  // Birden çok hesap varken uyarının hangi hesaptan geldiği belli olsun
  const a = acct();
  const t = `[${a.label}] ${title}`;
  console.warn(`ALERT ${level}: ${t} ${detail ?? ""}`);
  await prisma.alert.create({ data: { level, title: t, detail, accountId: a.id } });
}

/**
 * Canlı akıştaki "şu an" satırını günceller. activity null ise bot boştadır; detail o zaman boşta kalma nedenidir.
 * Durum satırı yalnız bilgi amaçlı olduğundan yazılamazsa işi durdurmaz.
 */
export async function setActivity(activity: string | null, detail?: string | null, nextTaskAt?: Date | null) {
  await prisma.accountHealth
    .update({
      where: { id: acct().id },
      data: { activity, activityDetail: detail ?? null, activitySince: new Date(), nextTaskAt: nextTaskAt ?? null },
    })
    .catch(() => {});
}

/** Botu tamamen durdurur. Kullanıcı arayüzden tekrar başlatana kadar LinkedIn'e dokunulmaz. */
export async function pauseBot(reason: string) {
  await prisma.accountHealth.update({ where: { id: acct().id }, data: { paused: true, pauseReason: reason } });
}

export async function screenshot(page: Page, label: string): Promise<string | undefined> {
  try {
    await mkdir(config.screenshotDir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${label}.png`;
    await page.screenshot({ path: path.join(config.screenshotDir, name) });
    return name;
  } catch {
    return undefined;
  }
}
