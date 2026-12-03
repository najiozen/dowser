import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { prisma } from "@dowser/db";
import { MESSAGE_KIND_LABELS, PROSPECT_STATUS_LABELS, REPLY_CLASS_LABELS, isManualMessage } from "@dowser/shared";
import { Badge, Card, PageHeader, formatDate, statusTone } from "@/components/ui";
import { ScoreReport } from "@/components/ScoreReport";
import { scoreReportProps } from "@/components/scoreReportProps";
import { setProspectStatus } from "./actions";

export default async function ProspectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await prisma.prospect.findUnique({
    where: { id },
    include: { company: true, campaign: true, messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!p) notFound();
  const signals = (p.company?.signals as string[] | undefined) ?? [];

  return (
    <>
      <PageHeader
        title={p.fullName}
        subtitle={p.headline ?? undefined}
        action={
          <a href={p.linkedinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline">
            LinkedIn profili <ExternalLink size={14} />
          </a>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card title="Durum">
            <div className="mb-3"><Badge tone={statusTone[p.status]}>{PROSPECT_STATUS_LABELS[p.status]}</Badge></div>
            <form action={setProspectStatus} className="flex gap-2">
              <input type="hidden" name="id" value={p.id} />
              <select name="status" defaultValue={p.status} className="input">
                {Object.entries(PROSPECT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50">Güncelle</button>
            </form>
            <dl className="mt-4 space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Puan</dt><dd>{p.score == null ? "—" : <ScoreReport {...scoreReportProps({ ...p, score: p.score })} />}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Önerilen ürün</dt><dd>{p.suggestedOffering ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Kampanya</dt><dd>{p.campaign?.name ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Sonraki işlem</dt><dd>{formatDate(p.nextActionAt)}</dd></div>
            </dl>
            {p.scoreReason && <p className="mt-3 text-xs text-slate-500">{p.scoreReason}</p>}
          </Card>
          {p.company && (
            <Card title={p.company.name}>
              <div className="space-y-2 text-sm">
                <div className="text-slate-500">{[p.company.industry, p.company.employeeCount, p.company.location].filter(Boolean).join(" · ")}</div>
                {p.company.website && <a className="text-brand-600 hover:underline" href={p.company.website} target="_blank" rel="noreferrer">{p.company.website}</a>}
                {signals.map((s) => <div key={s} className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">● {s}</div>)}
                {p.company.researchNote && <p className="whitespace-pre-line text-xs text-slate-600">{p.company.researchNote}</p>}
              </div>
            </Card>
          )}
        </div>
        <Card title="Mesaj geçmişi" className="lg:col-span-2">
          {p.messages.length === 0 ? (
            <p className="text-sm text-slate-400">Henüz mesaj yok.</p>
          ) : (
            <div className="space-y-3">
              {p.messages.map((m) => (
                <div key={m.id} className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${m.direction === "INBOUND" ? "bg-slate-100" : "ml-auto bg-brand-50"}`}>
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{MESSAGE_KIND_LABELS[m.kind]}</span>
                    <Badge tone={m.status === "SENT" || m.status === "RECEIVED" ? "green" : m.status === "FAILED" ? "red" : "amber"}>{m.status}</Badge>
                    {m.replyClass && <Badge tone="violet">{REPLY_CLASS_LABELS[m.replyClass]}</Badge>}
                    {isManualMessage(m) && <Badge tone="slate">Elle (LinkedIn)</Badge>}
                    <span className="ml-auto">{formatDate(m.sentAt ?? m.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-line">{m.body}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
