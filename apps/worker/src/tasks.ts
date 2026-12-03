import type { Page } from "playwright-core";
import { prisma, type Prisma } from "@dowser/db";
import {
  afterConnected,
  afterStepSent,
  campaignFiltersSchema,
  canPerform,
  hitBelongs,
  MANUAL_SENDER,
  matchBlacklist,
  targetQueries,
  sequenceSchema,
  type BlacklistEntry,
} from "@dowser/shared";
import { acct, claim, claimedIds, release } from "./account";
import { config } from "./config";
import { forgetPaused, sleep } from "./humanize";
import { foldName, scanInbox } from "./linkedin/inbox";
import { isOurs, planThread } from "./linkedin/thread";
import { getRecentConnections } from "./linkedin/acceptance";
import { lastConnectMenu, sendInvite } from "./linkedin/connect";
import { sendMessage } from "./linkedin/message";
import { fetchProfile } from "./linkedin/profile";
import { searchPeople } from "./linkedin/search";
import { checkSession } from "./linkedin/session";
import { getLimits, getUsage } from "@dowser/db/settings";
import { logAction, pauseBot, raiseAlert, screenshot, setActivity } from "./log";
import { SESSION_LOST_REASON, shouldAutoResume } from "./scheduler";
import { ACTIVE_CONVERSATION, campaignNeedingSearch, cooldownKey, dueMessages, invitable, mine } from "./state";

const blacklist = async (): Promise<BlacklistEntry[]> => prisma.blacklist.findMany({ select: { kind: true, value: true } });
const seqOf = (c: { sequence: Prisma.JsonValue } | null | undefined) => sequenceSchema.catch([]).parse(c?.sequence ?? []);
const updateHealth = (data: Prisma.AccountHealthUpdateInput) => prisma.accountHealth.update({ where: { id: acct().id }, data });

// ---------------------------------------------------------------- Oturum

export async function runSessionCheck(page: Page) {
  const before = await prisma.accountHealth.findUniqueOrThrow({ where: { id: acct().id } });
  const { ok, name } = await checkSession(page);
  await updateHealth({ sessionOk: ok, lastCheckAt: new Date(), ...(name ? { accountName: name } : {}) });

  // Yalnız oturum kapandığı için duran hesap kendiliğinden devam eder. Koşul güncellemede de var: kontrol sürerken
  // kullanıcı "Durdur"a bastıysa neden değişmiştir ve hesap duraklatılmış kalır
  const resumed =
    shouldAutoResume(before, ok) &&
    (await prisma.accountHealth.updateMany({ where: { id: acct().id, paused: true, pauseReason: SESSION_LOST_REASON }, data: { paused: false, pauseReason: null } })).count > 0;
  if (resumed) forgetPaused(acct().id);
  if (ok && (!before.sessionOk || resumed)) {
    await prisma.alert.updateMany({ where: { resolved: false, accountId: acct().id, title: { endsWith: SESSION_LOST_REASON } }, data: { resolved: true } });
    if (resumed) {
      await raiseAlert("INFO", "Oturum tekrar açık, bot kendiliğinden devam ediyor", `${name ?? "Hesap"} olarak giriş yapılmış.`);
      await logAction("SYSTEM", "OK", { detail: "Oturum tekrar açık, bot kendiliğinden devam ediyor" });
    } else await raiseAlert("INFO", "LinkedIn oturumu algılandı", `${name ?? "Hesap"} olarak giriş yapılmış. Botu LinkedIn Bağlantısı ekranından başlatabilirsiniz.`);
  }
  if (!ok && before.sessionOk) {
    await pauseBot(SESSION_LOST_REASON);
    await raiseAlert("CRITICAL", SESSION_LOST_REASON, "LinkedIn Bağlantısı ekranından tekrar giriş yapın.");
  }
  await logAction("SESSION_CHECK", ok ? "OK" : "FAILED", {
    detail: ok ? `Oturum açık${name ? ` (${name})` : ""}` : "Giriş yapılmamış",
    ...(ok ? {} : { screenshot: await screenshot(page, "session_lost") }),
  });
}

