import Link from "next/link";
import { prisma, type ProspectStatus } from "@dowser/db";
import { PROSPECT_STATUS_LABELS } from "@dowser/shared";
import { Badge, Empty, PageHeader, formatDate, statusTone } from "@/components/ui";
import { ScoreReport } from "@/components/ScoreReport";
import { scoreReportProps } from "@/components/scoreReportProps";

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; campaign?: string }> }) {
  const { status, q, campaign } = await searchParams;
  const campaigns = await prisma.campaign.findMany({
    select: { id: true, name: true, _count: { select: { prospects: true } } },
    orderBy: { createdAt: "asc" },
  });
  const campaignFilter = campaign === "none" ? { campaignId: null } : campaigns.some((c) => c.id === campaign) ? { campaignId: campaign } : {};
  const where = {
    ...campaignFilter,
    ...(status && status in PROSPECT_STATUS_LABELS ? { status: status as ProspectStatus } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { headline: { contains: q, mode: "insensitive" as const } },
            { company: { name: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };
  const [prospects, total] = await Promise.all([prisma.prospect.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: {
      company: { select: { name: true, industry: true, employeeCount: true, fitScore: true, signals: true, researchNote: true } },
      campaign: { select: { name: true, minScore: true } },
    },
  }), prisma.prospect.count({ where })]);

  return (
    <>
      <PageHeader
        title="Kişiler"
        subtitle={total > prospects.length ? `${total} kişi bulundu, son güncellenen ${prospects.length} tanesi gösteriliyor` : `${total} kişi`}
      />
      <form className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="İsim, unvan veya şirket ara…" />
        <select className="input max-w-[320px]" name="campaign" defaultValue={campaign ?? ""}>
          <option value="">Tüm kampanyalar</option>
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name} ({c._count.prospects})</option>)}
          <option value="none">Kampanyasız</option>
        </select>
        <select className="input max-w-[200px]" name="status" defaultValue={status ?? ""}>
          <option value="">Tüm durumlar</option>
          {Object.entries(PROSPECT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="rounded-lg border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50">Filtrele</button>
      </form>
      {prospects.length === 0 ? (
        <Empty>Kayıt bulunamadı.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Kişi</th>
                <th className="px-4 py-2 font-medium">Şirket</th>
                <th className="px-4 py-2 font-medium">Puan</th>
                <th className="px-4 py-2 font-medium">Durum</th>
                <th className="px-4 py-2 font-medium">Kampanya</th>
                <th className="px-4 py-2 font-medium">Son temas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {prospects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5">
                    <Link href={`/prospects/${p.id}`} className="font-medium text-ink-900 hover:text-brand-600">{p.fullName}</Link>
                    <div className="max-w-xs truncate text-xs text-slate-500">{p.headline}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{p.company?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 tabular-nums">{p.score == null ? "—" : <ScoreReport {...scoreReportProps({ ...p, score: p.score })} />}</td>
                  <td className="px-4 py-2.5"><Badge tone={statusTone[p.status]}>{PROSPECT_STATUS_LABELS[p.status]}</Badge></td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{p.campaign?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{formatDate(p.lastContactAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
