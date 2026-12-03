#!/bin/bash
# Bir LinkedIn hesabının yuvası: kendi ekranı (Xvfb), pencere yöneticisi, Chromium profili, VNC ve noVNC.
#   yuva N → ekran :(100+N), profil /profiles/N, noVNC 6080+N, CDP 9300+N (docker ağına)
# Süreçlerden biri düşerse hepsi kapatılır; supervisord yuvayı yeniden başlatır.
set -u
N="$1"
D=$((100 + N)); PROFILE="/profiles/$N"
mkdir -p "$PROFILE"
# Konteyner yeniden oluşturulunca hostname değişir ve eski kilit Chromium'u açılışta bekletir
rm -f "$PROFILE/SingletonLock" "$PROFILE/SingletonSocket" "$PROFILE/SingletonCookie"
rm -f "/tmp/.X$D-lock" "/tmp/.X11-unix/X$D"

pids=()
Xvfb ":$D" -screen 0 "$SCREEN" -nolisten tcp & pids+=($!)
for _ in $(seq 1 50); do [ -e "/tmp/.X11-unix/X$D" ] && break; sleep 0.1; done
DISPLAY=":$D" fluxbox >/dev/null 2>&1 & pids+=($!)
DISPLAY=":$D" chromium --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check --disable-dev-shm-usage \
  --lang=tr-TR --window-size=1366,900 --window-position=0,0 \
  --remote-debugging-port=$((9500 + N)) --remote-allow-origins='*' https://www.linkedin.com/login >/dev/null 2>&1 & pids+=($!)
# Chromium CDP'yi yalnız localhost'a açar; docker ağına socat ile iletilir
socat TCP-LISTEN:$((9300 + N)),fork,reuseaddr TCP:127.0.0.1:$((9500 + N)) & pids+=($!)
if [ -n "${VNC_PASSWORD:-}" ]; then
  mkdir -p "$HOME/.vnc"; x11vnc -storepasswd "$VNC_PASSWORD" "$HOME/.vnc/passwd" >/dev/null
  AUTH=(-rfbauth "$HOME/.vnc/passwd")
else
  AUTH=(-nopw)
fi
x11vnc -display ":$D" "${AUTH[@]}" -forever -shared -localhost -rfbport $((5900 + N)) -quiet & pids+=($!)
websockify --web /usr/share/novnc $((6080 + N)) localhost:$((5900 + N)) >/dev/null 2>&1 & pids+=($!)

trap 'kill "${pids[@]}" 2>/dev/null; exit 0' TERM INT
wait -n "${pids[@]}"
echo "yuva $N: bir süreç kapandı, yuva yeniden başlatılıyor" >&2
kill "${pids[@]}" 2>/dev/null
exit 1
