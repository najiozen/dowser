import bcrypt from "bcryptjs";
import { prisma } from "./index";

async function main() {
  const email = process.env.ADMIN_EMAIL ?? "admin@example.com";
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("ADMIN_PASSWORD tanımlı değil");

  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: "Yönetici", role: "ADMIN", passwordHash: await bcrypt.hash(password, 12) },
  });

  await prisma.accountHealth.upsert({ where: { id: "linkedin" }, update: {}, create: { id: "linkedin" } });

  // Yuvalı çoklu hesap yapısına geçiş: ana hesap yuva 0, eski gönderim hesabı yuva 1 ve gönderici
  await prisma.accountHealth.updateMany({ where: { id: "linkedin", slot: null }, data: { slot: 0 } });
  if (await prisma.accountHealth.findUnique({ where: { id: "sender" } })) {
    await prisma.accountHealth.updateMany({ where: { id: "sender", slot: null }, data: { slot: 1 } });
    if (!(await prisma.setting.findUnique({ where: { key: "senderAccountId" } })))
      await prisma.setting.create({ data: { key: "senderAccountId", value: "sender" } });
  }

  // İkinci hesap eklenmeden önceki kayıtlar tek hesaba (linkedin) aitti; tekrar çalışınca yalnız boş kalanları doldurur
  await prisma.actionLog.updateMany({ where: { accountId: null, type: { not: "AI_TASK" } }, data: { accountId: "linkedin" } });
  await prisma.prospect.updateMany({
    where: { senderAccount: null, status: { in: ["INVITED", "CONNECTED", "MESSAGED", "REPLIED", "MEETING", "WON", "LOST", "OPTED_OUT"] } },
    data: { senderAccount: "linkedin" },
  });

  if ((await prisma.campaign.count()) === 0) {
    await prisma.campaign.create({
      data: {
        name: "Örnek kampanya – e-ticaret markaları",
        offering: null,
        language: "TR",
        mode: "APPROVAL",
        filters: {
          keywords: "e-ticaret OR pazaryeri",
          titles: ["Kurucu", "Genel Müdür", "E-ticaret Müdürü", "Operasyon Müdürü"],
          industries: ["Perakende", "Giyim", "Kozmetik"],
          locations: ["İstanbul", "Ankara", "İzmir"],
          companySizes: ["11-50", "51-200"],
        },
        sequence: [
          { step: 0, kind: "INVITE_NOTE", delayDays: 0, guidance: "Kısa, merak uyandıran, satış kokmayan davet notu" },
          { step: 1, kind: "FIRST_MESSAGE", delayDays: 1, guidance: "Şirkete özel bir gözlem + somut değer + 15 dk görüşme teklifi" },
          { step: 2, kind: "FOLLOW_UP", delayDays: 4, guidance: "Sektöre uygun referans hikayesi" },
          { step: 3, kind: "FOLLOW_UP", delayDays: 10, guidance: "Nazik kapanış, kapıyı açık bırak" },
        ],
      },
    });
  }
  console.log("Seed tamamlandı:", email);
}

main().finally(() => prisma.$disconnect());
