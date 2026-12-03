"use client";

import { useEffect, useState } from "react";
import { ACTION_TYPE_LABELS } from "@dowser/shared";
import { Badge, type Tone } from "./ui";

type Item = { id: string; type: string; result: string; detail: string | null; error: string | null; screenshot: string | null; createdAt: string; prospectName: string | null };

type Status = {
  paused: boolean;
  pauseReason: string | null;
  workerHeartbeat: string | null;
  activity: string | null;
  activityDetail: string | null;
  activitySince: string | null;
  nextTaskAt: string | null;
  aiHeartbeat: string | null;
  aiActivity: string | null;
  aiActivitySince: string | null;
};

const resultTone: Record<string, Tone> = { OK: "green", DRY_RUN: "amber", SKIPPED: "slate", FAILED: "red", BLOCKED: "red" };
const resultLabel: Record<string, string> = { OK: "Başarılı", DRY_RUN: "Simülasyon", SKIPPED: "Atlandı", FAILED: "Hata", BLOCKED: "Engellendi" };

export function LiveFeed() {
  const [items, setItems] = useState<Item[]>([]);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    const es = new EventSource("/api/feed");
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => {
      const incoming: Item[] = JSON.parse(e.data);
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...incoming.filter((i) => !seen.has(i.id)), ...prev].slice(0, 50);
      });
    };
    es.addEventListener("status", (e) => setStatus(JSON.parse((e as MessageEvent).data)));
    return () => es.close();
  }, []);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2 text-xs text-slate-500">
        <span className={`h-2 w-2 rounded-full ${connected ? "animate-pulse bg-emerald-500" : "bg-slate-300"}`} />
        {connected ? "Canlı" : "Bağlanıyor…"}
      </div>
      {status && <NowPanel s={status} />}
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">Henüz işlem yok.</p>
      ) : (
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 py-2 text-sm">
              <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-slate-400">
                {new Date(i.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <span className="w-32 shrink-0 font-medium text-slate-700">{ACTION_TYPE_LABELS[i.type] ?? i.type}</span>
              <span className="min-w-0 flex-1 truncate text-slate-600">
                {i.prospectName && <b className="font-medium">{i.prospectName} · </b>}
                {i.error ?? i.detail}
              </span>
              {i.screenshot && (
                <a href={`/api/screenshots/${i.screenshot}`} target="_blank" rel="noreferrer" className="shrink-0 text-xs text-brand-600 hover:underline">
                  Ekran
                </a>
              )}
              <Badge tone={resultTone[i.result]}>{resultLabel[i.result] ?? i.result}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Heartbeat bu kadar eskiyse servis çalışmıyor sayılır (worker ve AI 30 sn'de bir yazar) */
const STALE_MS = 90_000;

const clock = (ms: number) => {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};

/** Worker ve AI'ın şu an ne yaptığı; süreler saniye saniye ilerler */
function NowPanel({ s }: { s: Status }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const age = (iso: string | null) => (iso ? now - new Date(iso).getTime() : Infinity);

  const bot =
    age(s.workerHeartbeat) > STALE_MS
      ? { dot: "bg-slate-300", title: "Bot çalışmıyor", detail: "Worker servisinden sinyal gelmiyor", right: null }
      : s.paused
        ? { dot: "bg-amber-500", title: "Duraklatıldı", detail: s.pauseReason, right: null }
        : s.activity
          ? { dot: "animate-pulse bg-brand-500", title: s.activity, detail: s.activityDetail, right: clock(age(s.activitySince)) }
          : {
              dot: "bg-slate-400",
              title: "Boşta",
              detail: s.activityDetail,
              right: s.nextTaskAt && -age(s.nextTaskAt) > 0 ? `sıradaki iş ${clock(-age(s.nextTaskAt))} sonra` : null,
            };
  const ai =
    age(s.aiHeartbeat) > STALE_MS
      ? { dot: "bg-slate-300", title: "AI servisi çalışmıyor", right: null }
      : s.aiActivity
        ? { dot: "animate-pulse bg-violet-500", title: s.aiActivity, right: clock(age(s.aiActivitySince)) }
        : { dot: "bg-slate-400", title: "Boşta", right: null };

  return (
    <div className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60 text-sm">
      <div className="flex items-center gap-3 px-3 py-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${bot.dot}`} />
        <span className="w-16 shrink-0 text-xs font-medium uppercase tracking-wide text-slate-500">Bot</span>
        <span className="min-w-0 flex-1 truncate">
          <b className="font-medium text-slate-800">{bot.title}</b>
          {bot.detail && <span className="text-slate-500"> · {bot.detail}</span>}
        </span>
        {bot.right && <span className="shrink-0 text-xs tabular-nums text-slate-500">{bot.right}</span>}
      </div>
      <div className="flex items-center gap-3 px-3 py-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${ai.dot}`} />
        <span className="w-16 shrink-0 text-xs font-medium uppercase tracking-wide text-slate-500">AI</span>
        <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{ai.title}</span>
        {ai.right && <span className="shrink-0 text-xs tabular-nums text-slate-500">{ai.right}</span>}
      </div>
    </div>
  );
}
