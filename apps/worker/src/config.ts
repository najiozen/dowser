export const config = {
  /** Tarayıcı konteynerinin adresi; yuva N'nin CDP portu CDP_BASE_PORT + N (socat proxy) */
  cdpHost: process.env.CDP_HOST ?? "browser",
  cdpBasePort: Number(process.env.CDP_BASE_PORT ?? 9300),
  /** true iken davet/mesaj gönder butonlarına basılmaz. Okuma işlemleri gerçekten yapılır. */
  dryRun: process.env.DRY_RUN !== "false",
  screenshotDir: process.env.SCREENSHOT_DIR ?? "/data/screenshots",
  /** Boşta kalınca kaç saniyede bir kontrol edilsin */
  idleTickSec: Number(process.env.IDLE_TICK_SEC ?? 60),
  sessionCheckEveryMin: 10,
  inboxScanEveryMin: 20,
  acceptanceCheckEveryMin: 120,
  /** Kampanya başına profili henüz okunmamış aday sayısı bunun altına düşünce yeni arama yapılır */
  minUnfetchedPool: 10,
  /** Kaç sayfadan sonra kampanya araması tükenmiş sayılsın (LinkedIn 100 sayfa gösterir) */
  maxSearchPages: 40,
};
