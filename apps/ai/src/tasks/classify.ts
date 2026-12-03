import { prisma } from "@dowser/db";
import { getAiSettings } from "@dowser/db/settings";
import { REPLY_CLASS_LABELS, replyClassResultSchema, resultsOf } from "@dowser/shared";
import { config } from "../config";
import { raiseAlert } from "../log";
import { notify } from "../notify";
import { answeredAfter, cleanBody, replyActions, stripSignature } from "../rules";
import { callAi } from "../runner";

export async function classifyReplies(): Promise<number> {
  const replies = await prisma.message.findMany({
    where: { direction: "INBOUND", status: "RECEIVED", replyClass: null },
    orderBy: { createdAt: "asc" },
    take: config.batch.classify,
    include: {
      prospect: {
        include: { company: { select: { name: true } }, campaign: { select: { language: true } }, messages: { orderBy: { createdAt: "asc" } } },
      },
    },
  });
  if (!replies.length) return 0;
  const [ai, accounts] = await Promise.all([getAiSettings(), prisma.accountHealth.findMany({ select: { id: true, accountName: true } })]);
  const nameOf = (id: string | null) => accounts.find((a) => a.id === (id ?? "linkedin"))?.accountName;

  const input = replies.map((m) => ({
    messageId: m.id,
    prospect: { fullName: m.prospect.fullName, headline: m.prospect.headline, company: m.prospect.company?.name ?? null },
    campaignLanguage: m.prospect.campaign?.language ?? "TR",
    conversation: m.prospect.messages
      .filter((x) => (x.status === "SENT" || x.status === "RECEIVED") && x.createdAt <= m.createdAt)
      .slice(-8)
      .map((x) => ({ from: x.direction === "INBOUND" ? "aday" : "biz", body: x.body })),
    reply: m.body,
    meetingLink: ai.meetingLink || null,
  }));

  const out = await callAi({
    task: `Cevap sınıflandırma (${replies.length})`,
    prompt: "classify-reply",
    input,
    schema: resultsOf(replyClassResultSchema),
    model: config.models.classify,
  });
  if (!out) return 0;

  for (const r of out.results) {
    const m = replies.find((x) => x.id === r.messageId);
    if (!m) continue;
    const p = m.prospect;
    const act = replyActions(r.replyClass, r.optOut, !!r.suggestedReply?.trim());

    await prisma.message.update({ where: { id: m.id }, data: { replyClass: r.replyClass, aiReason: r.summary } });

    if (act.prospectStatus) {
      await prisma.prospect.update({ where: { id: p.id }, data: { status: act.prospectStatus, nextActionAt: null } });
      await prisma.message.updateMany({
        where: { prospectId: p.id, direction: "OUTBOUND", status: { in: ["DRAFT", "APPROVED"] } },
        data: { status: "REJECTED", error: act.prospectStatus === "OPTED_OUT" ? "Kişi iletişim istemiyor" : "Kişi ilgilenmiyor" },
      });
    }
    if (act.blacklist) {
      await prisma.blacklist.upsert({
        where: { kind_value: { kind: "PERSON", value: p.linkedinUrl } },
        update: {},
        create: { kind: "PERSON", value: p.linkedinUrl, reason: r.optOut ? "İletişim istemiyor" : "İlgilenmiyor" },
      });
    }
    // AI çalışırken gelen kutusu taraması elle yazılmış bir cevap bulmuş olabilir; mesajlar yeniden okunur
    const answered =
      act.createReplyDraft &&
      answeredAfter(
        m.createdAt,
        await prisma.message.findMany({ where: { prospectId: p.id, direction: "OUTBOUND", status: "SENT" }, select: { direction: true, status: true, dryRun: true, sentAt: true } }),
      );
    if (act.createReplyDraft && !answered) {
      // Kişi peş peşe yazdıysa eski cevap taslakları yenisiyle değişir
      await prisma.message.updateMany({
        where: { prospectId: p.id, kind: "REPLY", direction: "OUTBOUND", status: "DRAFT" },
        data: { status: "REJECTED", error: "Yeni cevap taslağıyla değiştirildi" },
      });
      await prisma.message.create({
        data: {
          prospectId: p.id,
          direction: "OUTBOUND",
          kind: "REPLY",
          step: p.sequenceStep,
          body: stripSignature(cleanBody(r.suggestedReply!), [nameOf(m.prospect.senderAccount), ai.signature]),
          status: "DRAFT",
          aiReason: `Önerilen cevap (${REPLY_CLASS_LABELS[r.replyClass]}). ${r.summary}`,
        },
      });
    }
    if (act.hotLead) {
      const title = `🔥 ${p.fullName}${p.company ? ` (${p.company.name})` : ""}: ${REPLY_CLASS_LABELS[r.replyClass]}`;
      await raiseAlert("WARNING", title, r.summary);
      await notify(`${title}\n${r.summary}\n\n"${m.body.slice(0, 300)}"`);
    }
  }
  return out.results.length;
}
