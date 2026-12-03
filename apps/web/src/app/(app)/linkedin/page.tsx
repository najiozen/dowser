import Link from "next/link";
import { prisma } from "@dowser/db";
import { MAX_SLOTS, novncUrl } from "@dowser/shared";
import { Badge, Card, PageHeader, formatDate } from "@/components/ui";
import { getSenderAccountId } from "@/lib/settings";
import { addAccount, removeAccount, setPaused } from "./actions";

export default async function LinkedinPage({ searchParams }: { searchParams: Promise<{ account?: string; error?: string }> }) {
  const [accounts, senderId] = await Promise.all([
    prisma.accountHealth.findMany({ where: { slot: { not: null } }, orderBy: { slot: "asc" } }),
    getSenderAccountId(),
  ]);
  const { account, error } = await searchParams;
  const health = accounts.find((a) => a.id === account) ?? accounts[0];
  const nameOf = (a: (typeof accounts)[number]) => a.label || a.accountName || "Yeni hesap";
  const isSender = (id?: string) => !!id && id === senderId;

  return (
    <>
      <PageHeader title="LinkedIn Bağlantısı" subtitle="Botun kullandığı LinkedIn hesapları. Gönderici hesap Ayarlar'dan seçilir, diğerleri analiz hesabıdır." />
      {error && <p className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {accounts.map((a) => (
          <Link
            key={a.id}
            href={`/linkedin?account=${a.id}`}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${a.id === health?.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            <span className={`h-2 w-2 rounded-full ${a.sessionOk ? "bg-emerald-500" : "bg-rose-500"}`} />
            {nameOf(a)}
            <span className="text-xs opacity-70">{isSender(a.id) ? "gönderici" : "analiz"}</span>
          </Link>
        ))}
        {accounts.length < MAX_SLOTS && (
          <form action={addAccount} className="flex items-center gap-2">
            <input className="input h-8 w-48 text-sm" name="label" placeholder="Hesap adı (ör. Ali Yılmaz)" />
            <button className="h-8 rounded-lg border border-dashed border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50">+ Bağlantı ekle</button>
          </form>
        )}
      </div>

      {health ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <Card title={`${nameOf(health)}: bot tarayıcısı (canlı)`}>
            <iframe key={health.id} src={novncUrl(health.slot!)} className="h-[640px] w-full rounded-lg border border-slate-200 bg-slate-900" />
            <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-slate-600">
              <li>Yukarıdaki tarayıcıda bu hesabın bilgileriyle LinkedIn'e giriş yapın. Yeni eklenen hesabın tarayıcısı yarım dakika içinde açılır.</li>
              <li>2FA kodu veya güvenlik doğrulaması gelirse burada tamamlayın.</li>
              <li>Oturum bu hesabın tarayıcı profilinde saklanır, şifreniz sistemde tutulmaz.</li>
              <li>Worker oturumu birkaç dakika içinde algılar, sonra sağdan bu hesabın botunu başlatın.</li>
            </ol>
          </Card>
          <Card title="Durum">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Görevi</span>{isSender(health.id) ? <Badge tone="blue">Gönderici (davet, mesaj)</Badge> : <Badge>Analiz (arama, profil)</Badge>}</div>
              <div className="flex justify-between"><span className="text-slate-500">LinkedIn hesabı</span><span>{health.accountName ?? "—"}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Oturum</span>{health.sessionOk ? <Badge tone="green">Bağlı</Badge> : <Badge tone="red">Bağlı değil</Badge>}</div>
              <div className="flex justify-between"><span className="text-slate-500">Son kontrol</span><span>{formatDate(health.lastCheckAt)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Isınma başladı</span><span>{formatDate(health.warmupStartedAt)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Bot</span>{health.paused ? <Badge tone="amber">Duraklatıldı</Badge> : <Badge tone="green">Çalışıyor</Badge>}</div>
              {health.pauseReason && health.paused && <p className="text-xs text-slate-500">{health.pauseReason}</p>}
              <form action={setPaused}>
                <input type="hidden" name="account" value={health.id} />
                <input type="hidden" name="paused" value={health.paused ? "false" : "true"} />
                <button className={`w-full rounded-lg py-2 text-sm font-medium text-white ${health.paused ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"}`}>
                  {health.paused ? "Botu başlat" : "Acil durdur"}
                </button>
              </form>
              {!isSender(health.id) && (
                <form action={removeAccount} className="border-t border-slate-100 pt-3">
                  <input type="hidden" name="account" value={health.id} />
                  <label className="mb-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="confirm" required /> Bu hesabı kaldırmak istiyorum</label>
                  <button className="w-full rounded-lg border border-slate-200 py-1.5 text-xs text-slate-600 hover:bg-slate-50">Bu bağlantıyı kaldır</button>
                  <p className="mt-1 text-xs text-slate-400">Açık sohbeti olan hesap kaldırılamaz. Bu hesabın LinkedIn oturumu bu sistemden silinir.</p>
                </form>
              )}
            </div>
          </Card>
        </div>
      ) : (
        <Empty />
      )}
    </>
  );
}

function Empty() {
  return <p className="text-sm text-slate-500">Henüz bağlı hesap yok. Yukarıdan bağlantı ekleyin.</p>;
}
