"use client";

import { useTransition } from "react";
import { CheckCheck, Send } from "lucide-react";
import { Button } from "@/components/ui";
import { approveAll, approveWithoutNote } from "./actions";

export function BulkApprove({ ids, campaign, invites }: { ids: string[]; campaign?: string; invites: boolean }) {
  const [pending, start] = useTransition();
  const what = `${campaign ? `"${campaign}" kampanyasındaki ` : ""}${ids.length} ${invites ? "davetin" : "mesajın"}`;
  return (
    <div className="flex flex-wrap gap-2">
      {invites && (
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => confirm(`${what} tamamı notsuz gönderilsin mi?`) && start(() => approveWithoutNote(ids))}
        >
          <Send size={16} /> Tümünü notsuz gönder ({ids.length})
        </Button>
      )}
      <Button variant="secondary" disabled={pending} onClick={() => confirm(`${what} tamamı onaylansın mı?`) && start(() => approveAll(ids))}>
        <CheckCheck size={16} /> Tümünü onayla ({ids.length})
      </Button>
    </div>
  );
}
