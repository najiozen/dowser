import { describe, expect, it } from "vitest";
import { isOurs, normText, planThread, sameMessage } from "./thread";

const FIRST =
  "Merhaba Kemal Bey,\n\nBağlantı davetimi kabul ettiğiniz için çok teşekkür ederim. Acme Stock, pazaryeri ve web mağazası stoklarını tek yerden güncelleyen bir uygulamadır.\n\nAyşe Demir";

describe("isOurs", () => {
  it("hesap adıyla eşleşen gönderen bizimdir", () => {
    expect(isOurs("Ayşe Demir", "Kemal AKSOY", "Ayşe Demir")).toBe(true);
    expect(isOurs("AYŞE DEMİR", "Kemal AKSOY", "Ayşe Demir")).toBe(true);
  });
  it("karşı taraf ya da tanınmayan ad bizim değildir", () => {
    expect(isOurs("Kemal AKSOY", "Kemal Aksoy", "Ayşe Demir")).toBe(false);
    expect(isOurs("Dr. Kemal Aksoy, MBA", "Kemal Aksoy", "Ayşe Demir")).toBe(false);
    expect(isOurs("", "Kemal Aksoy", "Ayşe Demir")).toBe(false);
  });
  it("hesap adı bilinmiyorsa karşı taraf olmayan bizimdir", () => {
    expect(isOurs("Ayşe Demir", "Kemal Aksoy", null)).toBe(true);
  });
});

describe("sameMessage", () => {
  it("boşluk, satır sonu ve büyük/küçük harf farkını yok sayar", () => {
    expect(normText("Merhaba  Kemal\n\nBey")).toBe(normText("merhaba kemal bey"));
    expect(sameMessage(FIRST, FIRST.replace(/\n\n/g, "\n").replace(/ /g, "  "))).toBe(true);
    expect(sameMessage("Detaylar: https://www.example.com", "Detaylar: example.com")).toBe(true);
  });
  it("imza satırı bir tarafta eksikse de eşleşir", () => {
    expect(sameMessage(FIRST, FIRST.replace(/\n\nAyşe Demir$/, ""))).toBe(true);
    expect(sameMessage(FIRST + "\nAcme Commerce", FIRST)).toBe(true);
  });
  it("kısa ya da farklı metinleri karıştırmaz", () => {
    expect(sameMessage("Teşekkürler", "Teşekkürler, iyi günler")).toBe(false);
    expect(sameMessage("Tamam Kemal Bey, teşekkür ederim.", FIRST)).toBe(false);
    expect(sameMessage("Merhaba Kemal Bey,", FIRST)).toBe(false);
    expect(sameMessage("", "")).toBe(false);
  });
});

describe("planThread", () => {
  const reply = "Merhaba,\n\nBu aralar çok yoğunuz. Önümüzdeki çeyrekte konuşabiliriz.";
  const manual1 = "Tamam Kemal Bey, teşekkür ederim. İyi çalışmalar dilerim 🙂";
  const manual2 = "Önümüzdeki çeyrekte görüşmek üzere, kolay gelsin 👍";
  const thread = [
    { ours: true, body: FIRST },
    { ours: false, body: reply },
    { ours: true, body: manual1 },
    { ours: true, body: manual2 },
  ];

  it("Örnek sohbet: elle yazılan iki cevap kaydedilir, cevap verilmiş sayılır", () => {
    const plan = planThread(thread, [reply], [
      { id: "first", body: FIRST, status: "SENT" },
      { id: "draft", body: "Merhaba Kemal Bey, zamanınızı ayırıp yanıt verdiğiniz için teşekkür ederim.", status: "DRAFT" },
    ]);
    expect(plan.freshInbound).toEqual([]);
    expect(plan.manual.map((m) => m.index)).toEqual([2, 3]);
    expect(plan.answeredManually).toBe(true);
    expect(plan.pendingSent).toEqual([]);
  });

  it("bir sonraki taramada kayıtlı elle mesajlar tekrar eklenmez", () => {
    const plan = planThread(thread, [reply], [
      { id: "first", body: FIRST, status: "SENT" },
      { id: "m1", body: manual1, status: "SENT" },
      { id: "m2", body: manual2, status: "SENT" },
    ]);
    expect(plan.manual).toEqual([]);
    expect(plan.answeredManually).toBe(false);
  });

  it("elle mesaj son gelen mesajdan önceyse cevap verilmiş sayılmaz", () => {
    const plan = planThread([{ ours: true, body: FIRST }, { ours: true, body: manual1 }, { ours: false, body: reply }], [], [{ id: "first", body: FIRST, status: "SENT" }]);
    expect(plan.freshInbound).toEqual([{ index: 2, body: reply }]);
    expect(plan.manual.map((m) => m.index)).toEqual([1]);
    expect(plan.answeredManually).toBe(false);
  });

  it("botun gönderdiği (imzası farklı kaydedilmiş) mesaj elle sayılmaz", () => {
    const plan = planThread([{ ours: true, body: FIRST }], [], [{ id: "first", body: FIRST.replace(/\n\nAyşe Demir$/, ""), status: "SENT" }]);
    expect(plan.manual).toEqual([]);
  });

  it("başarısız görünen ama giden mesaj elle sayılmaz", () => {
    expect(planThread([{ ours: true, body: FIRST }], [], [{ id: "x", body: FIRST, status: "FAILED" }]).manual).toEqual([]);
  });

  it("reddedilen taslağın metni elle gönderildiyse elle mesajdır", () => {
    expect(planThread([{ ours: true, body: manual1 }], [], [{ id: "r", body: manual1, status: "REJECTED" }]).manual).toHaveLength(1);
  });

  it("sohbette görünen bekleyen taslak gönderilmiş sayılır", () => {
    const plan = planThread([{ ours: false, body: reply }, { ours: true, body: manual1 }], [reply], [{ id: "a", body: manual1, status: "APPROVED" }]);
    expect(plan.pendingSent).toEqual(["a"]);
    expect(plan.manual).toHaveLength(1);
    expect(plan.answeredManually).toBe(true);
  });
});
