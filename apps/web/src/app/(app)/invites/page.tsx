import Link from "next/link";
import { prisma } from "@dowser/db";
import { Badge, Empty, PageHeader, formatDate } from "@/components/ui";
import { getInvitesSeenAt } from "@/lib/invites";
import { MarkSeen } from "./MarkSeen";

/** Gönderilen bağlantı davetleri: kim, ne zaman, notlu mu, kabul edildi mi */
export default async function InvitesPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams;
  const [invites, accounts, seenAt] = await Promise.all([
    prisma.message.findMany({
      where: { kind: "INVITE_NOTE", status: "SENT", dryRun: false },
      orderBy: { sentAt: "desc" },
      include: {
        prospect: {
          include: {
            company: { select: { name: true } },
            campaign: { select: { name: true } },
            actions: { where: { type: { in: ["INVITE", "ACCEPTANCE_CHECK"] }, result: "OK" }, select: { type: true, detail: true, createdAt: true } },
          },
        },
      },
    }),
    prisma.accountHealth.findMany({ select: { id: true, label: true, accountName: true } }),
    getInvitesSeenAt(),
  ]);
  const accountName = (id: string | null) => {
    const a = accounts.find((x) => x.id === id);
    return a?.label || a?.accountName || id || "—";
  };

  const rows = invites.map((m) => {
    const p = m.prospect;
    const sentLog = p.actions.find((a) => a.type === "INVITE");
    const acceptedAt = p.actions.find((a) => a.type === "ACCEPTANCE_CHECK")?.createdAt ?? null;
    // Kabul kaydı yoksa da kişi daveti geçmiş durumdaysa (ör. elle bağlandı) kabul edilmiş sayılır
    const accepted = !!acceptedAt || !["INVITED", "INVITE_PENDING"].includes(p.status);
    return {
      id: m.id,
      p,
      sentAt: m.sentAt,
      withNote: !/notsuz/i.test(sentLog?.detail ?? ""),
      note: m.body,
      accepted,
      acceptedAt,
      isNew: !!acceptedAt && (!seenAt || acceptedAt > seenAt),
    };
  });
  const acceptedCount = rows.filter((r) => r.accepted).length;
  const unseen = rows.filter((r) => r.isNew).length;
  const shown = filter === "accepted" ? rows.filter((r) => r.accepted) : filter === "pending" ? rows.filter((r) => !r.accepted) : rows;
  const tab = (key: string | undefined, label: string, n: number) => (
    <Link
      href={key ? `/invites?filter=${key}` : "/invites"}
      className={`rounded-lg px-3 py-1.5 text-sm ${filter === key ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50"}`}
    >
      {label} <span className="tabular-nums text-slate-400">{n}</span>
    </Link>
  );

  return (
    <>
      <MarkSeen unseen={unseen} />
      <PageHeader
        title="Davetler"
        subtitle={`${rows.length} davet gönderildi, ${acceptedCount} tanesi kabul edildi${rows.length ? ` (%${Math.round((acceptedCount / rows.length) * 100)})` : ""}`}
      />
      {unseen > 0 && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {unseen === 1 ? "1 davet" : `${unseen} davet`} son baktığınızdan beri kabul edildi. Yeni kabuller aşağıda işaretli.
        </div>
      )}
      <div className="mb-4 flex gap-1">
        {tab(undefined, "Tümü", rows.length)}
        {tab("pending", "Bekleyen", rows.length - acceptedCount)}
        {tab("accepted", "Kabul edilen", acceptedCount)}
      </div>
      {shown.length === 0 ? (
        <Empty>{rows.length === 0 ? "Henüz davet gönderilmedi." : "Bu filtrede davet yok."}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Kişi</th>
                <th className="px-4 py-2 font-medium">Şirket</th>
                <th className="px-4 py-2 font-medium">Gönderilme</th>
                <th className="px-4 py-2 font-medium">Not</th>
                <th className="px-4 py-2 font-medium">Durum</th>
                <th className="px-4 py-2 font-medium">Gönderen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((r) => (
                <tr key={r.id} className={r.isNew ? "bg-emerald-50/50" : "hover:bg-slate-50/60"}>
                  <td className="px-4 py-2.5">
                    <Link href={`/prospects/${r.p.id}`} className="font-medium text-ink-900 hover:text-brand-600">{r.p.fullName}</Link>
                    <div className="max-w-[260px] truncate text-xs text-slate-500">{r.p.headline}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    <div className="max-w-[240px] truncate" title={r.p.company?.name}>{r.p.company?.name ?? "—"}</div>
                    {r.p.campaign && <div className="max-w-[240px] truncate text-xs text-slate-400">{r.p.campaign.name}</div>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{formatDate(r.sentAt)}</td>
                  <td className="px-4 py-2.5">
                    {r.withNote ? (
                      <span title={r.note} className="cursor-help"><Badge tone="blue">Notlu</Badge></span>
                    ) : (
                      <Badge>Notsuz</Badge>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    {r.accepted ? (
                      <div className="flex items-center gap-1.5">
                        <Badge tone="green">Kabul edildi</Badge>
                        {r.isNew && <Badge tone="amber">Yeni</Badge>}
                      </div>
                    ) : (
                      <Badge tone="slate">Bekliyor</Badge>
                    )}
                    {r.acceptedAt && <div className="mt-0.5 text-xs text-slate-400">{formatDate(r.acceptedAt)}</div>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{accountName(r.p.senderAccount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
