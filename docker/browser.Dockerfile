# Botun kullandığı gerçek Chromium'lar. Her LinkedIn hesabı ayrı bir "yuvada" çalışır: kendi ekranı, profili,
# noVNC portu (6080+N) ve CDP portu (9300+N). Yuvalar iç kontrol servisiyle (7000) açılıp kapatılır.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium xvfb x11vnc fluxbox novnc websockify socat supervisor python3 \
      fonts-noto fonts-noto-color-emoji locales tzdata ca-certificates \
  && sed -i 's/# tr_TR.UTF-8/tr_TR.UTF-8/' /etc/locale.gen && locale-gen \
  && rm -rf /var/lib/apt/lists/*

ENV LANG=tr_TR.UTF-8 TZ=Europe/Istanbul SCREEN=1366x900x24
RUN useradd -m -u 1000 bot && mkdir -p /profiles && chown bot:bot /profiles
COPY docker/browser/supervisord.conf /etc/supervisor/conf.d/browser.conf
COPY docker/browser/slot.sh /usr/local/bin/slot.sh
COPY docker/browser/control.py /usr/local/bin/control.py
RUN chmod +x /usr/local/bin/slot.sh

VOLUME /profiles
CMD ["/bin/sh", "-c", "chown bot:bot /profiles && exec /usr/bin/supervisord -n -c /etc/supervisor/supervisord.conf"]
