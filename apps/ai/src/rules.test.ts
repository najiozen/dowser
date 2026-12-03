import { describe, expect, it } from "vitest";
import { answeredAfter, cleanBody, decideDraft, isAllowedLink, parseDomains, replyActions, stripSignature } from "./rules";

describe("cleanBody", () => {
  it("tırnak ve başlıkları temizler", () => {
    expect(cleanBody('"Merhaba Ahmet Bey, ..."')).toBe("Merhaba Ahmet Bey, ...");
    expect(cleanBody("Mesaj: Merhaba")).toBe("Merhaba");
    expect(cleanBody("a\n\n\n\nb")).toBe("a\n\nb");
  });
});

describe("stripSignature", () => {
  it("sondaki gönderen adını atar", () => {
    expect(stripSignature("Merhaba Kemal Bey,\n\nTeşekkürler.\n\nAyşe Demir", ["Ayşe Demir"])).toBe("Merhaba Kemal Bey,\n\nTeşekkürler.");
    expect(stripSignature("Merhaba,\nTeşekkürler.\nAYŞE DEMİR · Acme Commerce", ["Ayşe Demir"])).toBe("Merhaba,\nTeşekkürler.");
  });
  it("adın üstündeki kapanışı da atar", () => {
    expect(stripSignature("Merhaba,\nTeşekkürler.\n\nSaygılarımla,\nCan Arslan", ["Can Arslan"])).toBe("Merhaba,\nTeşekkürler.");
  });
  it("imza yoksa ya da ad metin içindeyse dokunmaz", () => {
    expect(stripSignature("Merhaba,\nTeşekkürler.", ["Ayşe Demir"])).toBe("Merhaba,\nTeşekkürler.");
    expect(stripSignature("Merhaba,\nAyşe Demir olarak yazıyorum, görüşmek isteriz.", ["Ayşe Demir"])).toBe("Merhaba,\nAyşe Demir olarak yazıyorum, görüşmek isteriz.");
    expect(stripSignature("Ayşe Demir", ["Ayşe Demir"])).toBe("Ayşe Demir");
  });
});

describe("decideDraft", () => {
  it("onaylı modda her zaman taslak", () => {
    expect(decideDraft("FIRST_MESSAGE", "Merhaba", "APPROVAL", "")).toEqual({ status: "DRAFT", warning: null });
  });
  it("otomatik modda geçerli mesajı onaylar", () => {
    expect(decideDraft("FIRST_MESSAGE", "Merhaba, https://cal.com/acme/15dk", "AUTO", "https://cal.com/acme").status).toBe("APPROVED");
  });
  it("uzun davet notu otomatik modda da onaya düşer", () => {
    const r = decideDraft("INVITE_NOTE", "x".repeat(301), "AUTO", "");
    expect(r.status).toBe("DRAFT");
    expect(r.warning).toMatch(/301/);
  });
  it("bilinmeyen link otomatik gönderilmez", () => {
    expect(decideDraft("FOLLOW_UP", "Bakın: https://evil.example/x", "AUTO", "").status).toBe("DRAFT");
    expect(decideDraft("FOLLOW_UP", "Detay: https://example.com/product/", "AUTO", "", ["example.com"]).status).toBe("APPROVED");
    expect(decideDraft("FOLLOW_UP", "Detay: https://example.com/product/", "AUTO", "", []).status).toBe("DRAFT");
  });
  it("izinli alan adını yalnız alan adı ve alt alan adlarıyla eşler", () => {
    const domains = parseDomains(" https://www.Example.com/, docs.acme.test ");
    expect(domains).toEqual(["example.com", "docs.acme.test"]);
    expect(isAllowedLink("https://www.example.com/a", domains)).toBe(true);
    expect(isAllowedLink("https://blog.example.com/a", domains)).toBe(true);
    expect(isAllowedLink("https://evil.test/?u=example.com", domains)).toBe(false);
    expect(isAllowedLink("https://notexample.com/", domains)).toBe(false);
  });
  it("fiyat geçen mesaj otomatik gönderilmez", () => {
    expect(decideDraft("FOLLOW_UP", "Sadece 5.000 TL", "AUTO", "").warning).toMatch(/Fiyat/);
  });
});

describe("replyActions", () => {
  it("opt-out: kara liste, taslak yok", () => {
    expect(replyActions("NOT_INTERESTED", true, true)).toEqual({ prospectStatus: "OPTED_OUT", blacklist: true, hotLead: false, createReplyDraft: false });
  });
  it("ilgili: sıcak aday + taslak", () => {
    expect(replyActions("INTERESTED", false, true)).toMatchObject({ hotLead: true, createReplyDraft: true, prospectStatus: null });
  });
  it("ilgisiz: kaybedildi + kara liste", () => {
    expect(replyActions("NOT_INTERESTED", false, true)).toMatchObject({ prospectStatus: "LOST", blacklist: true, hotLead: false });
  });
  it("daha sonra: durum değişmez", () => {
    expect(replyActions("LATER", false, false)).toMatchObject({ prospectStatus: null, blacklist: false, hotLead: false });
  });
});

describe("answeredAfter", () => {
  const at = new Date("2026-11-12T13:48:00Z");
  const later = new Date("2026-11-12T14:00:00Z");
  it("gelen mesajdan sonra gönderilmiş mesaj varsa cevap verilmiştir", () => {
    expect(answeredAfter(at, [{ direction: "OUTBOUND", status: "SENT", sentAt: later }])).toBe(true);
  });
  it("önceki, gönderilmemiş ya da deneme gönderimi sayılmaz", () => {
    expect(answeredAfter(at, [{ direction: "OUTBOUND", status: "SENT", sentAt: new Date("2026-11-12T12:58:00Z") }])).toBe(false);
    expect(answeredAfter(at, [{ direction: "OUTBOUND", status: "DRAFT", sentAt: null }])).toBe(false);
    expect(answeredAfter(at, [{ direction: "OUTBOUND", status: "SENT", dryRun: true, sentAt: later }])).toBe(false);
    expect(answeredAfter(at, [])).toBe(false);
  });
});
