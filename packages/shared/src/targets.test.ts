import { describe, expect, it } from "vitest";
import { companyToken, hitBelongs, targetQueries, titleCaseTr, usableManagerName } from "./targets";

describe("hedef şirket yardımcıları", () => {
  it("unvandan marka kelimesini çıkarır", () => {
    expect(companyToken("ACME TEKNOLOJİ ANONİM ŞİRKETİ (1)")).toBe("Acme");
    expect(companyToken("YILDIZ TEKNOLOJİ YAZILIM REKLAM SANAYİ VE TİCARET LTD.ŞTİ (1)")).toBe("Yıldız");
    expect(companyToken("PERGEL GRUP İÇ VE DIŞ TİC.LTD.ŞTİ. (1)")).toBe("Pergel");
    expect(companyToken("3K AKADEMİ DANIŞMANLIK")).toBe("3k Akademi");
    expect(companyToken("YAZILIM BİLGİSAYAR LTD ŞTİ")).toBeNull();
  });

  it("Türkçe büyük harfli adları düzgün çevirir", () => {
    expect(titleCaseTr("ŞULE IŞIK")).toBe("Şule Işık");
    expect(titleCaseTr("ALİ VELİ KAYA")).toBe("Ali Veli Kaya");
  });

  it("kişi adı olmayan yönetici kayıtlarını kullanmaz", () => {
    expect(usableManagerName("ÖRNEK YURTDIŞI", "ÖRNEK GRUP BİLİŞİM ANONİM ŞİRKETİ (1)")).toBeNull();
    expect(usableManagerName("ACME YAZILIM", "ACME YAZILIM (MERKEZ)")).toBeNull();
    expect(usableManagerName("MEHMET YILMAZ", "YILDIZ TEKNOLOJİ")).toBe("Mehmet Yılmaz");
  });

  it("küçük şirkette yalnız yöneticiyi, büyük şirkette rolleri de arar", () => {
    expect(targetQueries({ name: "ACME TEKNOLOJİ A.Ş.", managerName: "ALİ VELİ KAYA", larger: false })).toEqual([
      { kind: "MANAGER", keywords: '"Ali Veli Kaya" Acme' },
    ]);
    const big = targetQueries({ name: "ACME TEKNOLOJİ A.Ş.", managerName: "ALİ VELİ KAYA", larger: true });
    expect(big.map((q) => q.kind)).toEqual(["MANAGER", "ROLES"]);
    expect(big[1].keywords).toBe('Acme AND ("Genel Müdür" OR "Satış Müdürü" OR "İş Geliştirme")');
    expect(targetQueries({ name: "ÖRNEK GRUP BİLİŞİM A.Ş.", managerName: "ÖRNEK YURTDIŞI", larger: false })[0].kind).toBe("ROLES");
  });

  it("arama sonucunun şirkete ait olup olmadığını anlar", () => {
    const t = { name: "ACME TEKNOLOJİ A.Ş.", managerName: "ALİ VELİ KAYA" };
    expect(hitBelongs({ fullName: "Ali Veli KAYA", headline: "acmebilisim" }, t, "MANAGER")).toBe(true);
    expect(hitBelongs({ fullName: "Deniz Kara", headline: "Acme Teknoloji şirketinde İş Geliştirme Md" }, t, "ROLES")).toBe(true);
    expect(hitBelongs({ fullName: "Selin Ak", headline: "Corporate Sales Manager | SaaS" }, t, "ROLES")).toBe(false);
  });
});
