import { describe, expect, it } from "vitest";
import { afterConnected, afterStepSent, matchBlacklist, normalizeCompanyUrl, normalizeProfileUrl } from "./sequence";
import type { SequenceStep } from "./schemas";

const seq: SequenceStep[] = [
  { step: 0, kind: "INVITE_NOTE", delayDays: 0, guidance: "" },
  { step: 1, kind: "FIRST_MESSAGE", delayDays: 1, guidance: "" },
  { step: 2, kind: "FOLLOW_UP", delayDays: 4, guidance: "" },
];
const now = new Date("2026-10-27T10:00:00Z");

describe("sequence", () => {
  it("kabulden sonra ilk mesaj 1 gün sonra", () => {
    expect(afterConnected(seq, now)).toEqual({ nextStep: 1, nextActionAt: new Date("2026-10-28T10:00:00Z") });
  });
  it("1. adım gidince takip 4 gün sonra", () => {
    expect(afterStepSent(seq, 1, now).nextActionAt).toEqual(new Date("2026-10-31T10:00:00Z"));
  });
  it("son adımdan sonra dizi biter", () => {
    expect(afterStepSent(seq, 2, now)).toEqual({ nextStep: null, nextActionAt: null });
  });
});

describe("normalize", () => {
  it("profil URL'sini sadeleştirir", () => {
    expect(normalizeProfileUrl("https://tr.linkedin.com/in/Ahmet-Y%C4%B1lmaz-123/?miniProfileUrn=x")).toBe("https://www.linkedin.com/in/ahmet-yılmaz-123/");
    expect(normalizeProfileUrl("/in/abc/overlay/contact-info/")).toBe("https://www.linkedin.com/in/abc/");
    expect(normalizeProfileUrl("https://www.linkedin.com/company/x/")).toBeNull();
  });
  it("şirket URL'sini sadeleştirir", () => {
    expect(normalizeCompanyUrl("https://www.linkedin.com/company/Ornek-Tekstil/about/")).toBe("https://www.linkedin.com/company/ornek-tekstil/");
  });
});

describe("matchBlacklist", () => {
  const list = [
    { kind: "COMPANY" as const, value: "Örnek Tekstil" },
    { kind: "DOMAIN" as const, value: "rival.example" },
    { kind: "PERSON" as const, value: "https://www.linkedin.com/in/ali/" },
  ];
  it("şirket adını unvan eklerinden ve Türkçe karakterden bağımsız eşler", () => {
    expect(matchBlacklist(list, { companyName: "ORNEK TEKSTİL SAN. VE TİC. A.Ş." })?.value).toBe("Örnek Tekstil");
  });
  it("alan adını alt alan adlarıyla eşler", () => {
    expect(matchBlacklist(list, { website: "https://www.shop.rival.example/x" })?.kind).toBe("DOMAIN");
  });
  it("kişiyi URL ile eşler", () => {
    expect(matchBlacklist(list, { profileUrl: "https://tr.linkedin.com/in/ALI?x=1" })?.kind).toBe("PERSON");
  });
  it("eşleşme yoksa null", () => {
    expect(matchBlacklist(list, { companyName: "Globex Lojistik", profileUrl: "/in/veli/" })).toBeNull();
  });
});
