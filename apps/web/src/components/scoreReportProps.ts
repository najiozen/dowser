import type { ScoreDetails } from "@dowser/shared";
import type { ScoreReportProps } from "./ScoreReport";

type ProspectWithRelations = {
  fullName: string;
  score: number | null;
  scoreReason: string | null;
  scoreDetails: unknown;
  suggestedOffering: string | null;
  campaign: { name: string; minScore: number } | null;
  company: { name: string; industry: string | null; employeeCount: string | null; fitScore: number | null; signals: unknown; researchNote: string | null } | null;
};

/** Sunucu sayfalarında Prisma kaydından rapor verisini çıkarır */
export function scoreReportProps(p: ProspectWithRelations & { score: number }): ScoreReportProps {
  return {
    fullName: p.fullName,
    score: p.score,
    minScore: p.campaign?.minScore ?? null,
    reason: p.scoreReason,
    focus: p.suggestedOffering,
    details: (p.scoreDetails as ScoreDetails | null) ?? null,
    campaignName: p.campaign?.name ?? null,
    // Yalnız raporda gösterilen alanlar istemciye gider (detay sayfası şirketin tamamını yükler)
    company: p.company && {
      name: p.company.name,
      industry: p.company.industry,
      employeeCount: p.company.employeeCount,
      fitScore: p.company.fitScore,
      signals: (p.company.signals as string[] | null) ?? [],
      researchNote: p.company.researchNote,
    },
  };
}
