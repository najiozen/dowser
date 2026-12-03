import Link from "next/link";
import { prisma } from "@dowser/db";
import { MESSAGE_KIND_LABELS, REPLY_CLASS_LABELS, isManualMessage } from "@dowser/shared";
import { Badge, Empty, PageHeader, formatDate, type Tone } from "@/components/ui";

const classTone: Record<string, Tone> = { INTERESTED: "green", QUESTION: "blue", REFERRAL: "violet", LATER: "amber", NOT_INTERESTED: "red", OTHER: "slate" };

/** Sohbet durumu: cevap geldiyse yeşil, son mesajımız görüldü ama cevap yoksa kırmızı, henüz görülmediyse sarı */
const STATES = {
  waiting: { label: "Cevap bekleniyor", bar: "bg-amber-400", tone: "amber" as Tone },
  seen: { label: "Görüldü, cevap yok", bar: "bg-rose-500", tone: "red" as Tone },
  replied: { label: "Cevap verdi", bar: "bg-emerald-500", tone: "green" as Tone },
};
type State = keyof typeof STATES;
const FILTERS = [{ id: "all", name: "Tümü" }, ...(Object.keys(STATES) as State[]).map((id) => ({ id, name: STATES[id].label }))];

/** Gelen kutusunda yalnız gerçekten gönderilmiş mesajlar (davet notları, reddedilen/başarısız taslaklar ve deneme gönderimleri hariç) */
const SENT_MESSAGE = { direction: "OUTBOUND" as const, status: "SENT" as const, dryRun: false, kind: { not: "INVITE_NOTE" as const } };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  const prospects = await prisma.prospect.findMany({
    where: { messages: { some: SENT_MESSAGE } },
    include: {
      company: { select: { name: true } },
      messages: { where: { OR: [SENT_MESSAGE, { direction: "INBOUND" }] }, orderBy: { createdAt: "asc" } },
    },
  });

  const threads = prospects
    .map((p) => {
      const at = (m: (typeof p.messages)[number]) => m.sentAt ?? m.createdAt;
      const msgs = [...p.messages].sort((a, b) => at(a).getTime() - at(b).getTime());
      const outbound = msgs.filter((m) => m.direction === "OUTBOUND");
      const lastOut = outbound[outbound.length - 1];
      const lastIn = msgs.filter((m) => m.direction === "INBOUND").pop();
      const state: State = lastIn ? "replied" : lastOut?.seenAt ? "seen" : "waiting";
      return { p, msgs, lastOut, lastIn, state, last: at(msgs[msgs.length - 1]), at };
    })
    .sort((a, b) => b.last.getTime() - a.last.getTime());

  const counts = { all: threads.length, waiting: 0, seen: 0, replied: 0 } as Record<string, number>;
  for (const t of threads) counts[t.state]++;
  const { durum } = await searchParams;
  const filter = FILTERS.some((f) => f.id === durum) ? durum! : "all";
  const shown = filter === "all" ? threads : threads.filter((t) => t.state === filter);

  return (
    <>
      <PageHeader title="Gelen Kutusu" subtitle="Gönderdiğimiz mesajlar ve gelen cevaplar. Görüldü bilgisi gelen kutusu taramasında LinkedIn'den okunur." />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={f.id === "all" ? "/inbox" : `/inbox?durum=${f.id}`}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${f.id === filter ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {f.id !== "all" && <span className={`h-2.5 w-2.5 rounded-full ${STATES[f.id as State].bar}`} />}
            {f.name}
            <span className={`rounded-full px-1.5 text-xs ${f.id === filter ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{counts[f.id]}</span>
          </Link>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty>{threads.length === 0 ? "Henüz mesaj gönderilmedi." : "Bu durumda sohbet yok."}</Empty>
      ) : (
        <div className="space-y-3">
          {shown.map(({ p, msgs, lastOut, lastIn, state, last, at }) => {
            const s = STATES[state];
            return (
              <details key={p.id} className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <summary className="flex cursor-pointer list-none gap-4 py-4 pl-0 pr-5 hover:bg-slate-50/60">
                  <span className={`w-1.5 shrink-0 self-stretch rounded-r ${s.bar}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/prospects/${p.id}`} className="font-medium text-ink-900 hover:underline">
                        {p.fullName}
                      </Link>
                      <span className="text-xs text-slate-500">{p.company?.name}</span>
                      <Badge tone={s.tone}>{s.label}</Badge>
                      {lastIn?.replyClass && <Badge tone={classTone[lastIn.replyClass]}>{REPLY_CLASS_LABELS[lastIn.replyClass]}</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                      {lastIn ? (
                        <>{lastIn.body}</>
                      ) : (
                        <>
                          <span className="text-slate-400">Siz: </span>
                          {lastOut?.body}
                        </>
                      )}
                    </p>
                    {state === "seen" && lastOut?.seenAt && <p className="mt-1 text-xs text-rose-600">Görüldü · {formatDate(lastOut.seenAt)}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">{formatDate(last)}</span>
                </summary>
                <div className="space-y-3 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
                  {msgs.map((m) => {
                    const out = m.direction === "OUTBOUND";
                    return (
                      <div key={m.id} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${out ? "bg-brand-50 text-slate-800" : "border border-slate-200 bg-white text-slate-800"}`}>
                          <p className="whitespace-pre-line">{m.body}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            {out ? (isManualMessage(m) ? "Elle (LinkedIn)" : MESSAGE_KIND_LABELS[m.kind]) : p.fullName} · {formatDate(at(m))}
                            {out && m.seenAt && ` · Görüldü`}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}
