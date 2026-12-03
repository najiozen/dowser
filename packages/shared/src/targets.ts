/**
 * Kampanyaya hedef liste olarak eklenen şirketlerde (ör. bir ajans veya iş ortağı listesi) kişi bulma yardımcıları.
 * LinkedIn karmaşık boolean sorgularda sonuç döndürmüyor; sorgular kısa tutulur (en fazla bir OR grubu).
 */

export const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** "ŞULE IŞIK" → "Şule Işık" */
export const titleCaseTr = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toLocaleUpperCase("tr-TR") + w.slice(1))
    .join(" ");

/** Şirket unvanındaki tür ve sektör ekleri; marka adı bunlar atılınca kalan ilk kelimelerdir */
const GENERIC = new Set(
  (
    "ve ic dis tic ticaret san sanayi ltd sti limited sirketi sirket anonim as a s ins insaat " +
    "bilgisayar bilgi bilisim yazilim teknoloji teknolojileri teknolojisi danismanlik hizmetleri hizmet " +
    "egitim elektronik muhendislik musavirlik mali musavir reklam grup group holding ithalat ihracat pazarlama " +
    "sistem sistemleri sistemler cozum cozumleri merkez sube tr turkiye"
  ).split(" "),
);

/** Unvandan LinkedIn'de aranacak marka kelimesi: "ACME TEKNOLOJİ ANONİM ŞİRKETİ (1)" → "Acme" */
export function companyToken(name: string): string | null {
  const words = name
    .replace(/\(\d+\)/g, " ")
    .split(/[\s.,'’&/()-]+/)
    .filter(Boolean);
  const brand = words.filter((w) => !GENERIC.has(fold(w)) && fold(w).length >= 2);
  if (!brand.length) return null;
  // Tek harfli/kısaltma markalar (ör. "3K Akademi") ikinci kelimeyle birlikte aranır
  const first = titleCaseTr(brand[0]);
  return fold(brand[0]).length <= 3 && brand[1] ? `${first} ${titleCaseTr(brand[1])}` : first;
}

/** Listedeki yönetici adı gerçek bir kişi adı gibi görünmüyorsa (ör. "ACME YAZILIM", "ÖRNEK YURTDIŞI") kullanılmaz */
export function usableManagerName(manager: string | null | undefined, companyName: string): string | null {
  if (!manager) return null;
  const m = fold(manager);
  const words = m.split(" ");
  if (words.length < 2 || words.length > 4) return null;
  const company = fold(companyName);
  if (words.some((w) => GENERIC.has(w) || w === "yurtdisi" || company.split(" ").slice(0, 2).includes(w))) return null;
  return titleCaseTr(manager);
}

export type TargetQuery = { kind: "MANAGER" | "ROLES"; keywords: string };

/**
 * Hedef şirket için LinkedIn kişi aramaları:
 *  - MANAGER: listedeki yönetici adı + marka ("Ali Veli Kaya" Acme)
 *  - ROLES: 11+ kişilik şirketlerde satış/iş geliştirme sorumlusunu da bulmak için marka + karar verici unvanları
 * Yönetici adı kullanılamıyorsa her şirkette ROLES aranır.
 */
export function targetQueries(t: { name: string; managerName: string | null; larger: boolean }): TargetQuery[] {
  const token = companyToken(t.name);
  if (!token) return [];
  const brand = /\s/.test(token) ? `"${token}"` : token;
  const manager = usableManagerName(t.managerName, t.name);
  const out: TargetQuery[] = [];
  if (manager) out.push({ kind: "MANAGER", keywords: `"${manager}" ${brand}` });
  if (t.larger || !manager)
    out.push({
      kind: "ROLES",
      keywords: t.larger
        ? `${brand} AND ("Genel Müdür" OR "Satış Müdürü" OR "İş Geliştirme")`
        : `${brand} AND ("Genel Müdür" OR Kurucu OR "Şirket Sahibi")`,
    });
  return out;
}

/** Arama sonucu bu şirketle ilgili mi: yönetici adıyla eşleşiyor ya da unvanında marka geçiyor */
export function hitBelongs(
  hit: { fullName: string; headline: string | null },
  t: { name: string; managerName: string | null },
  kind: TargetQuery["kind"],
): boolean {
  const token = companyToken(t.name);
  const manager = usableManagerName(t.managerName, t.name);
  if (kind === "MANAGER" && manager && fold(hit.fullName) === fold(manager)) return true;
  return !!token && fold(hit.headline ?? "").includes(fold(token));
}
