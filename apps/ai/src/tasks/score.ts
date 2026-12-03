import { Prisma, prisma } from "@dowser/db";
import { campaignFiltersSchema, prospectScoreResultSchema, resultsOf, SCORE_CRITERIA, type ScoreCriterion, type ScoreDetails } from "@dowser/shared";
import { config } from "../config";
import { callAi } from "../runner";

/** Şirket araştırması 6 saatte bitmezse kişi yine de sadece profiline göre puanlanır */
const COMPANY_WAIT_MS = 6 * 3_600_000;

const include = { company: true, campaign: true } as const;
type ProspectRow = Prisma.ProspectGetPayload<{ include: typeof include }>;

export async function scoreProspects(): Promise<number> {
  const prospects = await prisma.prospect.findMany({
    where: {
      status: "FOUND",
      profileFetchedAt: { not: null },
      campaign: { active: true },
      OR: [
        { companyId: null },
        { company: { researchedAt: { not: null } } },
        { company: { createdAt: { lt: new Date(Date.now() - COMPANY_WAIT_MS) } } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: config.batch.score,
    include,
  });
  return scoreBatch(prospects, false);
}

/**
 * Puan raporu eklenmeden önce puanlanmış kişileri bir kez yeniden puanlar (npm run task -- rescore).
 * Süreci ilerlemiş kişilerin durumu değişmez; yalnız SCORED/DISQUALIFIED olanlar eşiğe göre yeniden ayrılır.
 */
export async function rescoreProspects(): Promise<number> {
  let total = 0;
  // Model bir kişiyi atlarsa aynı kişi tekrar tekrar seçilmesin
  const tried: string[] = [];
  for (;;) {
    const prospects = await prisma.prospect.findMany({
      where: {
        id: { notIn: tried },
        score: { not: null },
        scoreDetails: { equals: Prisma.DbNull },
        campaignId: { not: null },
        NOT: { scoreReason: { startsWith: "Kara liste" } },
      },
      orderBy: { createdAt: "asc" },
      take: config.batch.score,
      include,
    });
    if (!prospects.length) return total;
    tried.push(...prospects.map((p) => p.id));
    const n = await scoreBatch(prospects, true);
    if (!n) return total;
    total += n;
  }
}

async function scoreBatch(prospects: ProspectRow[], rescore: boolean): Promise<number> {
  if (!prospects.length) return 0;

  const input = prospects.map((p) => {
    const f = campaignFiltersSchema.catch(campaignFiltersSchema.parse({})).parse(p.campaign!.filters);
    return {
      prospectId: p.id,
      fullName: p.fullName,
      headline: p.headline,
      location: p.location,
      profileText: p.profileText?.slice(0, 3500) ?? null,
      company: p.company && {
        name: p.company.name,
        industry: p.company.industry,
        employeeCount: p.company.employeeCount,
        signals: p.company.signals,
        fitScore: p.company.fitScore,
        researchNote: p.company.researchNote,
        managerName: p.company.managerName,
        competitor: p.company.competitor,
        competitorNote: p.company.competitorNote,
        officialListing: p.company.sourceData,
      },
      campaign: { name: p.campaign!.name, offering: p.campaign!.offering || null, audience: f.audience, targetTitles: f.titles, targetIndustries: f.industries },
    };
  });

  const out = await callAi({
    task: `Aday puanlama (${prospects.length})`,
    prompt: "score-prospect",
    input,
    schema: resultsOf(prospectScoreResultSchema),
    model: config.models.score,
  });
  if (!out) return 0;

  for (const r of out.results) {
    const p = prospects.find((x) => x.id === r.prospectId);
    if (!p) continue;
    // Puan, kriter puanlarının toplamıdır; model üst sınırı aşarsa kırpılır
    const breakdown = Object.fromEntries(
      (Object.keys(SCORE_CRITERIA) as ScoreCriterion[]).map((k) => {
        const max = SCORE_CRITERIA[k].max;
        return [k, { points: Math.min(max, r.breakdown[k].points), max, note: r.breakdown[k].note }];
      }),
    ) as ScoreDetails["breakdown"];
    const score = Object.values(breakdown).reduce((a, c) => a + c.points, 0);
    const details: ScoreDetails = {
      scoredAt: new Date().toISOString(),
      isDecisionMaker: r.isDecisionMaker,
      breakdown,
      risks: r.risks,
      companyResearched: !!p.company?.researchedAt,
    };
    const passes = score >= p.campaign!.minScore;
    const canMove = !rescore || p.status === "SCORED" || p.status === "DISQUALIFIED";
    await prisma.prospect.update({
      where: { id: p.id },
      data: {
        score,
        scoreReason: r.reason,
        scoreDetails: details,
        suggestedOffering: r.suggestedOffering?.trim() || null,
        ...(canMove ? { status: passes ? "SCORED" : "DISQUALIFIED" } : {}),
      },
    });
  }
  return out.results.length;
}
