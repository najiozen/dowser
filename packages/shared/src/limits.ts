import { z } from "zod";

/** LinkedIn hesabını korumak için işlem limitleri. Ayarlar ekranından değiştirilebilir. */
export const limitsSchema = z.object({
  invitesPerDay: z.number().int().min(0).max(40),
  invitesPerWeek: z.number().int().min(0).max(150),
  messagesPerDay: z.number().int().min(0).max(80),
  profileViewsPerDay: z.number().int().min(0).max(150),
  searchesPerDay: z.number().int().min(0).max(40),
  minDelaySec: z.number().int().min(10),
  maxDelaySec: z.number().int().min(20),
  warmupDays: z.number().int().min(0).max(60),
  warmupFactor: z.number().min(0.1).max(1),
});
export type Limits = z.infer<typeof limitsSchema>;

export const DEFAULT_LIMITS: Limits = {
  invitesPerDay: 15,
  invitesPerWeek: 80,
  messagesPerDay: 30,
  profileViewsPerDay: 80,
  searchesPerDay: 15,
  minDelaySec: 45,
  maxDelaySec: 240,
  warmupDays: 14,
  warmupFactor: 0.5,
};

export const workingHoursSchema = z.object({
  /** 1 = Pazartesi … 7 = Pazar */
  days: z.array(z.number().int().min(1).max(7)),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(1).max(24),
  timezone: z.string(),
});
export type WorkingHours = z.infer<typeof workingHoursSchema>;

export const DEFAULT_WORKING_HOURS: WorkingHours = {
  days: [1, 2, 3, 4, 5],
  startHour: 9,
  endHour: 18,
  timezone: "Europe/Istanbul",
};

/** Verilen anın, verilen saat diliminde çalışma saatine denk gelip gelmediği. */
export function isWithinWorkingHours(now: Date, wh: WorkingHours): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: wh.timezone,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")!.value;
  const hour = Number(parts.find((p) => p.type === "hour")!.value);
  const isoDay = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday) + 1;
  return wh.days.includes(isoDay) && hour >= wh.startHour && hour < wh.endHour;
}

export type LimitedAction = "INVITE" | "MESSAGE" | "VIEW_PROFILE" | "SEARCH";

/** Isınma süresi dahil, bugün için geçerli limit. */
export function effectiveDailyLimit(
  action: LimitedAction,
  limits: Limits,
  warmupStartedAt: Date | null,
  now: Date = new Date(),
): number {
  const base = {
    INVITE: limits.invitesPerDay,
    MESSAGE: limits.messagesPerDay,
    VIEW_PROFILE: limits.profileViewsPerDay,
    SEARCH: limits.searchesPerDay,
  }[action];
  if (!warmupStartedAt) return Math.floor(base * limits.warmupFactor);
  const days = (now.getTime() - warmupStartedAt.getTime()) / 86_400_000;
  return days < limits.warmupDays ? Math.floor(base * limits.warmupFactor) : base;
}

/** Bir işlemin daha yapılabilir olup olmadığı. Haftalık davet sınırını da kontrol eder. */
export function canPerform(
  action: LimitedAction,
  usage: { today: number; thisWeek?: number },
  limits: Limits,
  warmupStartedAt: Date | null,
  now: Date = new Date(),
): { ok: boolean; remaining: number; reason?: string } {
  const daily = effectiveDailyLimit(action, limits, warmupStartedAt, now);
  let remaining = daily - usage.today;
  if (action === "INVITE" && usage.thisWeek !== undefined) {
    remaining = Math.min(remaining, limits.invitesPerWeek - usage.thisWeek);
    if (usage.thisWeek >= limits.invitesPerWeek)
      return { ok: false, remaining: 0, reason: "Haftalık davet limiti doldu" };
  }
  if (remaining <= 0) return { ok: false, remaining: 0, reason: "Günlük limit doldu" };
  return { ok: true, remaining };
}

/** İşlemler arası insan benzeri bekleme (ms). Ortaya yakın değerler daha olası. */
export function humanDelayMs(limits: Limits, rand: () => number = Math.random): number {
  const r = (rand() + rand()) / 2;
  return Math.round((limits.minDelaySec + r * (limits.maxDelaySec - limits.minDelaySec)) * 1000);
}