// ---------------------------------------------------------------- Davet

export async function runInvite(page: Page) {
  const msg = await prisma.message.findFirst({
    where: { status: "APPROVED", kind: "INVITE_NOTE", prospect: invitable() },
    orderBy: { approvedAt: "asc" },
    include: { prospect: { include: { company: true, campaign: true } } },
  });
  if (!msg) return;
  const p = msg.prospect;
  await setActivity("Bağlantı daveti gönderiliyor", p.fullName);

  const hit = matchBlacklist(await blacklist(), { profileUrl: p.linkedinUrl, companyName: p.company?.name, website: p.company?.website });
  if (hit) {
    await prisma.$transaction([
      prisma.message.update({ where: { id: msg.id }, data: { status: "REJECTED", error: `Kara liste: ${hit.value}` } }),
      prisma.prospect.update({ where: { id: p.id }, data: { status: "DISQUALIFIED" } }),
    ]);
    return logAction("INVITE", "SKIPPED", { prospectId: p.id, detail: `Kara listede (${hit.value})` });
  }

  const result = await sendInvite(page, p.linkedinUrl, msg.withoutNote ? "" : msg.body, config.dryRun);
  const now = new Date();
  switch (result) {
    case "SENT":
    case "SENT_WITHOUT_NOTE":
    case "DRY_RUN":
      await prisma.$transaction([
        prisma.message.update({ where: { id: msg.id }, data: { status: "SENT", sentAt: now, dryRun: result === "DRY_RUN" } }),
        prisma.prospect.update({ where: { id: p.id }, data: { status: "INVITED", senderAccount: acct().id, sequenceStep: 0, lastContactAt: now, nextActionAt: null } }),
      ]);
      return logAction("INVITE", result === "DRY_RUN" ? "DRY_RUN" : "OK", {
        prospectId: p.id,
        detail: msg.withoutNote
          ? "Notsuz davet gönderildi"
          : result === "SENT_WITHOUT_NOTE"
            ? "Notsuz davet gönderildi (not hakkı bitmiş olabilir)"
            : "Davet gönderildi",
      });
    case "ALREADY_PENDING":
      await prisma.$transaction([
        prisma.message.update({ where: { id: msg.id }, data: { status: "FAILED", error: "Zaten bekleyen bir davet var" } }),
        prisma.prospect.update({ where: { id: p.id }, data: { status: "INVITED", senderAccount: acct().id } }),
      ]);
      return logAction("INVITE", "SKIPPED", { prospectId: p.id, detail: "Zaten bekleyen davet var" });
    case "ALREADY_CONNECTED": {
      const next = afterConnected(seqOf(p.campaign), now);
      await prisma.$transaction([
        prisma.message.update({ where: { id: msg.id }, data: { status: "REJECTED", error: "Zaten bağlantı" } }),
        prisma.prospect.update({ where: { id: p.id }, data: { status: "CONNECTED", senderAccount: acct().id, sequenceStep: next.nextStep ?? 1, nextActionAt: next.nextActionAt } }),
      ]);
      return logAction("INVITE", "SKIPPED", { prospectId: p.id, detail: "Zaten bağlantı; doğrudan mesaj adımına geçildi" });
    }
    case "WEEKLY_LIMIT": {
      const until = new Date(now.getTime() + 3 * 86_400_000);
      await prisma.setting.upsert({
        where: { key: cooldownKey() },
        create: { key: cooldownKey(), value: until.toISOString() },
        update: { value: until.toISOString() },
      });
      await raiseAlert("WARNING", "LinkedIn haftalık davet sınırı", "Davetler 3 gün durduruldu. Ayarlardan haftalık limiti düşürmeyi düşünün.");
      return logAction("INVITE", "BLOCKED", { prospectId: p.id, error: "Haftalık davet sınırı", screenshot: await screenshot(page, "weekly-limit") });
    }
    case "NOTE_REJECTED": {
      // Davet gitmedi; taslak yeniden yazılmak üzere geri döner (AI kısa notu kendiliğinden yazar)
      const shot = await screenshot(page, "note-rejected");
      await prisma.$transaction([
        prisma.message.update({ where: { id: msg.id }, data: { status: "REJECTED", error: "REWRITE_REQUESTED: LinkedIn notu kabul etmedi (çok uzun)" } }),
        prisma.prospect.update({ where: { id: p.id }, data: { status: "SCORED" } }),
      ]);
      await raiseAlert("WARNING", "Davet notu gönderilemedi", `${p.fullName}: LinkedIn "Gönder"i açmadı, not ${msg.body.length} karakter. Not yeniden yazılacak.`);
      return logAction("INVITE", "FAILED", { prospectId: p.id, error: `Not kabul edilmedi (${msg.body.length} karakter)`, screenshot: shot });
    }
    default: {
      const reason =
        result === "EMAIL_REQUIRED"
          ? "Davet için e-posta adresi isteniyor"
          : `Bağlantı kur butonu bulunamadı${lastConnectMenu ? ` (Daha fazla menüsü: ${lastConnectMenu.join(" ; ") || "boş"})` : ""}`;
      await prisma.$transaction([
        prisma.message.update({ where: { id: msg.id }, data: { status: "FAILED", error: reason } }),
        prisma.prospect.update({ where: { id: p.id }, data: { status: "DISQUALIFIED" } }),
      ]);
      return logAction("INVITE", "FAILED", { prospectId: p.id, error: reason, screenshot: await screenshot(page, "invite-failed") });
    }
  }
}

