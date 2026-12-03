"use client";

import { useState, useTransition } from "react";
import { Check, ExternalLink, RefreshCw, Send, X } from "lucide-react";
import { INVITE_NOTE_MAX, MESSAGE_KIND_LABELS } from "@dowser/shared";
import { Badge, Button } from "@/components/ui";
import { approveMessage, approveWithoutNote, rejectMessage } from "./actions";

type Props = {
  message: { id: string; kind: string; step: number; body: string; aiReason: string | null };
  prospect: { fullName: string; headline: string | null; linkedinUrl: string; score: number | null; scoreReason: string | null; campaign: string | null };
  company: { name: string; industry: string | null; employeeCount: string | null; signals: string[]; fitScore: number | null } | null;
  /** Cevap taslaklarında, kişinin yanıtlanan mesajı */
  context?: string | null;
};

export function QueueCard({ message, prospect, company, context }: Props) {
  const [body, setBody] = useState(message.body);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isInvite = message.kind === "INVITE_NOTE";
  const tooLong = isInvite && body.length > INVITE_NOTE_MAX;

  const run = (fn: () => Promise<void>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : "İşlem başarısız");
      }
    });

  return (
    <article className="grid gap-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm md:grid-cols-[280px_1fr]">
      <aside className="space-y-3 border-b border-slate-100 bg-slate-50/60 p-4 text-sm md:border-b-0 md:border-r">
        <div>
          <a href={prospect.linkedinUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold text-ink-900 hover:text-brand-600">
            {prospect.fullName} <ExternalLink size={12} />
          </a>
          <p className="text-xs text-slate-500">{prospect.headline}</p>
        </div>
        {company && (
          <div>
            <div className="font-medium text-slate-700">{company.name}</div>
            <div className="text-xs text-slate-500">{[company.industry, company.employeeCount && `${company.employeeCount} çalışan`].filter(Boolean).join(" · ")}</div>
            {company.signals.length > 0 && (
              <ul className="mt-2 space-y-1">
                {company.signals.slice(0, 3).map((s) => (
                  <li key={s} className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">● {s}</li>
                ))}
                {company.signals.length > 3 && (
                  <li>
                    <details className="text-xs">
                      <summary className="cursor-pointer text-slate-500 hover:text-slate-700">{company.signals.length - 3} sinyal daha</summary>
                      <ul className="mt-1 space-y-1">
                        {company.signals.slice(3).map((s) => (
                          <li key={s} className="rounded bg-emerald-50 px-2 py-1 text-emerald-800">● {s}</li>
                        ))}
                      </ul>
                    </details>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {prospect.score !== null && <Badge tone={prospect.score >= 75 ? "green" : "amber"}>Kişi puanı {prospect.score}</Badge>}
          {company?.fitScore != null && <Badge tone="blue">Şirket uyumu {company.fitScore}</Badge>}
        </div>
        {prospect.scoreReason && <p className="text-xs text-slate-500">{prospect.scoreReason}</p>}
      </aside>

      <div className="flex flex-col p-4">
        <div className="mb-2 flex items-center gap-2">
          <Badge tone="violet">{MESSAGE_KIND_LABELS[message.kind]}</Badge>
          {message.step > 0 && <span className="text-xs text-slate-400">Adım {message.step}</span>}
          {prospect.campaign && <span className="ml-auto truncate text-xs text-slate-400">{prospect.campaign}</span>}
        </div>
        {context && (
          <blockquote className="mb-2 whitespace-pre-line rounded-lg border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            <span className="mb-0.5 block text-xs font-medium text-slate-500">{prospect.fullName} yazdı:</span>
            {context}
          </blockquote>
        )}
        <textarea className={`input resize-y leading-relaxed ${isInvite ? "h-24" : "min-h-32 flex-1"}`} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-1 flex justify-between text-xs">
          <span className="text-slate-400">{message.aiReason && `AI notu: ${message.aiReason}`}</span>
          {isInvite && <span className={tooLong ? "font-medium text-rose-600" : "text-slate-400"}>{body.length}/{INVITE_NOTE_MAX}</span>}
        </div>
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={pending} onClick={() => run(() => rejectMessage(message.id, false))}>
            <X size={16} /> Reddet
          </Button>
          <Button variant="secondary" disabled={pending} onClick={() => run(() => rejectMessage(message.id, true))}>
            <RefreshCw size={16} /> Yeniden yazdır
          </Button>
          {isInvite && (
            <Button variant="secondary" disabled={pending} onClick={() => run(() => approveWithoutNote([message.id]))}>
              <Send size={16} /> Notsuz gönder
            </Button>
          )}
          <Button disabled={pending || tooLong} onClick={() => run(() => approveMessage(message.id, body))}>
            <Check size={16} /> {body === message.body ? "Onayla" : "Düzenlenmiş hâliyle onayla"}
          </Button>
        </div>
      </div>
    </article>
  );
}
