import type { Page } from "playwright-core";
import { assertNotBlocked } from "../guard";
import { humanClick, humanScroll, humanType, pause, PausedError } from "../humanize";
import { S } from "../selectors";
import { closeChatWindows } from "./overlay";

/** Son davet denemesinde "Bağlantı kur" bulunamadıysa "Daha fazla" menüsündeki seçenekler (teşhis için hata kaydına yazılır) */
export let lastConnectMenu: string[] | null = null;

export type InviteResult =
  | "SENT"
  | "SENT_WITHOUT_NOTE"
  | "DRY_RUN"
  | "ALREADY_PENDING"
  | "ALREADY_CONNECTED"
  | "NO_CONNECT_BUTTON"
  | "EMAIL_REQUIRED"
  | "WEEKLY_LIMIT"
  /** Not yazıldı ama LinkedIn "Gönder"i açmadı (not hesabın sınırından uzun) */
  | "NOTE_REJECTED";

/**
 * Profil sayfasından notlu bağlantı daveti gönderir.
 * Ücretsiz hesaplarda aylık not hakkı biterse (Premium teklifi çıkar) notsuz gönderir; ilk mesaj kabulden sonra gider.
 */
export async function sendInvite(page: Page, profileUrl: string, note: string, dryRun: boolean): Promise<InviteResult> {
  await page.goto(profileUrl, { waitUntil: "domcontentloaded" });
  await pause(2500, 5000);
  await assertNotBlocked(page);
  await humanScroll(page, 2);
  await page.mouse.wheel(0, -3000);
  await pause();
  // Açık kalan sohbet penceresi "Daha fazla" menüsünün üstüne biniyor
  await closeChatWindows(page);

  const top = page.locator("main section").first();
  // 2026 arayüzünde "Bağlantı kur"/"Beklemede" buton değil link olabilir; kartta gizli kopyaları da var
  const control = (name: RegExp) => top.getByRole("button", { name }).or(top.getByRole("link", { name })).filter({ visible: true });
  if (await control(S.pendingButton).count()) return "ALREADY_PENDING";

  let lastMenu: string[] | null = null;
  lastConnectMenu = null;
  const more = control(S.moreActionsAria).or(control(S.moreButton)).first();
  // Menü öğesi 2026 arayüzünde role=menuitem (çoğu zaman <a>); adı aria-label'da ("... bağlantı kurmak için davet et") da durabilir
  const items = page.locator(
    '[role="menu"] [role="menuitem"], [role="menu"] [role="button"], [role="menuitem"], .artdeco-dropdown__content [role="button"], .artdeco-dropdown__item',
  );
  const menuConnect = items
    .filter({ visible: true })
    .filter({ hasText: /^\s*(Connect|Bağlantı kur)\s*$/i })
    .or(page.getByRole("menuitem", { name: S.connectAriaLabel }).filter({ visible: true }))
    .or(page.getByRole("menuitem", { name: S.connectButton }).filter({ visible: true }))
    .first();
  /** "Daha fazla" menüsünü açar, içindeki "Bağlantı kur"u bekler */
  const openMenu = async () => {
    // Davet penceresi kapanınca düğme yeniden çiziliyor ("Element is not attached"); kısa süre bekleyip tekrar dener
    for (let attempt = 1; ; attempt++) {
      try {
        await humanClick(more, 6000);
        break;
      } catch (e) {
        if (e instanceof PausedError || attempt >= 3) throw e;
        console.log(`"Daha fazla" tıklanamadı (deneme ${attempt}): ${(e as Error).message.split("\n")[0]}`);
        await pause(1000, 2000);
      }
    }
    await pause();
    await menuConnect.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
    return menuConnect;
  };

  let connect = control(S.connectAriaLabel).or(control(S.connectButton)).first();
  // "Bağlantı kur" çoğu zaman "Daha fazla" menüsünün içindedir
  const viaMenu = !(await connect.isVisible().catch(() => false)) && (await more.isVisible().catch(() => false));
  if (viaMenu) {
    connect = await openMenu();
    if (!(await connect.isVisible().catch(() => false))) {
      lastMenu = await items
        .filter({ visible: true })
        .evaluateAll((els) => els.map((e) => `${(e as HTMLElement).innerText.trim()}${e.getAttribute("aria-label") ? ` [${e.getAttribute("aria-label")}]` : ""}`))
        .catch(() => [] as string[]);
    }
  }
  if (!(await connect.isVisible().catch(() => false))) {
    await page.keyboard.press("Escape");
    const hasMessage = await control(S.messageButton).count();
    const degree = await page.locator(S.profileDegree).first().innerText().catch(() => "");
    lastConnectMenu = lastMenu;
    return hasMessage && /1/.test(degree) ? "ALREADY_CONNECTED" : "NO_CONNECT_BUTTON";
  }

  // Menü bazen "Bağlantı kur" görüldükten hemen sonra yeniden çiziliyor (öğe kopuyor ya da menü kapanıyor);
  // 20 sn beklemek yerine kısa sürede vazgeçip menüyü yeniden açar, en çok 3 deneme
  const clickConnect = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        await humanClick(connect, 6000);
        return;
      } catch (e) {
        if (e instanceof PausedError || attempt >= 3) throw e;
        console.log(`"Bağlantı kur" tıklanamadı (deneme ${attempt}), menü yeniden açılıyor: ${(e as Error).message.split("\n")[0]}`);
        await page.keyboard.press("Escape").catch(() => {});
        await pause();
        if (viaMenu) connect = await openMenu();
      }
    }
  };
  await clickConnect();
  await pause(1000, 2000);
  // Sayfada video oynatıcı ve reklam pencereleri de role=dialog; "son pencere" yerine davet penceresini metninden bul
  const inviteDialog = () =>
    page
      .getByRole("dialog")
      .or(page.getByRole("alertdialog"))
      .filter({ visible: true })
      .filter({ hasText: S.inviteDialogText })
      .or(page.getByRole("dialog").filter({ visible: true }).filter({ has: page.locator(S.inviteNoteTextarea) }))
      .last();
  await inviteDialog().waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  const dialog = (await inviteDialog().isVisible().catch(() => false)) ? inviteDialog() : page.getByRole("dialog").last();
  if (S.emailRequiredText.test(await dialog.innerText().catch(() => ""))) {
    await page.keyboard.press("Escape");
    return "EMAIL_REQUIRED";
  }

  let withNote = false;
  const addNote = dialog.getByRole("button", { name: S.addNoteButton });
  if (note && (await addNote.isVisible().catch(() => false))) {
    await humanClick(addNote);
    await pause(800, 1500);
    const textarea = page.locator(S.inviteNoteTextarea).first();
    await textarea.waitFor({ state: "visible", timeout: 6000 }).catch(() => {});
    if (await textarea.isVisible().catch(() => false)) {
      await humanType(textarea, note);
      withNote = true;
    } else {
      // Not hakkı bitti (Premium teklifi) → pencereyi kapatıp notsuz tekrar aç.
      // Escape "Daha fazla" menüsünü de kapatır; "Bağlantı kur" menüdeyse menü yeniden açılmalı
      await page.keyboard.press("Escape");
      await pause();
      if (viaMenu) connect = await openMenu();
      await clickConnect();
      await pause(1000, 2000);
    }
  }

  await inviteDialog().waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  const send = (await inviteDialog().isVisible().catch(() => false)) ? inviteDialog() : page.getByRole("dialog").last();
  const sendButton = send
    .getByRole("button", { name: S.sendInviteButton })
    .or(send.locator("button").filter({ hasText: S.sendInviteText }))
    .first();
  if (withNote && (await sendButton.isDisabled({ timeout: 5000 }).catch(() => false))) {
    await page.keyboard.press("Escape");
    return "NOTE_REJECTED";
  }
  if (dryRun) {
    await pause(1500, 3000);
    await page.keyboard.press("Escape");
    return "DRY_RUN";
  }
  try {
    await humanClick(sendButton);
  } catch (e) {
    if (e instanceof PausedError) throw e;
    // Teşhis için penceredeki butonları hata kaydına yaz (görünen yazı | aria-label)
    const buttons = await send
      .locator("button")
      .evaluateAll((bs) => bs.map((b) => `${(b as HTMLElement).innerText.trim()} | ${b.getAttribute("aria-label") ?? ""}`))
      .catch(() => [] as string[]);
    await page.keyboard.press("Escape").catch(() => {});
    throw new Error(`Davet penceresinde Gönder butonu bulunamadı. Butonlar: ${buttons.join(" ; ") || "yok"} (${(e as Error).message.split("\n")[0]})`);
  }
  await pause(2000, 3500);
  if (S.weeklyInviteLimitText.test(await page.locator("body").innerText().catch(() => ""))) {
    await page.keyboard.press("Escape");
    return "WEEKLY_LIMIT";
  }
  await assertNotBlocked(page);
  return withNote ? "SENT" : "SENT_WITHOUT_NOTE";
}