// ---------------------------------------------------------------- Mesaj

export async function runMessage(page: Page) {
  const [msg] = await dueMessages();
  if (!msg) return;
  const p = msg.prospect;
  await setActivity("Mesaj gönderiliyor", p.fullName);

  const hit = matchBlacklist(await blacklist(), { profileUrl: p.linkedinUrl, companyName: p.company?.name, website: p.company?.website });
  if (hit) {
    await prisma.$transaction([
      prisma.message.update({ where: { id: msg.id }, data: { status: "REJECTED", error: `Kara liste: ${hit.value}` } }),
      prisma.prospect.update({ where: { id: p.id }, data: { status: "OPTED_OUT" } }),
    ]);
    return logAction("MESSAGE", "SKIPPED", { prospectId: p.id, detail: `Kara listede (${hit.value})` });
  }

  const result = await sendMessage(page, p.linkedinUrl, msg.body, config.dryRun);
  const now = new Date();
  if ((result === "SENT" || result === "DRY_RUN") && msg.kind === "REPLY") {
    await prisma.$transaction([
      prisma.message.update({ where: { id: msg.id }, data: { status: "SENT", sentAt: now, dryRun: result === "DRY_RUN" } }),
      prisma.prospect.update({ where: { id: p.id }, data: { lastContactAt: now } }),
    ]);
    return logAction("MESSAGE", result === "DRY_RUN" ? "DRY_RUN" : "OK", { prospectId: p.id, detail: "Cevap gönderildi" });
  }
  if (result === "SENT" || result === "DRY_RUN") {
    const next = afterStepSent(seqOf(p.campaign), msg.step, now);
    await prisma.$transaction([
      prisma.message.update({ where: { id: msg.id }, data: { status: "SENT", sentAt: now, dryRun: result === "DRY_RUN" } }),
      prisma.prospect.update({
        where: { id: p.id },
        data: { status: "MESSAGED", lastContactAt: now, sequenceStep: next.nextStep ?? msg.step + 1, nextActionAt: next.nextActionAt },
      }),
    ]);
    return logAction("MESSAGE", result === "DRY_RUN" ? "DRY_RUN" : "OK", {
      prospectId: p.id,
      detail: `${msg.step}. adım gönderildi${next.nextStep === null ? " (dizinin son adımı)" : ""}`,
    });
  }
  const reason = result === "NOT_CONNECTED" ? "Kişi artık bağlantı değil" : "Mesaj kutusu açılamadı";
  await prisma.message.update({ where: { id: msg.id }, data: { status: "FAILED", error: reason } });
  if (result === "NOT_CONNECTED") await prisma.prospect.update({ where: { id: p.id }, data: { status: "LOST" } });
  return logAction("MESSAGE", "FAILED", { prospectId: p.id, error: reason, screenshot: await screenshot(page, "message-failed") });
}

