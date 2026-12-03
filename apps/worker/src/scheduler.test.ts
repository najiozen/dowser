import { describe, expect, it } from "vitest";
import { chooseTask, SESSION_LOST_REASON, shouldAutoResume, type SchedulerState } from "./scheduler";
import { buildSearchUrl, matchesLocation, parseResultCard } from "./linkedin/search";

const now = new Date("2026-10-27T08:00:00Z");
const base: SchedulerState = {
  now,
  paused: false,
  sessionOk: true,
  withinHours: true,
  lastSessionCheckAt: new Date(now.getTime() - 60_000),
  lastInboxScanAt: now,
  lastAcceptanceCheckAt: now,
  approvedInvites: 0,
  dueMessages: 0,
  invitedCount: 0,
  activeConversations: 0,
  unfetchedProspects: 0,
  readyTargets: 0,
  campaignNeedsSearch: false,
  allow: { invite: true, message: true, view: true, search: true },
  every: { sessionMin: 10, inboxMin: 20, acceptanceMin: 120 },
};

describe("chooseTask", () => {
  it("hedef şirket aramasını genel aramadan önce yapar, arama limitine uyar", () => {
    expect(chooseTask({ ...base, readyTargets: 3, campaignNeedsSearch: true }).task).toBe("TARGET_SEARCH");
    expect(chooseTask({ ...base, readyTargets: 3, unfetchedProspects: 2 }).task).toBe("ENRICH_PROFILE");
    expect(chooseTask({ ...base, readyTargets: 3, allow: { ...base.allow, search: false } }).task).toBe("IDLE");
  });
  it("duraklatılmışken ve oturum yokken giriş kontrolü yapar", () => {
    expect(chooseTask({ ...base, paused: true, sessionOk: false, lastSessionCheckAt: null }).task).toBe("SESSION_CHECK");
  });
  it("duraklatılmışken oturum varsa hiçbir şey yapmaz", () => {
    expect(chooseTask({ ...base, paused: true, approvedInvites: 5 }).task).toBe("IDLE");
  });
  it("çalışma saati dışında hiçbir şey yapmaz", () => {
    expect(chooseTask({ ...base, withinHours: false, approvedInvites: 5 }).task).toBe("IDLE");
  });
  it("oturum kontrolünün vakti geldiyse önce onu yapar", () => {
    expect(chooseTask({ ...base, lastSessionCheckAt: new Date(now.getTime() - 11 * 60_000), approvedInvites: 1 }).task).toBe("SESSION_CHECK");
  });
  it("onaylı davet en öncelikli iştir", () => {
    expect(chooseTask({ ...base, approvedInvites: 1, dueMessages: 1, campaignNeedsSearch: true }).task).toBe("INVITE");
  });
  it("davet limiti dolduysa mesaja geçer", () => {
    expect(chooseTask({ ...base, approvedInvites: 1, dueMessages: 1, allow: { ...base.allow, invite: false } }).task).toBe("MESSAGE");
  });
  it("gelen kutusu taraması vakti gelince yapılır", () => {
    expect(chooseTask({ ...base, activeConversations: 2, lastInboxScanAt: new Date(now.getTime() - 25 * 60_000) }).task).toBe("INBOX_SCAN");
  });
  it("profil okuma limiti dolunca aramaya geçer", () => {
    expect(chooseTask({ ...base, unfetchedProspects: 3, campaignNeedsSearch: true, allow: { ...base.allow, view: false } }).task).toBe("SEARCH");
  });
  it("hiç iş yoksa boşta", () => {
    expect(chooseTask(base)).toEqual({ task: "IDLE", reason: "Yapılacak iş yok" });
  });
  it("iş bekliyor ama limit dolduysa boşta kalma nedeni limittir", () => {
    expect(chooseTask({ ...base, unfetchedProspects: 12, allow: { ...base.allow, view: false } }).reason).toBe(
      "Günlük limit doldu: profil görüntüleme (12 profil bekliyor)",
    );
  });
});

describe("search helpers", () => {
  it("unvan ve anahtar kelimelerle boolean arama kurar", () => {
    const url = new URL(
      buildSearchUrl({ keywords: "e-ticaret OR pazaryeri", titles: ["Genel Müdür", "CFO"], industries: [], locations: [], companySizes: [], audience: "CUSTOMER" }, 2),
    );
    expect(url.searchParams.get("keywords")).toBe('("Genel Müdür" OR CFO) AND (e-ticaret OR pazaryeri)');
    expect(url.searchParams.get("page")).toBe("2");
  });
  it("kart satırlarından isim/unvan/lokasyon çıkarır", () => {
    expect(
      parseResultCard([
        "Ahmet Yılmaz",
        "Ahmet Yılmaz profilini görüntüle",
        "• 2.",
        "Mali İşler Müdürü - Örnek Tekstil A.Ş.",
        "Çorlu, Tekirdağ, Türkiye",
        "Bağlantı kur",
      ]),
    ).toEqual({ fullName: "Ahmet Yılmaz", headline: "Mali İşler Müdürü - Örnek Tekstil A.Ş.", location: "Çorlu, Tekirdağ, Türkiye" });
  });
  it("LinkedIn Üyesi kartlarını atlar", () => {
    expect(parseResultCard(["LinkedIn Üyesi", "CFO"])).toBeNull();
  });
  it("lokasyonu Türkçe karakterden bağımsız eşler", () => {
    expect(matchesLocation("Istanbul, Turkey", ["İstanbul"])).toBe(true);
    expect(matchesLocation("Ankara, Türkiye", ["Tekirdağ", "İstanbul"])).toBe(false);
    expect(matchesLocation(null, [])).toBe(true);
  });
});

describe("shouldAutoResume", () => {
  it("yalnız oturum kapandığı için duran hesap, oturum açılınca devam eder", () => {
    expect(shouldAutoResume({ paused: true, pauseReason: SESSION_LOST_REASON }, true)).toBe(true);
    expect(shouldAutoResume({ paused: true, pauseReason: SESSION_LOST_REASON }, false)).toBe(false);
  });
  it("kullanıcının ya da başka nedenle durdurduğu hesap devam etmez", () => {
    expect(shouldAutoResume({ paused: true, pauseReason: "admin@example.com tarafından durduruldu" }, true)).toBe(false);
    expect(shouldAutoResume({ paused: true, pauseReason: "Art arda 5 hata (son: INVITE)" }, true)).toBe(false);
    expect(shouldAutoResume({ paused: true, pauseReason: null }, true)).toBe(false);
    expect(shouldAutoResume({ paused: false, pauseReason: SESSION_LOST_REASON }, true)).toBe(false);
  });
});
