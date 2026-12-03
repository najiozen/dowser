export const PROSPECT_STATUS_LABELS: Record<string, string> = {
  FOUND: "Bulundu",
  SCORED: "Puanlandı",
  DISQUALIFIED: "Elendi",
  INVITE_PENDING: "Davet bekliyor",
  INVITED: "Davet gönderildi",
  CONNECTED: "Bağlantı kuruldu",
  MESSAGED: "Mesaj gönderildi",
  REPLIED: "Cevap verdi",
  MEETING: "Toplantı",
  WON: "Kazanıldı",
  LOST: "Kaybedildi",
  OPTED_OUT: "İletişim istemiyor",
};

export const LANGUAGE_LABELS: Record<string, string> = { TR: "Türkçe", EN: "İngilizce", DE: "Almanca" };

export const MESSAGE_KIND_LABELS: Record<string, string> = {
  INVITE_NOTE: "Davet notu",
  FIRST_MESSAGE: "İlk mesaj",
  FOLLOW_UP: "Takip",
  REPLY: "Cevap",
};

/** Kullanıcının LinkedIn'den elle yazdığı, gelen kutusu taramasında bulunup kaydedilen mesajların approvedBy işareti */
export const MANUAL_SENDER = "Elle (LinkedIn)";
export const isManualMessage = (m: { approvedBy: string | null }) => m.approvedBy === MANUAL_SENDER;

export const REPLY_CLASS_LABELS: Record<string, string> = {
  INTERESTED: "İlgili",
  LATER: "Daha sonra",
  NOT_INTERESTED: "İlgisiz",
  REFERRAL: "Yönlendirdi",
  QUESTION: "Soru sordu",
  OTHER: "Diğer",
};

export const ACTION_TYPE_LABELS: Record<string, string> = {
  SEARCH: "Arama",
  VIEW_PROFILE: "Profil görüntüleme",
  VIEW_COMPANY: "Şirket görüntüleme",
  INVITE: "Davet",
  MESSAGE: "Mesaj",
  INBOX_SCAN: "Gelen kutusu",
  ACCEPTANCE_CHECK: "Kabul kontrolü",
  SESSION_CHECK: "Oturum kontrolü",
  AI_TASK: "AI görevi",
  SYSTEM: "Sistem",
};

/** Dashboard hunisinde her aşamaya "en az bu noktaya gelmiş" kişiler sayılır. */
export const FUNNEL_STAGES = [
  { key: "found", label: "Bulundu", statuses: ["FOUND", "SCORED", "INVITE_PENDING", "INVITED", "CONNECTED", "MESSAGED", "REPLIED", "MEETING", "WON", "LOST"] },
  { key: "invited", label: "Davet", statuses: ["INVITED", "CONNECTED", "MESSAGED", "REPLIED", "MEETING", "WON", "LOST"] },
  { key: "connected", label: "Kabul", statuses: ["CONNECTED", "MESSAGED", "REPLIED", "MEETING", "WON", "LOST"] },
  { key: "replied", label: "Cevap", statuses: ["REPLIED", "MEETING", "WON", "LOST"] },
  { key: "meeting", label: "Toplantı", statuses: ["MEETING", "WON"] },
] as const;
