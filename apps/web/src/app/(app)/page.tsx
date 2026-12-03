import { prisma } from "@dowser/db";
import { FUNNEL_STAGES, effectiveDailyLimit } from "@dowser/shared";
import { AlertTriangle, CheckCircle2, PauseCircle } from "lucide-react";
import { Badge, Card, Meter, PageHeader, formatDate } from "@/components/ui";
import { LiveFeed } from "@/components/LiveFeed";
import { getAiUsageToday, getLimits, getUsage } from "@/lib/settings";
import { dismissAlert } from "./actions";

const ONLINE_MS = 3 * 60_000;

export default async function Dashboard() {
  const [health, others, limits, usage, statusGroups, alerts, drafts, aiUsage] = await Promise.all([
    prisma.accountHealth.findUnique({ where: { id: "linkedin" } }),
    prisma.accountHealth.findMany({ where: { id: { not: "linkedin" } }, orderBy: { slot: "asc" } }),
    getLimits(),
    getUsage(),
    prisma.prospect.groupBy({ by: ["status"], _count: true }),
    prisma.alert.findMany({ where: { resolved: false }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.message.count({ where: { status: "DRAFT" } }),
    getAiUsageToday(),
  ]);

  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count]));
  const funnel = FUNNEL_STAGES.map((s) => ({ ...s, count: s.statuses.reduce((n, st) => n + (byStatus[st] ?? 0), 0) }));
  const top = Math.max(1, funnel[0].count);
  const warm = health?.warmupStartedAt ?? null;
  const online = (d?: Date | null) => !!d && Date.now() - d.getTime() < ONLINE_MS;

  return (
    <>
      <PageHeader title="Genel Bakış" subtitle="Botun bugünkü durumu ve satış hunisi" />

      {alerts.length > 0 && (
        <div className="mb-6 space-y-2">
          {alerts.map((a) => (
            <div key={a.id} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${a.level === "CRITICAL" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">{a.title}</div>
                {a.detail && <div className="opacity-80">{a.detail}</div>}
              </div>
              <span className="ml-auto shrink-0 text-xs opacity-70">{formatDate(a.createdAt)}</span>
              <form action={dismissAlert}>
                <input type="hidden" name="id" value={a.id} />
                <button className="text-xs underline opacity-70 hover:opacity-100">Kapat</button>
              </form>
            </div>
          ))}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Onay bekleyen" value={drafts} href="/queue" />
        <StatTile label="Toplam kişi" value={funnel[0].count} href="/prospects" />
        <StatTile label="Cevap veren" value={funnel[3].count} href="/inbox" />
        <StatTile label="Toplantı" value={funnel[4].count} href="/prospects?status=MEETING" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Satış hunisi" className="lg:col-span-2">
          <div className="space-y-3">
            {funnel.map((s, i) => (
              <div key={s.key} className="flex items-center gap-3">
                <div className="w-20 text-sm text-slate-600">{s.label}</div>
                <div className="h-7 flex-1 overflow-hidden rounded-md bg-slate-100">
                  <div className="flex h-full items-center rounded-md bg-brand-600 px-2 text-xs font-medium text-white" style={{ width: `${Math.max(4, (s.count / top) * 100)}%` }}>
                    {s.count}
                  </div>
                </div>
                <div className="w-14 text-right text-xs tabular-nums text-slate-500">
                  {i === 0 ? "" : `%${funnel[i - 1].count ? Math.round((s.count / funnel[i - 1].count) * 100) : 0}`}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Hesap sağlığı">
          <div className="space-y-3 text-sm">
            <Row label="LinkedIn oturumu">{health?.sessionOk ? <Badge tone="green">Bağlı</Badge> : <Badge tone="red">Bağlı değil</Badge>}</Row>
            <Row label="Bot durumu">
              {health?.paused ? (
                <span className="flex items-center gap-1 text-amber-700"><PauseCircle size={14} /> Duraklatıldı</span>
              ) : (
                <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14} /> Çalışıyor</span>
              )}
            </Row>
            {health?.paused && health.pauseReason && <p className="text-xs text-slate-500">{health.pauseReason}</p>}
            <Row label="Worker">{online(health?.workerHeartbeat) ? <Badge tone="green">Çevrimiçi</Badge> : <Badge>Çevrimdışı</Badge>}</Row>
            {others.map((o) => (
              <div key={o.id} className="space-y-1 border-t border-slate-100 pt-3">
                <Row label={o.label || o.accountName || o.id}>
                  <span className="flex gap-1">
                    {o.sessionOk ? <Badge tone="green">Bağlı</Badge> : <Badge tone="red">Bağlı değil</Badge>}
                    {o.paused ? <Badge tone="amber">Duraklatıldı</Badge> : <Badge tone="green">Çalışıyor</Badge>}
                    {!online(o.workerHeartbeat) && <Badge>Worker çevrimdışı</Badge>}
                  </span>
                </Row>
                {o.accountName && <p className="text-xs text-slate-500">{o.accountName}{o.warmupStartedAt ? ` · ısınma ${Math.floor((Date.now() - o.warmupStartedAt.getTime()) / 86_400_000)}. gün` : ""}</p>}
                {o.paused && o.pauseReason && <p className="text-xs text-slate-500">{o.pauseReason}</p>}
              </div>
            ))}
            <Row label="AI servisi">{online(health?.aiHeartbeat) ? <Badge tone="green">Çevrimiçi</Badge> : <Badge>Çevrimdışı</Badge>}</Row>
            <Row label="Isınma">{warm ? `${Math.floor((Date.now() - warm.getTime()) / 86_400_000)}. gün / ${limits.warmupDays}` : "Başlamadı"}</Row>
            <Row label="AI bugün">{`${aiUsage.calls} çağrı · $${aiUsage.costUsd.toFixed(2)}`}</Row>
            <Row label="Mod">{process.env.DRY_RUN !== "false" ? <Badge tone="amber">Kuru çalıştırma</Badge> : <Badge tone="blue">Canlı</Badge>}</Row>
          </div>
        </Card>

        <Card title="Bugünkü limitler">
          <div className="space-y-4">
            <Meter label="Davet" value={usage.invitesToday} max={effectiveDailyLimit("INVITE", limits, warm)} />
            <Meter label="Davet (bu hafta)" value={usage.invitesWeek} max={limits.invitesPerWeek} />
            <Meter label="Mesaj" value={usage.messagesToday} max={effectiveDailyLimit("MESSAGE", limits, warm)} />
            <Meter label="Profil görüntüleme" value={usage.viewsToday} max={effectiveDailyLimit("VIEW_PROFILE", limits, warm)} />
            <Meter label="Arama" value={usage.searchesToday} max={effectiveDailyLimit("SEARCH", limits, warm)} />
          </div>
        </Card>

        <Card title="Canlı işlem akışı" className="lg:col-span-2">
          <LiveFeed />
        </Card>
      </div>
    </>
  );
}

function StatTile({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <a href={href} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-500">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">{value}</div>
    </a>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-500">{label}</span>
      <span>{children}</span>
    </div>
  );
}
