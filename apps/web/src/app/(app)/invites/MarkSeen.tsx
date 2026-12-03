"use client";

import { useEffect } from "react";
import { markInvitesSeen } from "./actions";

/**
 * Görülmemiş kabul varsa sayfa açılınca görüldü işaretler. Sayfa yenilenmez: "Yeni" işaretleri bu ziyaret
 * boyunca görünür kalır; menüdeki rozet bu sayfadayken zaten gizli, başka sayfaya geçince sıfırlanmış gelir.
 */
export function MarkSeen({ unseen }: { unseen: number }) {
  useEffect(() => {
    if (unseen > 0) void markInvitesSeen();
  }, [unseen]);
  return null;
}