// ---------------------------------------------------------------- Gelen kutusu

export async function runInboxScan(page: Page) {
  const [prospects, me] = await Promise.all([
    prisma.prospect.findMany({
      where: { ...mine(), status: { in: [...ACTIVE_CONVERSATION] } },
      select: { id: true, fullName: true, linkedinUrl: true, status: true, sequenceStep: true },
    }),
    prisma.accountHealth.findUnique({ where: { id: acct().id }, select: { accountName: true } }),
  ]);
  await setActivity("Gelen kutusu taranıyor", `${prospects.length} açık konuşma`);
  const byName = new Map<string, typeof prospects>();
  for (const p of prospects) byName.set(foldName(p.fullName), [...(byName.get(foldName(p.fullName)) ?? []), p]);

  const threads = await scanInbox(page, new Set(byName.keys()));
  let newReplies = 0;
  let newManual = 0;
  for (const t of threads) {
    const candidates = byName.get(foldName(t.participantName)) ?? [];
    const p = candidates.length === 1 ? candidates[0] : candidates.find((c) => c.linkedinUrl === t.profileUrl);
    if (!p) continue;

    // Görüldü bilgisi: görülmemiş kayıtlı gönderilmiş mesajlar işaretlenir (algılandığı an kaydedilir)
    if (t.lastOutboundSeen)
      await prisma.message.updateMany({ where: { prospectId: p.id, direction: "OUTBOUND", status: "SENT", seenAt: null, kind: { in: ["FIRST_MESSAGE", "FOLLOW_UP", "REPLY"] } }, data: { seenAt: new Date() } });

    const known = await prisma.message.findMany({
      where: { prospectId: p.id, OR: [{ direction: "INBOUND" }, { direction: "OUTBOUND", status: { in: ["SENT", "FAILED", "DRAFT", "APPROVED"] } }] },
      select: { id: true, direction: true, body: true, status: true },
    });
    const plan = planThread(
      t.messages.map((m) => ({ ours: isOurs(m.sender, t.participantName, me?.accountName), body: m.body })),
      known.filter((m) => m.direction === "INBOUND").map((m) => m.body),
      known.filter((m) => m.direction === "OUTBOUND"),
    );
    const fresh = plan.freshInbound;
    if (!fresh.length && !plan.manual.length) continue;

    // Sohbetteki sıra kayıtta da korunsun: aynı taramada bulunan mesajlar, sohbetteki konumları kadar milisaniye arayla yazılır
    const now = Date.now();
    const at = (index: number) => new Date(now + index);
    await prisma.$transaction([
      prisma.message.createMany({
        data: fresh.map((m) => ({ prospectId: p.id, direction: "INBOUND" as const, kind: "REPLY" as const, body: m.body, status: "RECEIVED" as const, createdAt: at(m.index) })),
      }),
      // Kullanıcının LinkedIn'den elle yazdığı mesajlar gönderilmiş cevap olarak kaydedilir (AI aynı şeyi tekrar yazmasın)
      prisma.message.createMany({
        data: plan.manual.map((m) => ({
          prospectId: p.id,
          direction: "OUTBOUND" as const,
          kind: "REPLY" as const,
          step: p.sequenceStep,
          body: m.body,
          status: "SENT" as const,
          approvedBy: MANUAL_SENDER,
          sentAt: at(m.index),
          createdAt: at(m.index),
        })),
      }),
      // Metni sohbette görünen bekleyen taslak zaten gitmiş demektir; bot bir daha göndermesin
      prisma.message.updateMany({
        where: { id: { in: plan.pendingSent }, status: { in: ["DRAFT", "APPROVED"] } },
        data: { status: "REJECTED", error: "Elle gönderildi (LinkedIn)" },
      }),
      // Son gelen mesajdan sonra elle cevap yazıldıysa bekleyen cevap taslakları gereksiz
      ...(plan.answeredManually
        ? [
            prisma.message.updateMany({
              where: { prospectId: p.id, direction: "OUTBOUND", kind: "REPLY", status: { in: ["DRAFT", "APPROVED"] } },
              data: { status: "REJECTED", error: "Elle cevap verildi" },
            }),
          ]
        : []),
      ...(fresh.length
        ? [
            // Kişi cevap verdiyse otomatik dizi durur; bekleyen takipler iptal edilir
            prisma.message.updateMany({
              where: { prospectId: p.id, direction: "OUTBOUND", status: { in: ["DRAFT", "APPROVED"] }, kind: { in: ["FIRST_MESSAGE", "FOLLOW_UP"] } },
              data: { status: "REJECTED", error: "Kişi cevap verdi, dizi durdu" },
            }),
            prisma.prospect.update({
              where: { id: p.id },
              data: { lastContactAt: new Date(), nextActionAt: null, ...(p.status === "CONNECTED" || p.status === "MESSAGED" ? { status: "REPLIED" } : {}) },
            }),
          ]
        : []),
    ]);
    newReplies += fresh.length;
    newManual += plan.manual.length;
    const parts = [
      fresh.length && `${fresh.length} yeni cevap`,
      plan.manual.length && `${plan.manual.length} elle yazılmış mesaj kaydedildi${plan.answeredManually ? ", bekleyen cevap taslakları iptal" : ""}`,
    ].filter(Boolean);
    await logAction("INBOX_SCAN", "OK", { prospectId: p.id, detail: parts.join("; ") });
  }
  await updateHealth({ lastInboxScanAt: new Date() });
  if (!newReplies && !newManual) await logAction("INBOX_SCAN", "OK", { detail: `${threads.length} konuşma kontrol edildi, yeni cevap yok` });
}

