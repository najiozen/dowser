"use client";

import { useTransition } from "react";
import { Pause, Play, ShieldCheck, Zap } from "lucide-react";
import { Button } from "@/components/ui";
import { toggleCampaign } from "./actions";

export function CampaignToggles({ id, active, mode }: { id: string; active: boolean; mode: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      <Button variant={active ? "secondary" : "primary"} disabled={pending} onClick={() => start(() => toggleCampaign(id, "active"))}>
        {active ? <><Pause size={14} /> Duraklat</> : <><Play size={14} /> Başlat</>}
      </Button>
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (mode === "APPROVAL" && !confirm("Otomatik modda mesajlar onayınız olmadan gönderilir. Emin misiniz?")) return;
          start(() => toggleCampaign(id, "mode"));
        }}
      >
        {mode === "AUTO" ? <><ShieldCheck size={14} /> Onaylı moda geç</> : <><Zap size={14} /> Otomatik moda geç</>}
      </Button>
    </div>
  );
}
