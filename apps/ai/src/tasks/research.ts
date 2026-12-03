import { prisma } from "@dowser/db";
import { campaignFiltersSchema, companyResearchResultSchema, matchBlacklist, resultsOf } from "@dowser/shared";
import { config } from "../config";
import { callAi } from "../runner";

/**
 * Aktif kampanyada profili okunmuş adayı bulunan şirketleri web üzerinden araştırır, satın alma sinyallerini
 * ve uygunluk puanını kaydeder. Şirketin LinkedIn sayfası bot oturumuyla açılmaz (ban riski ve görüntüleme limiti).
 */
/** fitScore bunun altındaysa ya da şirket doğrudan rakipse hedef şirkette kişi aranmaz */
export const TARGET_MIN_FIT = 40;

export async function researchCompanies(): Promise<number> {
  // Önce aktif kampanyalarda kişisi okunmuş şirketler (bekleyen aday var), sonra hedef listeden gelen şirketler (öncelik sırasıyla)
  const withProspects = await prisma.company.findMany({
    where: {
      researchedAt: null,
      prospects: { some: { campaign: { active: true }, profileFetchedAt: { not: null } } },
    },
    orderBy: { createdAt: "asc" },
    take: config.batch.research,
    select: { id: true },
  });
  const targetIds =
    withProspects.length < config.batch.research
      ? (
          await prisma.campaignTarget.findMany({
            where: { status: "PENDING", campaign: { active: true }, company: { researchedAt: null } },
            orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
            take: config.batch.research - withProspects.length,
            select: { companyId: true },
          })
        ).map((t) => t.companyId)
      : [];
  const ids = [...new Set([...withProspects.map((c) => c.id), ...targetIds])];
  if (!ids.length) return 0;
  const companies = await prisma.company.findMany({
    where: { id: { in: ids } },
    include: {
      targets: { where: { campaign: { active: true } }, select: { id: true } },
      prospects: { select: { headline: true }, take: 3 },
      // Şirket bir iş ortağı kampanyasından geldiyse uygunluğu iş ortağı gözüyle değerlendirilir
      _count: { select: { prospects: { where: { campaign: { active: true, filters: { path: ["audience"], equals: "PARTNER" } } } } } },
    },
  });
  if (!companies.length) return 0;

  const input = companies.map((c) => ({
    companyId: c.id,
    name: c.name,
    linkedinUrl: c.linkedinUrl,
    website: c.website,
    industry: c.industry,
    employeeCount: c.employeeCount,
    location: c.location,
    linkedinAbout: c.aboutText?.slice(0, 4000) ?? null,
    employeeHeadlines: c.prospects.map((p) => p.headline).filter(Boolean),
    audience: c._count.prospects > 0 || c.targets.length > 0 ? "PARTNER" : "CUSTOMER",
    managerName: c.managerName,
    // Hedef listedeki ham bilgiler (ör. iş ortaklığı seviyesi, uzmanlık alanları, çalışan aralığı, şehir)
    officialListing: c.sourceData ?? null,
  }));

  const out = await callAi({
    task: `Şirket araştırması (${companies.length})`,
    prompt: "research-company",
    input,
    schema: resultsOf(companyResearchResultSchema),
    model: config.models.research,
    tools: ["WebSearch", "WebFetch"],
  });
  if (!out) return 0;

  const now = new Date();
  for (const c of companies) {
    const r = out.results.find((x) => x.companyId === c.id);
    await prisma.company.update({
      where: { id: c.id },
      data: r
        ? {
            signals: r.signals,
            fitScore: r.fitScore,
            researchNote: r.researchNote,
            website: c.website ?? r.website,
            industry: c.industry ?? r.industry,
            employeeCount: c.employeeCount ?? r.employeeCount,
            location: c.location ?? r.location,
            competitor: r.competitor,
            competitorNote: r.competitorNote,
            researchedAt: now,
          }
        : // Sonuç dönmediyse sonsuz döngüye girmemek için araştırılmış say
          { researchedAt: now, researchNote: "AI araştırması sonuç döndürmedi." },
    });
  }

  // Rakip çıkan şirketin henüz temas kurulmamış adayları elenir
  for (const r of out.results.filter((x) => x.competitor === "DIRECT"))
    await prisma.prospect.updateMany({
      where: { companyId: r.companyId, status: { in: ["FOUND", "SCORED"] } },
      data: { status: "DISQUALIFIED", scoreReason: `Rakip şirket: ${r.competitorNote ?? "benzer kendi ürünü var"}`.slice(0, 300) },
    });

  // Hedef şirketler: rakipse ya da uygun değilse elenir, değilse kişi aramasına hazırdır
  for (const c of companies) {
    if (!c.targets.length) continue;
    const r = out.results.find((x) => x.companyId === c.id);
    const skip = !r ? "AI araştırması sonuç döndürmedi" : r.competitor === "DIRECT" ? `Rakip: ${r.competitorNote ?? "benzer kendi ürünü var"}` : r.fitScore < TARGET_MIN_FIT ? `Uygun değil (uygunluk ${r.fitScore})` : null;
    await prisma.campaignTarget.updateMany({
      where: { companyId: c.id, status: "PENDING" },
      data: skip ? { status: "SKIPPED", note: skip.slice(0, 300) } : { status: "READY", note: r?.competitor === "ADJACENT" ? `Yakın iş: ${r.competitorNote ?? ""}`.slice(0, 300) : null },
    });
  }

  // Web sitesi artık burada bulunuyor; alan adı kara listedeyse şirketin adayları elenir
  const entries = await prisma.blacklist.findMany({ select: { kind: true, value: true } });
  for (const r of out.results) {
    const c = companies.find((x) => x.id === r.companyId);
    const hit = c && matchBlacklist(entries, { companyName: c.name, website: c.website ?? r.website });
    if (hit)
      await prisma.prospect.updateMany({
        where: { companyId: c.id, status: { in: ["FOUND", "SCORED"] } },
        data: { status: "DISQUALIFIED", scoreReason: `Kara liste: ${hit.value}` },
      });
  }
  return out.results.length;
}
