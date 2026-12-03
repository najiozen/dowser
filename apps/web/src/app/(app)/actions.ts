"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@dowser/db";
import { requireSession } from "@/lib/session";

export async function dismissAlert(form: FormData) {
  await requireSession();
  await prisma.alert.update({ where: { id: String(form.get("id")) }, data: { resolved: true } });
  revalidatePath("/");
}
