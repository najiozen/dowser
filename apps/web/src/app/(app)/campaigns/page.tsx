import Link from "next/link";
import { prisma } from "@dowser/db";
import { LANGUAGE_LABELS } from "@dowser/shared";
import { Plus } from "lucide-react";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { CampaignToggles } from "./CampaignToggles";

export default async function CampaignsPage() {
  const campaigns = await prisma.campaign.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { prospects: true } } } });
  const replied = await prisma.prospect.groupBy({
    by: ["campaignId"],
    where: { status: { in: ["REPLIED", "MEETING", "WON"] } },
    _count: true,
  });
  const repliedBy = Object.fromEntries(replied.map((r) => [r.campaignId, r._count]));

  return (
    <>
      <PageHeader
        title="Kampanyalar"
        subtitle="Hedef kitle, mesaj dizisi ve çalışma modu"
        action={
          <Link href="/campaigns/new" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            <Plus size={16} /> Yeni kampanya
          </Link>
        }
      />
      {campaigns.length === 0 ? (
        <Empty>Henüz kampanya yok.</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {campaigns.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-start justify-between gap-2">
                <Link href={`/campaigns/${c.id}`} className="font-semibold text-ink-900 hover:text-brand-600">{c.name}</Link>
                {c.active ? <Badge tone="green">Aktif</Badge> : <Badge>Pasif</Badge>}
              </div>
              <div className="mb-4 flex flex-wrap gap-1.5">
                {c.offering && <Badge tone="blue">{c.offering}</Badge>}
                <Badge>{LANGUAGE_LABELS[c.language]}</Badge>
                <Badge tone={c.mode === "AUTO" ? "violet" : "amber"}>{c.mode === "AUTO" ? "Otomatik" : "Onaylı"}</Badge>
                <Badge>Min. puan {c.minScore}</Badge>
              </div>
              <div className="mb-4 grid grid-cols-2 gap-2 text-sm">
                <div><div className="text-xs text-slate-500">Kişi</div><div className="font-semibold tabular-nums">{c._count.prospects}</div></div>
                <div><div className="text-xs text-slate-500">Cevap</div><div className="font-semibold tabular-nums">{repliedBy[c.id] ?? 0}</div></div>
              </div>
              <CampaignToggles id={c.id} active={c.active} mode={c.mode} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
