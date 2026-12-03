/**
 * Gelen kutusundaki sohbetin saf (tarayıcısız) yorumu: hangi mesaj bizim, hangisi yeni, elle yazılan var mı.
 * Taranan mesajlarda zaman bilgisi yok; sıra sohbetteki konumdan çıkarılır (küçük indeks daha eski).
 */

export const foldName = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Mesaj bizim hesaptan mı? Hesap adı biliniyorsa gönderen adıyla birebir eşleşmeli; karşı tarafın adı listede
 * farklı yazıldığında (unvan, emoji) onun mesajları bizimmiş gibi sayılmasın. Ad bilinmiyorsa karşı taraf olmayan her mesaj bizimdir.
 */
export function isOurs(sender: string, participantName: string, accountName: string | null | undefined): boolean {
  const s = foldName(sender);
  if (!s || s === foldName(participantName)) return false;
  return accountName ? s === foldName(accountName) : true;
}

/** Karşılaştırma için metin: boşluk, satır sonu, büyük/küçük harf, görünmez karakter ve link öneki farkları atılır */
export const normText = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[​-‍⁠﻿]/g, "")
    .replace(/https?:\/\/(www\.)?/gi, "")
    .toLocaleLowerCase("tr-TR")
    .replace(/\s+/g, "");

/**
 * İki mesaj aynı mı? Birebir eşleşme yoksa kısa olan uzunun içinde geçmeli ve uzunluğun en az %60'ı olmalı:
 * eski mesajlarda imza satırı LinkedIn'de ya da kayıtta eksik/fazla olabiliyor. Çok kısa metinlerde ("Teşekkürler") yalnız birebir eşleşme.
 */
export function sameMessage(a: string, b: string): boolean {
  const x = normText(a);
  const y = normText(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 20 && short.length >= long.length * 0.6 && long.includes(short);
}

export type ScannedMessage = { ours: boolean; body: string };
export type KnownOutbound = { id: string; body: string; status: string };

export type ThreadPlan = {
  /** Kayıtta olmayan gelen mesajlar (sohbet sırasıyla) */
  freshInbound: { index: number; body: string }[];
  /** Kayıtta olmayan, bizim hesaptan elle yazılmış mesajlar */
  manual: { index: number; body: string }[];
  /** Elle gönderilmiş görünen bekleyen taslaklar (DRAFT/APPROVED): metni sohbette var, botun göndermesi tekrar olur */
  pendingSent: string[];
  /** Elle yazılan yeni bir mesaj, sohbetteki son gelen mesajdan sonra: kişiye zaten cevap verilmiş */
  answeredManually: boolean;
};

/** Gönderilmiş sayılan durumlar. FAILED da var: gönderim hata verse de mesaj gitmiş olabilir, elle yazılmış sayılmasın */
const DELIVERED = new Set(["SENT", "FAILED"]);
const PENDING = new Set(["DRAFT", "APPROVED"]);

export function planThread(messages: ScannedMessage[], knownInbound: string[], knownOutbound: KnownOutbound[]): ThreadPlan {
  const inboundSet = new Set(knownInbound);
  const delivered = knownOutbound.filter((m) => DELIVERED.has(m.status));
  const pending = knownOutbound.filter((m) => PENDING.has(m.status));

  const freshInbound: ThreadPlan["freshInbound"] = [];
  const manual: ThreadPlan["manual"] = [];
  const pendingSent = new Set<string>();
  let lastInbound = -1;

  messages.forEach((m, index) => {
    if (!m.ours) {
      lastInbound = index;
      if (!inboundSet.has(m.body)) freshInbound.push({ index, body: m.body });
      return;
    }
    if (delivered.some((k) => sameMessage(k.body, m.body))) return;
    manual.push({ index, body: m.body });
    for (const k of pending) if (sameMessage(k.body, m.body)) pendingSent.add(k.id);
  });

  return {
    freshInbound,
    manual,
    pendingSent: [...pendingSent],
    answeredManually: manual.some((m) => m.index > lastInbound),
  };
}
