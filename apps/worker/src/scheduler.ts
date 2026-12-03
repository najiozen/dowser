export type Task =
  | "SESSION_CHECK"
  | "INVITE"
  | "MESSAGE"
  | "INBOX_SCAN"
  | "ACCEPTANCE_CHECK"
  | "ENRICH_PROFILE"
  | "TARGET_SEARCH"
  | "SEARCH"
  | "IDLE";

export type SchedulerState = {
  now: Date;
  paused: boolean;
  sessionOk: boolean;
  withinHours: boolean;
  lastSessionCheckAt: Date | null;
  lastInboxScanAt: Date | null;
  lastAcceptanceCheckAt: Date | null;
  approvedInvites: number;
  dueMessages: number;
  invitedCount: number;
  activeConversations: number;
  unfetchedProspects: number;
  /** Hedef listeden gelen, AI araştırmasından geçmiş ve kişisi henüz aranmamış hedef şirketler */
  readyTargets: number;
  campaignNeedsSearch: boolean;
  allow: { invite: boolean; message: boolean; view: boolean; search: boolean };
  every: { sessionMin: number; inboxMin: number; acceptanceMin: number };
};

/** Oturum kapanınca botun kendi koyduğu duraklatma nedeni */
export const SESSION_LOST_REASON = "LinkedIn oturumu kapalı";

/**
 * Oturum yeniden açıldığında hesap kendiliğinden devam etsin mi? Yalnız oturum kapandığı için duran hesap devam eder;
 * kullanıcının durdurduğu ya da başka nedenle (hata, engel) duran hesap kullanıcı başlatana kadar bekler.
 */
export const shouldAutoResume = (h: { paused: boolean; pauseReason: string | null }, sessionOk: boolean) =>
  sessionOk && h.paused && h.pauseReason === SESSION_LOST_REASON;

const minutesSince = (d: Date | null, now: Date) => (d ? (now.getTime() - d.getTime()) / 60_000 : Infinity);

/**
 * Sıradaki işi seçer. Öncelik: oturum → onaylı davet/mesaj gönderimi → cevapları okuma →
 * kabul kontrolü → profil zenginleştirme → yeni aday arama.
 * Şirketler LinkedIn oturumuyla açılmaz; AI servisi web'den araştırır (görüntüleme limiti profillere kalır).
 */
export function chooseTask(s: SchedulerState): { task: Task; reason: string } {
  const sinceSession = minutesSince(s.lastSessionCheckAt, s.now);

  if (s.paused) {
    // Duraklatılmışken tek izin verilen iş: kullanıcı noVNC'den giriş yaptı mı diye hafif kontrol
    if (!s.sessionOk && sinceSession >= 3) return { task: "SESSION_CHECK", reason: "Giriş bekleniyor" };
    return { task: "IDLE", reason: "Bot duraklatıldı" };
  }
  if (!s.withinHours) return { task: "IDLE", reason: "Çalışma saati dışında" };
  if (!s.sessionOk || sinceSession >= s.every.sessionMin) return { task: "SESSION_CHECK", reason: "Periyodik oturum kontrolü" };

  if (s.approvedInvites > 0 && s.allow.invite) return { task: "INVITE", reason: `${s.approvedInvites} onaylı davet` };
  if (s.dueMessages > 0 && s.allow.message) return { task: "MESSAGE", reason: `${s.dueMessages} zamanı gelen mesaj` };
  if (s.activeConversations > 0 && minutesSince(s.lastInboxScanAt, s.now) >= s.every.inboxMin)
    return { task: "INBOX_SCAN", reason: "Cevap kontrolü" };
  if (s.invitedCount > 0 && minutesSince(s.lastAcceptanceCheckAt, s.now) >= s.every.acceptanceMin)
    return { task: "ACCEPTANCE_CHECK", reason: "Kabul edilen davetler" };
  if (s.unfetchedProspects > 0 && s.allow.view) return { task: "ENRICH_PROFILE", reason: `${s.unfetchedProspects} profil okunacak` };
  // Hedef şirketlerde kişi bulmak, genel anahtar kelime aramasından daha isabetli olduğu için önce gelir
  if (s.readyTargets > 0 && s.allow.search) return { task: "TARGET_SEARCH", reason: `${s.readyTargets} hedef şirkette kişi aranacak` };
  if (s.campaignNeedsSearch && s.allow.search) return { task: "SEARCH", reason: "Yeni aday araması" };
  return { task: "IDLE", reason: idleReason(s) };
}

/** Bekleyen iş varken boşta kalınıyorsa hangi günlük limitin dolduğunu söyler */
function idleReason(s: SchedulerState): string {
  const full = [
    s.approvedInvites > 0 && !s.allow.invite && `davet (${s.approvedInvites} onaylı bekliyor)`,
    s.dueMessages > 0 && !s.allow.message && `mesaj (${s.dueMessages} bekliyor)`,
    s.unfetchedProspects > 0 && !s.allow.view && `profil görüntüleme (${s.unfetchedProspects} profil bekliyor)`,
    (s.campaignNeedsSearch || s.readyTargets > 0) && !s.allow.search && "arama",
  ].filter(Boolean);
  return full.length ? `Günlük limit doldu: ${full.join(", ")}` : "Yapılacak iş yok";
}
