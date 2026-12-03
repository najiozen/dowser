import { z } from "zod";

export const campaignFiltersSchema = z.object({
  keywords: z.string().default(""),
  titles: z.array(z.string()).default([]),
  industries: z.array(z.string()).default([]),
  locations: z.array(z.string()).default([]),
  companySizes: z.array(z.string()).default([]),
  salesNavigatorUrl: z.string().url().optional().or(z.literal("")),
  /** CUSTOMER: ürünü kullanacak şirkete satış. PARTNER: ürünü kendi müşterilerine satacak iş ortağı (ajans, çözüm ortağı vb.) */
  audience: z.enum(["CUSTOMER", "PARTNER"]).default("CUSTOMER"),
});
export type CampaignFilters = z.infer<typeof campaignFiltersSchema>;

export const sequenceStepSchema = z.object({
  step: z.number().int().min(0),
  kind: z.enum(["INVITE_NOTE", "FIRST_MESSAGE", "FOLLOW_UP"]),
  delayDays: z.number().int().min(0),
  guidance: z.string(),
});
export const sequenceSchema = z.array(sequenceStepSchema);
export type SequenceStep = z.infer<typeof sequenceStepSchema>;

/** LinkedIn davet notu karakter sınırı */
/** LinkedIn ücretsiz hesapta davet notu en fazla 200 karakter (Premium 300); ortak sınır 200 */
export const INVITE_NOTE_MAX = 200;

// --- claude -p görev çıktıları (apps/ai bunlarla doğrular) ---

export const companyResearchResultSchema = z.object({
  companyId: z.string(),
  website: z.string().nullable(),
  industry: z.string().nullable(),
  employeeCount: z.string().nullable().default(null),
  location: z.string().nullable().default(null),
  signals: z.array(z.string()),
  fitScore: z.number().int().min(0).max(100),
  researchNote: z.string(),
  /** İş ortağı kampanyalarında: şirketin bizimkine benzer kendi ürünü var mı (NONE | ADJACENT | DIRECT) */
  competitor: z.enum(["NONE", "ADJACENT", "DIRECT"]).nullable().default(null),
  competitorNote: z.string().nullable().default(null),
});

/** Puanı oluşturan kriterler ve en yüksek puanları; toplamları 100 */
export const SCORE_CRITERIA = {
  role: { label: "Rol ve karar yetkisi", max: 35 },
  company: { label: "Şirket uygunluğu", max: 30 },
  campaign: { label: "Kampanya ve ürün uyumu", max: 20 },
  reach: { label: "Profil güncelliği ve ulaşılabilirlik", max: 15 },
} as const;
export type ScoreCriterion = keyof typeof SCORE_CRITERIA;

const criterionSchema = z.object({ points: z.number().int().min(0), note: z.string() });

export const prospectScoreResultSchema = z.object({
  prospectId: z.string(),
  score: z.number().int().min(0).max(100),
  isDecisionMaker: z.boolean(),
  /** Bilgi bankasındaki ürün/hizmetlerden bu kişiye en uygun olanın adı; belirgin bir odak yoksa null */
  suggestedOffering: z.string().nullable(),
  reason: z.string(),
  breakdown: z.object({ role: criterionSchema, company: criterionSchema, campaign: criterionSchema, reach: criterionSchema }),
  risks: z.array(z.string()),
});

/** Prospect.scoreDetails alanında saklanan rapor */
export type ScoreDetails = {
  scoredAt: string;
  isDecisionMaker: boolean;
  breakdown: Record<ScoreCriterion, { points: number; max: number; note: string }>;
  risks: string[];
  /** Puanlama anında şirket araştırması var mıydı */
  companyResearched: boolean;
};

export const draftMessageResultSchema = z.object({
  prospectId: z.string(),
  kind: z.enum(["INVITE_NOTE", "FIRST_MESSAGE", "FOLLOW_UP"]),
  step: z.number().int(),
  body: z.string().min(1),
  reason: z.string(),
});

export const replyClassResultSchema = z.object({
  messageId: z.string(),
  replyClass: z.enum(["INTERESTED", "LATER", "NOT_INTERESTED", "REFERRAL", "QUESTION", "OTHER"]),
  /** Kişi açıkça "bana yazmayın / listeden çıkarın" dedi mi */
  optOut: z.boolean(),
  summary: z.string(),
  suggestedReply: z.string().nullable(),
});

/** claude -p çıktıları her zaman { results: [...] } biçimindedir */
export const resultsOf = <T extends z.ZodTypeAny>(item: T) => z.object({ results: z.array(item) });

export const aiSettingsSchema = z.object({
  /** Mesajlarda önerilecek toplantı linki (Cal.com, Google Takvim vb.) */
  meetingLink: z.string().default(""),
  /** Kullanılmıyor: mesajlar imzasız gider. Eski kayıtlarla uyum için duruyor */
  signature: z.string().default(""),
  maxCallsPerDay: z.number().int().min(0).default(150),
  maxCostUsdPerDay: z.number().min(0).default(10),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;
