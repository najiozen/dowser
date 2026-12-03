import type { Page } from "playwright-core";
import { normalizeProfileUrl } from "@dowser/shared";
import { assertNotBlocked } from "../guard";
import { humanClick, pause } from "../humanize";
import { S } from "../selectors";
import { foldName } from "./thread";

export { foldName };

export type ThreadMessage = { sender: string; body: string };
/** lastOutboundSeen: bizim son mesajımız (ya da sonrası) karşı tarafça görüldü */
export type Thread = { participantName: string; profileUrl: string | null; messages: ThreadMessage[]; lastOutboundSeen: boolean };

/**
 * Gelen kutusundaki son konuşmalardan, aday listesindeki kişilere ait olanları açar ve son mesajları okur.
 * LinkedIn mesajlaşmada profil linkleri çoğu zaman kimlik (ACoAA…) biçiminde olduğu için eşleşme isimle yapılır.
 */
export async function scanInbox(page: Page, candidateNames: Set<string>, maxThreads = 20): Promise<Thread[]> {
  await page.goto("https://www.linkedin.com/messaging/", { waitUntil: "domcontentloaded" });
  await pause(2500, 4500);
  await assertNotBlocked(page);

  const items = page.locator(S.inboxConversationItem);
  const n = Math.min(await items.count(), maxThreads);
  const threads: Thread[] = [];
  for (let i = 0; i < n; i++) {
    const item = items.nth(i);
    const participantName = (await item.locator(S.inboxParticipantName).first().innerText().catch(() => "")).trim();
    if (!participantName || !candidateNames.has(foldName(participantName))) continue;

    await humanClick(item.locator(S.inboxConversationLink).first());
    await pause(1500, 3000);

    const href = await page.locator(S.threadProfileLink).first().getAttribute("href", { timeout: 3_000 }).catch(() => null);
    const events = page.locator(S.threadMessageGroup);
    const count = await events.count();
    const messages: ThreadMessage[] = [];
    const me = foldName(participantName);
    let sender = "";
    // "Gördü" işareti karşı tarafın okuduğu en son mesajın altına taşınır; bizim son mesajımızda ya da sonrasında varsa mesaj görülmüştür
    let lastOurs = -1;
    let lastReceipt = -1;
    for (let j = Math.max(0, count - 15); j < count; j++) {
      const ev = events.nth(j);
      // Gönderen adı yalnızca bir grubun ilk mesajında yazar; sonrakiler aynı kişiye aittir
      const name = (await ev.locator(S.threadSenderName).first().innerText({ timeout: 500 }).catch(() => "")).trim();
      if (name) sender = name;
      if (sender && foldName(sender) !== me) lastOurs = j;
      if (await ev.locator(S.threadSeenReceipt).count()) lastReceipt = j;
      const bodies = ev.locator(S.threadMessageBody);
      for (let k = 0; k < (await bodies.count()); k++) {
        const body = (await bodies.nth(k).innerText().catch(() => "")).trim();
        if (body && sender) messages.push({ sender, body });
      }
    }
    const lastOutboundSeen = lastOurs >= 0 && lastReceipt >= lastOurs;
    threads.push({ participantName, profileUrl: href ? normalizeProfileUrl(href) : null, messages, lastOutboundSeen });
    await pause(1000, 2500);
  }
  return threads;
}
