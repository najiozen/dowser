"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma, type CampaignMode, type Language } from "@dowser/db";
import { campaignFiltersSchema, sequenceSchema } from "@dowser/shared";
import { requireSession } from "@/lib/session";

const list = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export async function saveCampaign(form: FormData) {
  await requireSession();
  const id = String(form.get("id") ?? "");
  const filters = campaignFiltersSchema.parse({
    keywords: String(form.get("keywords") ?? ""),
    titles: list(form.get("titles")),
    industries: list(form.get("industries")),
    locations: list(form.get("locations")),
    companySizes: form.getAll("companySizes").map(String),
    salesNavigatorUrl: String(form.get("salesNavigatorUrl") ?? ""),
    audience: String(form.get("audience") ?? "CUSTOMER"),
  });
  const kinds = form.getAll("seq_kind").map(String);
  const sequence = sequenceSchema.parse(
    kinds.map((kind, i) => ({
      step: i,
      kind,
      delayDays: Number(form.getAll("seq_delay")[i] ?? 0),
      guidance: String(form.getAll("seq_guidance")[i] ?? ""),
    })),
  );
  const data = {
    name: String(form.get("name") ?? "").trim() || "Adsız kampanya",
    offering: String(form.get("offering") ?? "").trim().slice(0, 200) || null,
    language: String(form.get("language")) as Language,
    mode: String(form.get("mode")) as CampaignMode,
    minScore: Math.max(0, Math.min(100, Number(form.get("minScore") ?? 60))),
    filters,
    sequence,
  };
  if (id) await prisma.campaign.update({ where: { id }, data });
  else await prisma.campaign.create({ data });
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

export async function toggleCampaign(id: string, field: "active" | "mode") {
  await requireSession();
  const c = await prisma.campaign.findUniqueOrThrow({ where: { id } });
  await prisma.campaign.update({
    where: { id },
    data: field === "active" ? { active: !c.active } : { mode: c.mode === "AUTO" ? "APPROVAL" : "AUTO" },
  });
  revalidatePath("/campaigns");
}