// ---------------------------------------------------------------- Kabul kontrolü

export async function runAcceptanceCheck(page: Page) {
  const connections = await getRecentConnections(page);
  const invited = await prisma.prospect.findMany({ where: { ...mine(), status: "INVITED" }, include: { campaign: true } });
  const now = new Date();
  let accepted = 0;
  for (const p of invited) {
    if (!connections.has(p.linkedinUrl)) continue;
    const next = afterConnected(seqOf(p.campaign), now);
    await prisma.prospect.update({
      where: { id: p.id },
      data: { status: "CONNECTED", sequenceStep: next.nextStep ?? 1, nextActionAt: next.nextActionAt },
    });
    await logAction("ACCEPTANCE_CHECK", "OK", { prospectId: p.id, detail: "Davet kabul edildi" });
    accepted++;
  }
  await updateHealth({ lastAcceptanceCheckAt: now });
  if (!accepted) await logAction("ACCEPTANCE_CHECK", "OK", { detail: `${invited.length} bekleyen davet, yeni kabul yok` });
}

// ---------------------------------------------------------------- Zenginleştirme

export async function runEnrichProfile(page: Page) {
  // Başka bir analiz hesabının o an okuduğu profiller atlanır
  const p = await prisma.prospect.findFirst({
    where: { status: "FOUND", profileFetchedAt: null, campaign: { active: true }, id: { notIn: claimedIds("profile") } },
    orderBy: { createdAt: "asc" },
  });
  if (!p || !claim(`profile:${p.id}`)) return;
  try {
    await enrichOne(page, p);
  } finally {
    release(`profile:${p.id}`);
  }
}

