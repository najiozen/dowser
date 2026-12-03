/** Sıcak aday bildirimi. TELEGRAM_BOT_TOKEN ve TELEGRAM_CHAT_ID tanımlıysa Telegram'a da gönderir. */
export async function notify(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    console.error("Telegram bildirimi gönderilemedi:", (e as Error).message);
  }
}
