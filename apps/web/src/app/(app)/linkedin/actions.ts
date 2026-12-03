"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@dowser/db";
import { freeSlot, startSlot, wipeSlot } from "@dowser/shared";
import { getSenderAccountId } from "@/lib/settings";
import { requireSession } from "@/lib/session";

export async function setPaused(form: FormData) {
  const s = await requireSession();
  const paused = form.get("paused") === "true";
  const id = String(form.get("account") || "linkedin");
  const current = await prisma.accountHealth.findUnique({ where: { id } });
  if (!current) throw new Error("Hesap bulunamadı");
  await prisma.accountHealth.update({
    where: { id },
    data: {
      paused,
      pauseReason: paused ? `${s.email} tarafından durduruldu` : null,
      // Her hesabın ilk başlatmasında kendi ısınma süreci başlar
      ...(!paused && !current.warmupStartedAt ? { warmupStartedAt: new Date() } : {}),
    },
  });
  // Hesap yeniden başlatılınca onu durduran kritik uyarılar kapanır; diğer hesapların uyarıları ve sıcak aday bildirimleri kalır
  if (!paused)
    await prisma.alert.updateMany({
      where: { resolved: false, level: "CRITICAL", OR: [{ accountId: id }, ...(id === "linkedin" ? [{ accountId: null }] : [])] },
      data: { resolved: true },
    });
  revalidatePath("/linkedin");
  revalidatePath("/");
}

/** Yeni LinkedIn bağlantısı: boş yuvayı ayırır, tarayıcısını açtırır. Worker yarım dakika içinde döngüsünü başlatır */
export async function addAccount(form: FormData) {
  await requireSession();
  const used = (await prisma.accountHealth.findMany({ select: { slot: true } })).map((a) => a.slot);
  const slot = freeSlot(used);
  if (slot == null) redirect(`/linkedin?error=${encodeURIComponent("Bütün yuvalar dolu")}`);
  const label = String(form.get("label") ?? "").trim() || null;
  const id = `hesap${slot}`;
  await prisma.accountHealth.upsert({
    where: { id },
    update: { slot, label, paused: true, pauseReason: "Bu LinkedIn hesabı henüz bağlanmadı", sessionOk: false },
    create: { id, slot, label, paused: true, pauseReason: "Bu LinkedIn hesabı henüz bağlanmadı" },
  });
  await startSlot(slot).catch(() => {
    // Açılamazsa worker bir sonraki senkronda yeniden dener
  });
  revalidatePath("/linkedin");
  redirect(`/linkedin?account=${id}`);
}

/** Analiz hesabını kaldırır. Gönderici ve açık sohbeti olan hesap kaldırılamaz. Tarayıcı profili (oturum) silinir */
export async function removeAccount(form: FormData) {
  await requireSession();
  const id = String(form.get("account") ?? "");
  const [row, senderId, open] = await Promise.all([
    prisma.accountHealth.findUnique({ where: { id } }),
    getSenderAccountId(),
    prisma.prospect.count({ where: { senderAccount: id, status: { in: ["INVITED", "CONNECTED", "MESSAGED", "REPLIED", "MEETING"] } } }),
  ]);
  if (!row) redirect("/linkedin");
  const fail = (m: string) => redirect(`/linkedin?account=${id}&error=${encodeURIComponent(m)}`);
  if (id === senderId) fail("Gönderici hesap kaldırılamaz. Önce Ayarlar'dan başka bir gönderici seçin.");
  if (open > 0) fail(`Bu hesabın ${open} açık sohbeti var; sohbetler bitmeden kaldırılamaz.`);
  if (row.slot != null) await wipeSlot(row.slot);
  await prisma.accountHealth.delete({ where: { id } });
  revalidatePath("/linkedin");
  revalidatePath("/");
  redirect("/linkedin");
}
