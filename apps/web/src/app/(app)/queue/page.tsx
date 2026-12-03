import { prisma } from "@dowser/db";
import { Empty, PageHeader } from "@/components/ui";
import { QueueCard } from "./QueueCard";
import { BulkApprove } from "./BulkApprove";

import Link from "next/link";

/** Kampanyası olmayan kişilerin taslakları (ör. kampanya silinmiş) bu sekmede toplanır */
const NONE = "none";

/** Davet notları ile mesajlar (ilk mesaj, takip, cevap) ayrı sekmelerde */
const TYPES = [
  { id: "invites", name: "Davet notları" },
  { id: "messages", name: "Mesajlar" },
] as const;
type TypeId = (typeof TYPES)[number]["id"];
const kindFilter = (t: TypeId) => (t === "invites" ? { equals: "INVITE_NOTE" as const } : { not: "INVITE_NOTE" as const });

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ campaign?: string; type?: string }> }) {
  // Her kampanyanın kendi kuyruğu var: önce hangi kampanyada kaç taslak beklediği
  const [pending, campaigns] = await Promise.all([
    prisma.message.findMany({ where: { status: "DRAFT" }, select: { kind: true, prospect: { select: { campaignId: true } } } }),
    prisma.campaign.findMany({ select: { id: true, name: true, active: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const counts = new Map<string, number>();
  for (const m of pending) {
    const k = m.prospect.campaignId ?? NONE;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  // Taslağı olan ya da aktif kampanyalar sekme olur
  const tabs = [
    ...campaigns.filter((c) => c.active || counts.has(c.id)).map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id) ?? 0 })),
    ...(counts.has(NONE) ? [{ id: NONE, name: "Kampanyasız", count: counts.get(NONE)! }] : []),
  ];
  const { campaign, type } = await searchParams;
  const current = tabs.find((t) => t.id === campaign) ?? tabs.find((t) => t.count > 0) ?? tabs[0];
  const inCurrent = pending.filter((m) => (m.prospect.campaignId ?? NONE) === current?.id);
  const typeCounts = {
    invites: inCurrent.filter((m) => m.kind === "INVITE_NOTE").length,
    messages: inCurrent.filter((m) => m.kind !== "INVITE_NOTE").length,
  };
  // Seçilmemişse, cevap ve ilk mesajlar daha acil olduğu için önce Mesajlar
  const currentType: TypeId = type === "invites" || type === "messages" ? type : typeCounts.messages > 0 || typeCounts.invites === 0 ? "messages" : "invites";

  const drafts = await prisma.message.findMany({
    where: { status: "DRAFT", kind: kindFilter(currentType), prospect: { campaignId: !current || current.id === NONE ? null : current.id } },
    orderBy: currentType === "invites" ? [{ prospect: { score: "desc" } }, { createdAt: "asc" }] : [{ kind: "desc" }, { createdAt: "asc" }],
    take: 50,
    include: {
      prospect: {
        include: {
          company: true,
          campaign: { select: { name: true } },
          messages: { where: { direction: "INBOUND" }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
  });

  return (
    <>
      <PageHeader
        title="Onay Kuyruğu"
        subtitle="AI'ın hazırladığı mesajları inceleyin. Onayladıklarınız limitler dahilinde gönderilir."
        action={drafts.length > 1 ? <BulkApprove ids={drafts.map((d) => d.id)} campaign={current?.name} invites={currentType === "invites"} /> : null}
      />
      {tabs.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {tabs.map((t) => (
            <Link
              key={t.id}
              href={`/queue?campaign=${t.id}`}
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${t.id === current?.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {t.name}
              <span className={`rounded-full px-1.5 text-xs ${t.id === current?.id ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{t.count}</span>
            </Link>
          ))}
        </div>
      )}
      {current && (
        <div className="mb-4 flex gap-6 border-b border-slate-200 text-sm">
          {TYPES.map((t) => (
            <Link
              key={t.id}
              href={`/queue?campaign=${current.id}&type=${t.id}`}
              className={`-mb-px flex items-center gap-2 border-b-2 pb-2 ${t.id === currentType ? "border-slate-900 font-medium text-ink-900" : "border-transparent text-slate-500 hover:text-slate-700"}`}
            >
              {t.name}
              <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{typeCounts[t.id]}</span>
            </Link>
          ))}
        </div>
      )}
      {drafts.length === 0 ? (
        <Empty>
          {currentType === "invites"
            ? "Onay bekleyen davet notu yok. AI yeni adayları araştırdıkça burada görünecekler."
            : "Onay bekleyen mesaj yok. Daveti kabul edenlere ve cevap verenlere yazılan mesajlar burada görünür."}
        </Empty>
      ) : (
        <div className="space-y-4">
          {drafts.map((d) => (
            <QueueCard
              key={d.id}
              message={{ id: d.id, kind: d.kind, step: d.step, body: d.body, aiReason: d.aiReason }}
              context={d.kind === "REPLY" ? (d.prospect.messages[0]?.body ?? null) : null}
              prospect={{
                fullName: d.prospect.fullName,
                headline: d.prospect.headline,
                linkedinUrl: d.prospect.linkedinUrl,
                score: d.prospect.score,
                scoreReason: d.prospect.scoreReason,
                campaign: d.prospect.campaign?.name ?? null,
              }}
              company={
                d.prospect.company
                  ? {
                      name: d.prospect.company.name,
                      industry: d.prospect.company.industry,
                      employeeCount: d.prospect.company.employeeCount,
                      signals: (d.prospect.company.signals as string[]) ?? [],
                      fitScore: d.prospect.company.fitScore,
                    }
                  : null
              }
            />
          ))}
        </div>
      )}
    </>
  );
}
