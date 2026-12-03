/**
 * LinkedIn DOM seçicileri — TEK YER. LinkedIn arayüzü değişince yalnızca burası güncellenir.
 * Sınıf adları sık değiştiği için mümkün olan her yerde rol + metin (TR/EN) eşleşmesi kullanılır.
 * Hesap arayüz dili Türkçe veya İngilizce olabilir; regex'ler ikisini de kapsar.
 */
export const S = {
  // --- Genel / oturum ---
  /** Giriş yapılmışsa üst menüdeki "Ben/Me" butonu görünür (2026 arayüzünde sınıfsız; metinle eşleşir) */
  navMe: 'button.global-nav__primary-link-me-menu-trigger, img.global-nav__me-photo',
  /** 2026 arayüzü: sınıfsız div[role=button]; erişilebilir adı "Me" ya da "Ad Soyad Me" */
  navMeButton: /(^|\s)(Me|Ben)$/,
  navMeName: '.global-nav__me-photo',
  /** Ekim 2026: "Me" butonunun içinde aria-label="Ad Soyad Me" taşıyan kapsayıcı */
  navMeLabel: '[role="button"] [aria-label$=" Me"], [role="button"] [aria-label$=" Ben"]',
  /** Akışın sol kartındaki kendi profil linki; ilk satırı ad soyaddır */
  feedMeLink: 'main aside a[href*="/in/"]',
  captchaFrame: 'iframe[src*="captcha"], iframe[title*="captcha" i], #captcha-internal',
  restrictionText:
    /(unusual activity|olağandışı (bir )?etkinlik|your account (has been )?restricted|hesabınız (geçici olarak )?kısıtlan|we've restricted|let's do a quick security check|hızlı bir güvenlik kontrolü)/i,
  weeklyInviteLimitText: /(weekly invitation limit|haftalık davet (sınırına|limitine))/i,

  // --- Arama sonuçları ---
  /** Arama sonuç kartları. Kart içindeki /in/ linki profil adresidir */
  // 2026 arayüzü: kartlar <li> değil div[role=listitem]
  searchResultItem: 'main [role="listitem"]:has(a[href*="/in/"])',
  searchResultProfileLink: 'a[href*="/in/"]',
  searchNoResultsText: /(no results found|sonuç bulunamadı|aramanızla eşleşen sonuç yok)/i,

  // --- Profil sayfası ---
  // 2026 arayüzünde sınıf adları karıştırılmış; üst kart, içindeki "İletişim bilgileri" linkiyle bulunur.
  // Başlık ve konum sınıfsız <p>'lerde olduğu için profile.ts'te sıralarına göre okunur.
  profileTopCard: 'main section:has(a[href*="/overlay/contact-info"])',
  profileName: 'main section:has(a[href*="/overlay/contact-info"]) h2, main h1',
  /** Konum, "İletişim bilgileri" linkiyle aynı satırdaki ilk <p> */
  profileLocation: 'main section div:has(> p > a[href*="/overlay/contact-info"]) > p:first-child',
  /** "· 1st" / "· 2nd" — sayfada iki tane var, yalnızca görünür olan doğrudur */
  // (CSS dizesi içinde \\s kaçışı bozulduğu için regex kaçışsız yazıldı)
  profileDegree: 'main section p:text-matches("^·.{0,2}[0-9]"):visible, main section .dist-value',
  /** Üst karttaki "mevcut şirket" linki (logo linki boş metinlidir, metinli olanı alınır) */
  /** Üst karttaki mevcut şirket: şirket ikonlu buton (link olmayabilir) */
  profileCompanyButton: 'main section:has(a[href*="/overlay/contact-info"]) [role="button"]:has(svg[id^="company"])',
  profileCompanyNoise: /(you both|both work|ikiniz de|siz de|started at|başladı)/i,
  profileCompanyLink: 'main section:has(a[href*="/overlay/contact-info"]) a[href*="/company/"]',
  profileAboutSection: 'main section:has(h2:text-matches("^(About|Hakkında)$", "i")), main section:has(#about)',
  profileExperienceSection:
    '[componentkey^="profileCardsExperienceOnly"], main section:has(h2:text-matches("^(Experience|Deneyim)$", "i")), main section:has(#experience)',
  /** Deneyim/eğitim kartları görünüme gelince yüklenir */
  profileLazyAnchors: '[componentkey^="profile_top_card_experience_lazy_anchor"], [componentkey^="profileCardsExperienceOnly"], [componentkey^="profileCardsBelowActivityPart"]',

  // --- Bağlantı / davet ---
  connectButton: /^(Connect|Bağlantı kur)$/i,
  connectAriaLabel: /(Invite .* to connect|bağlantı kurmak için davet et|ile bağlantı kur)/i,
  moreButton: /^(More|Daha fazla)$/i,
  moreActionsAria: /(More actions|Diğer işlemler|Daha fazla işlem)/i,
  pendingButton: /^(Pending|Beklemede)$/i,
  messageButton: /^(Message|Send message|Mesaj|Mesaj gönder)$/i,
  addNoteButton: /^(Add a note|Not ekle)$/i,
  inviteNoteTextarea: 'textarea[name="message"], #custom-message',
  sendInviteButton: /^(Send|Gönder|Send invitation|Send now|Davet(iye)?( yi)? gönder(in)?|Şimdi gönder|Send without a note|Not olmadan gönder(in)?)$/i,
  /** Erişilebilir ad (aria-label) görünen yazıdan farklı olabildiği için buton görünen yazısıyla da aranır */
  sendInviteText: /^\s*(Send|Gönder|Send without a note|Not olmadan gönder(in)?)\s*$/i,
  /** Davet penceresinin metni; sayfadaki video/reklam pencereleri de role=dialog olduğu için pencere bununla seçilir */
  inviteDialogText: /(Add a note to your invitation|Davetinize not eklensin mi|not eklensin|Davetiyenize bir not ekleyin|kişiselleştirilmiş davetiye|Personalize your invitation|davetinizi kişiselleştir|Send without a note|Not olmadan gönder)/i,
  emailRequiredText: /(enter (their|his|her) email|e-posta adresini girin)/i,

  // --- Mesajlaşma ---
  msgComposer: '.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"]',
  msgSendButton: 'button.msg-form__send-button, button[type="submit"].msg-form__send-btn',
  msgOverlayClose: 'button.msg-overlay-bubble-header__control:has(svg[data-test-icon="close-small"]), .msg-overlay-bubble-header__controls button:last-child',
  /** Sohbet penceresinin başlık düğmeleri (seçenekler, daralt, kapat) */
  chatHeaderControl: "button.msg-overlay-bubble-header__control",
  /** Kapat düğmesinin adı: "... kişisiyle tartışmanızı kapatın", "Close your conversation with ..." ("daralt"/"minimize" eşleşmez) */
  chatCloseText: /(tartışma|görüşme|sohbet|konuşma)\S*\s+kapat|close your (conversation|draft)/i,
  inboxConversationItem: "li.msg-conversation-listitem, li.msg-conversations-container__convo-item",
  inboxConversationLink: "a.msg-conversation-listitem__link, .msg-conversation-listitem__link",
  inboxParticipantName: ".msg-conversation-listitem__participant-names, .msg-conversation-card__participant-names",
  inboxUnreadMarker: ".msg-conversation-card__unread-count, .notification-badge--show",
  threadProfileLink: 'a.msg-thread__link-to-profile, .msg-entity-lockup a[href*="/in/"], .msg-s-profile-card a[href*="/in/"]',
  threadMessageGroup: "li.msg-s-message-list__event",
  threadSenderName: ".msg-s-message-group__name",
  threadMessageBody: ".msg-s-event-listitem__body",
  /** Karşı tarafın gördüğü son mesajın altındaki küçük profil fotoğrafı (alt: "Ahmet Yılmaz 09:48 saatinde gördü.") */
  threadSeenReceipt: ".msg-s-event-listitem__seen-receipt-photo, .msg-s-event-listitem__seen-receipts img",

  // --- Ağım: yeni bağlantılar ---
  connectionsPage: "https://www.linkedin.com/mynetwork/invite-connect/connections/",
  connectionCardLink: 'main a[href*="/in/"]',
} as const;
