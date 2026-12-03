import { prisma } from "@dowser/db";
import { Trash2 } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { getAiSettings, getAiUsageToday, getLimits, getSenderAccountId, getWorkingHours } from "@/lib/settings";
import { addBlacklist, removeBlacklist, resetDryRun, saveAiSettings, saveLimits, saveSender } from "./actions";

const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const KIND_LABEL = { COMPANY: "Şirket", PERSON: "Kişi (LinkedIn URL)", DOMAIN: "Web alan adı" };

export default async function SettingsPage() {
  const [limits, wh, blacklist, dryRunCount, ai, aiUsage, accounts, senderId] = await Promise.all([
    getLimits(),
    getWorkingHours(),
    prisma.blacklist.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.message.count({ where: { dryRun: true } }),
    getAiSettings(),
    getAiUsageToday(),
    prisma.accountHealth.findMany({ where: { slot: { not: null } }, orderBy: { slot: "asc" } }),
    getSenderAccountId(),
  ]);

  const limitFields: [keyof typeof limits, string, string?][] = [
    ["invitesPerDay", "Günlük davet"],
    ["invitesPerWeek", "Haftalık davet"],
    ["messagesPerDay", "Günlük mesaj"],
    ["profileViewsPerDay", "Günlük profil görüntüleme"],
    ["searchesPerDay", "Günlük arama"],
    ["minDelaySec", "İşlemler arası min. bekleme (sn)"],
    ["maxDelaySec", "İşlemler arası maks. bekleme (sn)"],
    ["warmupDays", "Isınma süresi (gün)"],
    ["warmupFactor", "Isınma çarpanı (0.1–1)", "0.05"],
  ];

  return (
    <>
      <PageHeader title="Ayarlar" subtitle="Hesap güvenliği limitleri, çalışma saatleri ve kara liste" />
      <div className="space-y-6">
        <form action={saveSender}>
          <Card title="Gönderici LinkedIn hesabı" action={<button className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Kaydet</button>}>
            <p className="mb-3 text-sm text-slate-600">
              Yeni davetler ve mesajlar bu hesaptan gider. Diğer bütün hesaplar analiz hesabıdır: aday arar ve profil okur. Bir hesabın daha önce başlattığı sohbetler o hesapta devam eder.
            </p>
            <select className="input max-w-md" name="sender" defaultValue={senderId ?? ""}>
              {!senderId && <option value="">Seçilmedi (davet gönderilmez)</option>}
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label || a.accountName || a.id}
                  {a.accountName && a.label ? ` (${a.accountName})` : ""}
                  {a.sessionOk ? "" : " · oturum kapalı"}
                </option>
              ))}
            </select>
          </Card>
        </form>
        <form action={saveLimits}>
          <Card title="LinkedIn güvenlik limitleri" action={<button className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Kaydet</button>}>
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              LinkedIn otomasyonu tespit ederse hesabı kısıtlayabilir. Limitleri kademeli artırın, özellikle haftalık davet sınırını 100'ün üzerine çıkarmayın.
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {limitFields.map(([k, label, step]) => (
                <div key={k}>
                  <label className="label" htmlFor={k}>{label}</label>
                  <input className="input" id={k} name={k} type="number" step={step ?? "1"} defaultValue={limits[k]} />
                </div>
              ))}
            </div>
            <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">Çalışma saatleri (İstanbul)</h3>
            <div className="flex flex-wrap items-end gap-4">
              <div className="flex gap-3">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" name="days" value={i + 1} defaultChecked={wh.days.includes(i + 1)} /> {d}
                  </label>
                ))}
              </div>
              <div className="w-24"><label className="label">Başlangıç</label><input className="input" type="number" name="startHour" min={0} max={23} defaultValue={wh.startHour} /></div>
              <div className="w-24"><label className="label">Bitiş</label><input className="input" type="number" name="endHour" min={1} max={24} defaultValue={wh.endHour} /></div>
            </div>
          </Card>
        </form>

        <form action={saveAiSettings}>
          <Card title="AI ve mesaj ayarları" action={<button className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Kaydet</button>}>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="meetingLink">Toplantı linki (Cal.com, Google Takvim randevu sayfası…)</label>
                <input className="input" id="meetingLink" name="meetingLink" defaultValue={ai.meetingLink} placeholder="https://cal.com/your-name/15min" />
              </div>
              <div>
                <label className="label" htmlFor="maxCallsPerDay">Günlük en fazla AI çağrısı</label>
                <input className="input" id="maxCallsPerDay" name="maxCallsPerDay" type="number" min={0} defaultValue={ai.maxCallsPerDay} />
              </div>
              <div>
                <label className="label" htmlFor="maxCostUsdPerDay">Günlük AI bütçesi (USD)</label>
                <input className="input" id="maxCostUsdPerDay" name="maxCostUsdPerDay" type="number" min={0} step="0.5" defaultValue={ai.maxCostUsdPerDay} />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Bugün: <b className="tabular-nums">{aiUsage.calls}</b> çağrı, <b className="tabular-nums">${aiUsage.costUsd.toFixed(2)}</b>. Bilgi bankası (ürünler, referanslar, yazım kuralları) <code>apps/ai/knowledge/company.md</code> dosyasındadır; yoksa <code>knowledge.example.md</code> kullanılır.
            </p>
          </Card>
        </form>

        <Card title="Kuru çalıştırma (DRY_RUN)">
          <p className="text-sm text-slate-600">
            Kuru çalıştırmada bot her adımı yapar ama "Gönder"e basmaz. O sırada "gönderildi" sayılan{" "}
            <b className="tabular-nums">{dryRunCount}</b> davet/mesaj var. Canlıya geçmeden önce bunları onaylı kuyruğa geri alın.
          </p>
          <form action={resetDryRun} className="mt-3">
            <button disabled={dryRunCount === 0} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">
              Kuru çalıştırma gönderimlerini geri al
            </button>
          </form>
        </Card>

        <Card title="Kara liste">
          <p className="mb-3 text-xs text-slate-500">Mevcut müşterileriniz, rakipler ve iletişim istemeyen kişiler buraya. "İlgisiz" cevap verenler otomatik eklenir.</p>
          <form action={addBlacklist} className="mb-4 flex flex-wrap gap-2">
            <select name="kind" className="input max-w-[200px]">
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input name="value" className="input max-w-xs" placeholder="Değer (ör. Örnek Tekstil)" required />
            <input name="reason" className="input max-w-xs" placeholder="Sebep (opsiyonel)" />
            <button className="rounded-lg border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50">Ekle</button>
          </form>
          {blacklist.length === 0 ? (
            <p className="text-sm text-slate-400">Kara liste boş.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {blacklist.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-2">
                  <span className="w-36 shrink-0 text-xs text-slate-500">{KIND_LABEL[b.kind]}</span>
                  <span className="flex-1 truncate">{b.value}</span>
                  <span className="hidden text-xs text-slate-400 sm:block">{b.reason}</span>
                  <form action={removeBlacklist}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="text-slate-400 hover:text-rose-600" aria-label="Sil"><Trash2 size={14} /></button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
