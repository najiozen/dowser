import { prisma } from "@dowser/db";

export const dynamic = "force-dynamic";

async function fetchSince(since: Date | null) {
  const rows = await prisma.actionLog.findMany({
    where: since ? { createdAt: { gt: since } } : undefined,
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { prospect: { select: { fullName: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    result: r.result,
    detail: r.detail,
    error: r.error,
    screenshot: r.screenshot,
    createdAt: r.createdAt.toISOString(),
    prospectName: r.prospect?.fullName ?? null,
  }));
}

/** Worker ve AI'ın şu an ne yaptığı; canlı akışın üstündeki durum satırları */
async function fetchStatus() {
  const h = await prisma.accountHealth.findUnique({ where: { id: "linkedin" } });
  if (!h) return null;
  return {
    paused: h.paused,
    pauseReason: h.pauseReason,
    workerHeartbeat: h.workerHeartbeat?.toISOString() ?? null,
    activity: h.activity,
    activityDetail: h.activityDetail,
    activitySince: h.activitySince?.toISOString() ?? null,
    nextTaskAt: h.nextTaskAt?.toISOString() ?? null,
    aiHeartbeat: h.aiHeartbeat?.toISOString() ?? null,
    aiActivity: h.aiActivity,
    aiActivitySince: h.aiActivitySince?.toISOString() ?? null,
  };
}

/** ActionLog'u ve anlık durumu Server-Sent Events ile akıtır (3 sn'de bir). */
export async function GET(req: Request) {
  const encoder = new TextEncoder();
  let since: Date | null = null;
  let timer: ReturnType<typeof setInterval>;

  const stream = new ReadableStream({
    async start(controller) {
      const push = async () => {
        try {
          const [rows, status] = await Promise.all([fetchSince(since), fetchStatus()]);
          if (rows.length) {
            since = new Date(rows[0].createdAt);
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(rows)}\n\n`));
          }
          // Durum her turda gönderilir; bağlantıyı canlı tutan ping de bu olur
          controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify(status)}\n\n`));
        } catch {
          // DB geçici olarak erişilemezse bir sonraki turda tekrar denenir
        }
      };
      await push();
      timer = setInterval(push, 3000);
      req.signal.addEventListener("abort", () => {
        clearInterval(timer);
        controller.close();
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
