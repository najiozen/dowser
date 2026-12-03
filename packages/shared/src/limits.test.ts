import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, DEFAULT_WORKING_HOURS, canPerform, effectiveDailyLimit, humanDelayMs, isWithinWorkingHours } from "./limits";

describe("isWithinWorkingHours", () => {
  it("Salı 10:00 İstanbul → çalışma saati", () => {
    // 2026-10-27 Salı, 07:00 UTC = 10:00 TR
    expect(isWithinWorkingHours(new Date("2026-10-27T07:00:00Z"), DEFAULT_WORKING_HOURS)).toBe(true);
  });
  it("Salı 18:30 İstanbul → dışarıda", () => {
    expect(isWithinWorkingHours(new Date("2026-10-27T15:30:00Z"), DEFAULT_WORKING_HOURS)).toBe(false);
  });
  it("Cumartesi → dışarıda", () => {
    expect(isWithinWorkingHours(new Date("2026-10-31T09:00:00Z"), DEFAULT_WORKING_HOURS)).toBe(false);
  });
});

describe("effectiveDailyLimit", () => {
  const now = new Date("2026-10-27T10:00:00Z");
  it("ısınma başlamadıysa yarı limit", () => {
    expect(effectiveDailyLimit("INVITE", DEFAULT_LIMITS, null, now)).toBe(7);
  });
  it("ısınma süresindeyse yarı limit", () => {
    expect(effectiveDailyLimit("INVITE", DEFAULT_LIMITS, new Date("2026-10-20T10:00:00Z"), now)).toBe(7);
  });
  it("ısınma bittiyse tam limit", () => {
    expect(effectiveDailyLimit("INVITE", DEFAULT_LIMITS, new Date("2026-10-01T10:00:00Z"), now)).toBe(15);
  });
});

describe("canPerform", () => {
  const warm = new Date("2026-01-01T00:00:00Z");
  const now = new Date("2026-10-27T10:00:00Z");
  it("limit altında izin verir", () => {
    expect(canPerform("MESSAGE", { today: 10 }, DEFAULT_LIMITS, warm, now)).toEqual({ ok: true, remaining: 20 });
  });
  it("günlük limit dolunca engeller", () => {
    expect(canPerform("INVITE", { today: 15, thisWeek: 20 }, DEFAULT_LIMITS, warm, now).ok).toBe(false);
  });
  it("haftalık davet limiti dolunca engeller", () => {
    const r = canPerform("INVITE", { today: 0, thisWeek: 80 }, DEFAULT_LIMITS, warm, now);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Haftalık/);
  });
  it("haftalık kalan günlükten azsa onu döndürür", () => {
    expect(canPerform("INVITE", { today: 0, thisWeek: 77 }, DEFAULT_LIMITS, warm, now).remaining).toBe(3);
  });
});

describe("humanDelayMs", () => {
  it("min-max aralığında kalır", () => {
    expect(humanDelayMs(DEFAULT_LIMITS, () => 0)).toBe(45_000);
    expect(humanDelayMs(DEFAULT_LIMITS, () => 1)).toBe(240_000);
  });
});
