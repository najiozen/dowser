import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Worker tek süreçte bütün LinkedIn hesaplarını çalıştırır; her hesabın döngüsü kendi bağlamında koşar.
 * Gönderici hesap (Ayarlar'da seçilen) davet ve mesaj gönderir, diğer hepsi analiz (arama, profil) yapar.
 * Bir hesap, daveti kendisinin gönderdiği kişilerin mesaj, gelen kutusu ve kabul takibini her zaman kendisi yürütür.
 */
export type Account = {
  id: string;
  slot: number;
  /** Ekranda ve uyarılarda görünen ad */
  label: string;
  canRead: boolean;
  canInvite: boolean;
};

const als = new AsyncLocalStorage<Account>();

export const runAs = <T>(a: Account, fn: () => Promise<T>) => als.run(a, fn);

export function acct(): Account {
  const a = als.getStore();
  if (!a) throw new Error("Hesap bağlamı olmadan LinkedIn işlemi yapılamaz");
  return a;
}

export const roleLabel = (a: Pick<Account, "canRead" | "canInvite">) =>
  a.canInvite ? "Gönderici (davet, mesaj)" : a.canRead ? "Analiz (arama, profil)" : "Yalnız mevcut sohbetler";

/**
 * Aynı iş iki analiz hesabına birden düşmesin: aynı süreçte çalıştıkları için bellek içi sahiplik yeterli.
 * Anahtar örnekleri: "profile:<id>", "target:<id>", "campaign:<id>"
 */
const claimed = new Set<string>();
export const claimedIds = (prefix: string) => [...claimed].filter((k) => k.startsWith(`${prefix}:`)).map((k) => k.slice(prefix.length + 1));
export function claim(key: string): boolean {
  if (claimed.has(key)) return false;
  claimed.add(key);
  return true;
}
export const release = (key: string) => claimed.delete(key);
