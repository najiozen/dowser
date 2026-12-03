"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, X } from "lucide-react";
import { SCORE_CRITERIA, type ScoreCriterion, type ScoreDetails } from "@dowser/shared";
import { Badge, formatDate } from "@/components/ui";

export type ScoreReportProps = {
  fullName: string;
  score: number;
  minScore: number | null;
  reason: string | null;
  focus: string | null;
  details: ScoreDetails | null;
  campaignName: string | null;
  company: {
    name: string;
    industry: string | null;
    employeeCount: string | null;
    fitScore: number | null;
    signals: string[];
    researchNote: string | null;
  } | null;
};

const barTone = (pct: number) => (pct >= 70 ? "bg-emerald-500" : pct >= 40 ? "bg-amber-500" : "bg-rose-400");

/** Puanı gösteren buton; tıklanınca puanın kriter kriter dökümünü açar. */
export function ScoreReport(props: ScoreReportProps) {
  const [open, setOpen] = useState(false);
  const passes = props.minScore == null || props.score >= props.minScore;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Puan raporunu aç"
        className={clsx(
          "rounded-md px-2 py-0.5 tabular-nums font-medium underline decoration-dotted underline-offset-4 hover:bg-slate-100",
          passes ? "text-emerald-700" : "text-slate-500",
        )}
      >
        {props.score}
      </button>
      {open && <Report {...props} passes={passes} onClose={() => setOpen(false)} />}
    </>
  );
}

function Report({ onClose, passes, ...p }: ScoreReportProps & { passes: boolean; onClose: () => void }) {
  const d = p.details;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-10" onClick={onClose}>
      <div className="w-full max-w-xl rounded-xl bg-white text-left shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Puan raporu">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink-900">{p.fullName}</h2>
            <p className="text-xs text-slate-500">
              Puan raporu{d ? ` · ${formatDate(d.scoredAt)}` : ""}
              {p.campaignName ? ` · ${p.campaignName}` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Kapat">
            <X size={18} />
          </button>
        </header>

        <div className="space-y-5 px-5 py-4 text-sm">
          <div className="flex flex-wrap items-center gap-4">
            <div className="text-4xl font-semibold tabular-nums text-ink-900">
              {p.score}
              <span className="text-base font-normal text-slate-400"> / 100</span>
            </div>
            <div className="space-y-1">
              {p.minScore != null && (
                <Badge tone={passes ? "green" : "slate"}>
                  {passes ? "Eşiği geçti" : "Eşiğin altında"} (eşik {p.minScore})
                </Badge>
              )}
              <div className="flex flex-wrap gap-1">
                {d && <Badge tone={d.isDecisionMaker ? "blue" : "slate"}>{d.isDecisionMaker ? "Karar verici" : "Karar verici değil"}</Badge>}
                {p.focus && <Badge tone="violet">{p.focus}</Badge>}
              </div>
            </div>
          </div>

          {p.reason && <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{p.reason}</p>}

          {d ? (
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Puanın dökümü</h3>
              {(Object.keys(SCORE_CRITERIA) as ScoreCriterion[]).map((k) => {
                const c = d.breakdown[k];
                const pct = c.max ? Math.round((c.points / c.max) * 100) : 0;
                return (
                  <div key={k}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{SCORE_CRITERIA[k].label}</span>
                      <span className="tabular-nums text-slate-600">
                        {c.points} / {c.max}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className={clsx("h-full rounded-full", barTone(pct))} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{c.note}</p>
                  </div>
                );
              })}
            </section>
          ) : (
            <p className="text-xs text-slate-500">Bu kişi kriter dökümü eklenmeden önce puanlandı; yalnız özet gerekçe var.</p>
          )}

          {d && (d.risks.length > 0 || !d.companyResearched) && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Dikkat edilecekler</h3>
              {!d.companyResearched && (
                <div className="flex gap-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" /> Puanlanırken şirket araştırması henüz yoktu.
                </div>
              )}
              {d.risks.map((r) => (
                <div key={r} className="flex gap-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {r}
                </div>
              ))}
            </section>
          )}

          {p.company && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Şirket: {p.company.name}</h3>
              <div className="text-xs text-slate-500">
                {[p.company.industry, p.company.employeeCount && `${p.company.employeeCount} çalışan`, p.company.fitScore != null && `uygunluk ${p.company.fitScore}/100`]
                  .filter(Boolean)
                  .join(" · ") || "Şirket henüz araştırılmadı."}
              </div>
              {p.company.signals.map((s) => (
                <div key={s} className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">● {s}</div>
              ))}
              {p.company.researchNote && <p className="whitespace-pre-line text-xs text-slate-600">{p.company.researchNote}</p>}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
