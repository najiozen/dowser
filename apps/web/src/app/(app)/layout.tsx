import { prisma } from "@dowser/db";
import { Sidebar } from "@/components/Sidebar";
import { countUnseenAcceptances } from "@/lib/invites";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const [queue, inbox, invites] = await Promise.all([
    prisma.message.count({ where: { status: "DRAFT" } }),
    prisma.message.count({ where: { direction: "INBOUND", status: "RECEIVED", replyClass: null } }),
    countUnseenAcceptances(),
  ]);
  return (
    <div className="min-h-screen">
      <Sidebar user={session.email} counts={{ queue, inbox, invites }} />
      <div className="md:pl-60">
        <main className="mx-auto max-w-6xl px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