async function enrichOne(page: Page, p: Prisma.ProspectGetPayload<object>) {
  await setActivity("Profil okunuyor", p.fullName);
  const data = await fetchProfile(page, p.linkedinUrl);

  let companyId: string | null = null;
  // Hedef listeden gelen hedef şirkete bağlı kişi o şirkette kalır (yönetici adı ve liste bilgisi orada)
  const listed = p.companyId ? await prisma.company.findFirst({ where: { id: p.companyId, source: { not: null } } }) : null;
  if (listed) {
    companyId = listed.id;
    if (data.companyUrl && !listed.linkedinUrl && !(await prisma.company.findUnique({ where: { linkedinUrl: data.companyUrl } })))
      await prisma.company.update({ where: { id: listed.id }, data: { linkedinUrl: data.companyUrl } });
  } else if (data.companyUrl) {
    companyId = (
      await prisma.company.upsert({
        where: { linkedinUrl: data.companyUrl },
        update: {},
        create: { linkedinUrl: data.companyUrl, name: data.companyName ?? "Bilinmiyor" },
      })
    ).id;
  } else if (data.companyName) {
    const existing = await prisma.company.findFirst({ where: { name: { equals: data.companyName, mode: "insensitive" } } });
    companyId = (existing ?? (await prisma.company.create({ data: { name: data.companyName } }))).id;
  }

  const hit = matchBlacklist(await blacklist(), { profileUrl: p.linkedinUrl, companyName: data.companyName });
  await prisma.prospect.update({
    where: { id: p.id },
    data: {
      fullName: data.fullName ?? p.fullName,
      headline: data.headline ?? p.headline,
      location: data.location ?? p.location,
      about: data.about,
      profileText: data.text,
      connectionDegree: data.degree,
      profileFetchedAt: new Date(),
      companyId,
      ...(hit ? { status: "DISQUALIFIED", scoreReason: `Kara liste: ${hit.value}` } : {}),
    },
  });
  await logAction("VIEW_PROFILE", "OK", {
    prospectId: p.id,
    detail: `${data.headline ?? ""}${data.companyName ? ` · ${data.companyName}` : ""}${hit ? " · kara listede, elendi" : ""}`,
  });
}

// ---------------------------------------------------------------- Hedef şirkette kişi arama

/**
 * Hedef listeden gelen ve AI araştırmasından geçmiş bir şirkette karar vericileri arar: önce listedeki yönetici
 * adıyla, 11+ kişilik şirketlerde ayrıca satış/iş geliştirme unvanlarıyla. Yalnız şirkete ait sonuçlar aday olur.
 */
export async function runTargetSearch(page: Page) {
  const t = await prisma.campaignTarget.findFirst({
    where: { status: "READY", campaign: { active: true }, id: { notIn: claimedIds("target") } },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    include: { company: true, campaign: true },
  });
  if (!t || !claim(`target:${t.id}`)) return;
  try {
    await searchTarget(page, t);
  } finally {
    release(`target:${t.id}`);
  }
}

