import { notFound } from "next/navigation";
import { prisma } from "@dowser/db";
import { LANGUAGE_LABELS, MESSAGE_KIND_LABELS, campaignFiltersSchema, sequenceSchema, type SequenceStep } from "@dowser/shared";
import { Badge, Card, PageHeader } from "@/components/ui";
import { saveCampaign } from "../actions";

const SIZES = ["11-50", "51-200", "201-500", "501-1000", "1001-5000", "5001+"];

const DEFAULT_SEQUENCE: SequenceStep[] = [
  { step: 0, kind: "INVITE_NOTE", delayDays: 0, guidance: "Kısa, merak uyandıran, satış kokmayan davet notu" },
  { step: 1, kind: "FIRST_MESSAGE", delayDays: 1, guidance: "Şirkete özel bir gözlem + somut değer + 15 dk görüşme teklifi" },
  { step: 2, kind: "FOLLOW_UP", delayDays: 4, guidance: "Sektöre uygun referans hikayesi" },
  { step: 3, kind: "FOLLOW_UP", delayDays: 10, guidance: "Nazik kapanış, kapıyı açık bırak" },
];

export default async function CampaignEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = id === "new" ? null : await prisma.campaign.findUnique({ where: { id } });
  if (id !== "new" && !c) notFound();

  const f = campaignFiltersSchema.parse(c?.filters ?? {});
  const seqParsed = sequenceSchema.safeParse(c?.sequence);
  const seq = seqParsed.success && seqParsed.data.length ? seqParsed.data : DEFAULT_SEQUENCE;

  // Hedef listeden gelen şirketler (ör. bir ajans veya iş ortağı listesi)
  const [targetGroups, competitors, recent] = c
    ? await Promise.all([
        prisma.campaignTarget.groupBy({ by: ["status"], where: { campaignId: c.id }, _count: true }),
        prisma.campaignTarget.findMany({
          where: { campaignId: c.id, status: "SKIPPED", note: { startsWith: "Rakip" } },
          orderBy: { updatedAt: "desc" },
          take: 10,
          include: { company: { select: { name: true, website: true } } },
        }),
        prisma.campaignTarget.findMany({
          where: { campaignId: c.id, status: "SEARCHED" },
          orderBy: { searchedAt: "desc" },
          take: 10,
          include: { company: { select: { name: true, managerName: true } } },
        }),
      ])
    : [[], [], []];
  const tc = Object.fromEntries(targetGroups.map((g) => [g.status, g._count])) as Record<string, number>;
  const targetTotal = targetGroups.reduce((n, g) => n + g._count, 0);

  return (
    <>
      <PageHeader title={c ? c.name : "Yeni kampanya"} subtitle="Hedef kitleyi ve mesaj dizisini tanımlayın" />
      {targetTotal > 0 && (
        <div className="mb-6">
        <Card title={`Hedef şirket listesi (${targetTotal})`}>
          <div className="mb-4 flex flex-wrap gap-2 text-sm">
            <Badge>{tc.PENDING ?? 0} araştırılmayı bekliyor</Badge>
            <Badge tone="blue">{tc.READY ?? 0} kişi aranacak</Badge>
            <Badge tone="green">{tc.SEARCHED ?? 0} şirkette arandı</Badge>
            <Badge tone="amber">{tc.SKIPPED ?? 0} elendi</Badge>
          </div>
          <p className="mb-3 text-xs text-slate-500">
            Şirketler önce AI ile web'den araştırılır. Benzer kendi ürünü olan rakipler ve uygun olmayanlar elenir, kalanlarda yönetici adıyla LinkedIn'de kişi aranır.
          </p>
          <div className="grid gap-6 md:grid-cols-2 text-sm">
            <div>
              <h4 className="mb-2 font-medium">Son aranan şirketler</h4>
              {recent.length ? (
                <ul className="space-y-1">{recent.map((t) => <li key={t.id}><span className="font-medium">{t.company.name}</span>{t.company.managerName ? ` · ${t.company.managerName}` : ""}<div className="text-xs text-slate-500">{t.note}</div></li>)}</ul>
              ) : <p className="text-xs text-slate-500">Henüz yok.</p>}
            </div>
            <div>
              <h4 className="mb-2 font-medium">Rakip diye elenenler</h4>
              {competitors.length ? (
                <ul className="space-y-1">{competitors.map((t) => <li key={t.id}><span className="font-medium">{t.company.name}</span><div className="text-xs text-slate-500">{t.note}</div></li>)}</ul>
              ) : <p className="text-xs text-slate-500">Henüz yok.</p>}
            </div>
          </div>
        </Card>
        </div>
      )}
      <form action={saveCampaign} className="space-y-6">
        <input type="hidden" name="id" value={c?.id ?? ""} />
        <Card title="Genel">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Kampanya adı"><input className="input" name="name" defaultValue={c?.name} required /></Field>
            <Field label="Hangi ürün/hizmetle yaklaşılacak (boşsa AI kişiye göre seçer)">
              <input className="input" name="offering" defaultValue={c?.offering ?? ""} placeholder="Bilgi bankasındaki adıyla, ör. Acme Stock" />
            </Field>
            <Field label="Mesaj dili">
              <select className="input" name="language" defaultValue={c?.language ?? "TR"}>
                {Object.entries(LANGUAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Çalışma modu">
              <select className="input" name="mode" defaultValue={c?.mode ?? "APPROVAL"}>
                <option value="APPROVAL">Onaylı — her mesaj onayınızdan geçer</option>
                <option value="AUTO">Otomatik — AI yazar ve gönderir</option>
              </select>
            </Field>
            <Field label="Minimum kişi puanı (0–100)"><input className="input" type="number" name="minScore" min={0} max={100} defaultValue={c?.minScore ?? 60} /></Field>
          </div>
        </Card>

        <Card title="Hedef kitle">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Kime satıyoruz?">
              <select className="input" name="audience" defaultValue={f.audience}>
                <option value="CUSTOMER">Son müşteri — ürünü kendisi kullanacak şirket</option>
                <option value="PARTNER">İş ortağı — ürünü kendi müşterilerine kuran ya da öneren ajans/çözüm ortağı</option>
              </select>
            </Field>
            <Field label="Anahtar kelimeler (LinkedIn arama sözdizimi)"><input className="input" name="keywords" defaultValue={f.keywords} placeholder="e-ticaret OR pazaryeri" /></Field>
            <Field label="Unvanlar (virgülle)"><input className="input" name="titles" defaultValue={f.titles.join(", ")} placeholder="Genel Müdür, CFO, IT Müdürü" /></Field>
            <Field label="Sektörler (virgülle)"><input className="input" name="industries" defaultValue={f.industries.join(", ")} placeholder="Tekstil, Gıda, Otomotiv" /></Field>
            <Field label="Lokasyonlar (virgülle)"><input className="input" name="locations" defaultValue={f.locations.join(", ")} placeholder="İstanbul, Ankara" /></Field>
            <Field label="Sales Navigator arama linki (yakında desteklenecek)"><input className="input" name="salesNavigatorUrl" defaultValue={f.salesNavigatorUrl} placeholder="https://www.linkedin.com/sales/search/people?..." /></Field>
            <Field label="Şirket büyüklüğü">
              <div className="flex flex-wrap gap-3 pt-1">
                {SIZES.map((s) => (
                  <label key={s} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name="companySizes" value={s} defaultChecked={f.companySizes.includes(s)} /> {s}
                  </label>
                ))}
              </div>
            </Field>
          </div>
        </Card>

        <Card title="Mesaj dizisi">
          <p className="mb-4 text-xs text-slate-500">Kişi cevap verdiği anda dizi durur. Yönergeler AI'a mesajı nasıl yazması gerektiğini anlatır.</p>
          <div className="space-y-3">
            {seq.map((s, i) => (
              <div key={i} className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-[160px_110px_1fr]">
                <input type="hidden" name="seq_kind" value={s.kind} />
                <div className="text-sm font-medium text-slate-700">{i}. {MESSAGE_KIND_LABELS[s.kind]}</div>
                <Field label="Bekleme (gün)"><input className="input" type="number" min={0} name="seq_delay" defaultValue={s.delayDays} /></Field>
                <Field label="AI yönergesi"><input className="input" name="seq_guidance" defaultValue={s.guidance} /></Field>
              </div>
            ))}
          </div>
        </Card>

        <div className="flex justify-end">
          <button className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700">Kaydet</button>
        </div>
      </form>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      {children}
    </div>
  );
}