async function searchTarget(page: Page, t: Prisma.CampaignTargetGetPayload<{ include: { company: true; campaign: true } }>) {
  const c = t.company;
  const listing = (c.sourceData ?? {}) as { userCount?: string };
  const queries = targetQueries({ name: c.name, managerName: c.managerName, larger: /^11/.test(listing.userCount ?? "") });
  if (!queries.length) {
    await prisma.campaignTarget.update({ where: { id: t.id }, data: { status: "SKIPPED", note: "Şirket adından aranacak marka kelimesi çıkarılamadı" } });
    return;
  }
  await setActivity("Hedef şirkette kişi aranıyor", `${c.name} · ${t.campaign.name}`);

  const bl = await blacklist();
  const found = new Map<string, { linkedinUrl: string; fullName: string; headline: string | null; location: string | null }>();
  let ran = 0;
  for (const q of queries) {
    // Her sorgu bir arama sayılır; ikinci sorgudan önce limit yeniden kontrol edilir
    if (ran > 0) {
      const usage = await getUsage(acct().id);
      const health = await prisma.accountHealth.findUnique({ where: { id: acct().id } });
      if (!canPerform("SEARCH", { today: usage.searchesToday }, await getLimits(), health?.warmupStartedAt ?? null, new Date()).ok) break;
    }
    const filters = campaignFiltersSchema.parse({ keywords: q.keywords });
    const { hits } = await searchPeople(page, filters, 1);
    ran++;
    const own = hits.filter((h) => hitBelongs(h, c, q.kind) && !matchBlacklist(bl, { profileUrl: h.linkedinUrl }));
    // Aynı kişinin iki hesabı çıkabiliyor; yöneticiden en fazla 2, rollerden en fazla 4 sonuç alınır
    for (const h of own.slice(0, q.kind === "MANAGER" ? 2 : 4)) found.set(h.linkedinUrl, h);
    await logAction("SEARCH", "OK", { detail: `${c.name} · ${q.kind === "MANAGER" ? "yönetici" : "roller"}: ${hits.length} sonuç, ${own.length} şirkete ait` });
    if (queries.length > ran) await sleep(4000 + Math.random() * 6000);
  }

  const { count } = await prisma.prospect.createMany({
    data: [...found.values()].map((h) => ({ ...h, campaignId: t.campaignId, companyId: c.id })),
    skipDuplicates: true,
  });
  await prisma.campaignTarget.update({
    where: { id: t.id },
    data: { status: "SEARCHED", searchedAt: new Date(), note: found.size ? `${found.size} kişi bulundu, ${count} yeni aday` : "LinkedIn'de şirkete ait kişi bulunamadı" },
  });
}

// ---------------------------------------------------------------- Arama

export async function runSearch(page: Page) {
  // Aynı kampanyanın aynı sayfasını iki hesap birden aramasın
  const c = await campaignNeedingSearch(claimedIds("campaign"));
  if (!c || !claim(`campaign:${c.id}`)) return;
  try {
    await searchCampaign(page, c);
  } finally {
    release(`campaign:${c.id}`);
  }
}

async function searchCampaign(page: Page, c: Prisma.CampaignGetPayload<object>) {
  const filters = campaignFiltersSchema.parse(c.filters);
  if (!filters.keywords.trim() && !filters.titles.length) {
    await prisma.campaign.update({ where: { id: c.id }, data: { searchExhausted: true } });
    await raiseAlert("WARNING", `"${c.name}" kampanyasında arama kriteri yok`, "Anahtar kelime veya unvan ekleyin.");
    return logAction("SEARCH", "SKIPPED", { detail: `${c.name}: anahtar kelime/unvan boş` });
  }
  await setActivity("Yeni aday aranıyor", `${c.name} · ${c.searchPage}. sayfa`);
  const { hits, exhausted } = await searchPeople(page, filters, c.searchPage);

  const bl = await blacklist();
  const allowed = hits.filter((h) => !matchBlacklist(bl, { profileUrl: h.linkedinUrl }));
  const { count } = await prisma.prospect.createMany({
    data: allowed.map((h) => ({ linkedinUrl: h.linkedinUrl, fullName: h.fullName, headline: h.headline, location: h.location, campaignId: c.id })),
    skipDuplicates: true,
  });
  const done = exhausted || c.searchPage >= config.maxSearchPages;
  await prisma.campaign.update({
    where: { id: c.id },
    data: { searchPage: c.searchPage + 1, lastSearchAt: new Date(), searchExhausted: done },
  });
  if (done) await raiseAlert("INFO", `"${c.name}" araması tamamlandı`, "Yeni aday için kampanya filtrelerini genişletin veya yeni kampanya açın.");
  await logAction("SEARCH", "OK", { detail: `${c.name} · sayfa ${c.searchPage}: ${hits.length} sonuç, ${count} yeni aday` });
}
