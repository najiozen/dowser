"""
Tarayıcı yuvalarını yöneten iç servis (yalnız docker ağında, dışarıya açık değil).
  GET  /slots            → {"slots": [{"slot": 0, "state": "RUNNING"}, ...], "max": 20}
  POST /slots/<n>/start  → yuvayı açar (kalıcı: konteyner yeniden başlayınca da açılır)
  POST /slots/<n>/stop   → yuvayı kapatır (profil silinmez)
  POST /slots/<n>/stop?wipe=1 → yuvayı kapatır ve profili (LinkedIn oturumu dahil) siler; yuva yeni hesaba temiz verilir
Açık yuvalar /profiles/slots.txt dosyasında tutulur.
"""
import json, os, re, shutil, subprocess, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX = int(os.environ.get("MAX_SLOTS", "20"))
STATE = "/profiles/slots.txt"
CONF_DIR = "/etc/supervisor/conf.d"

def saved():
    try:
        return sorted({int(x) for x in open(STATE).read().split() if x.isdigit() and int(x) < MAX})
    except FileNotFoundError:
        return []

def save(slots):
    with open(STATE, "w") as f:
        f.write("\n".join(str(s) for s in sorted(set(slots))) + "\n")

def write_conf(n):
    os.makedirs(f"/profiles/{n}", exist_ok=True)
    subprocess.run(["chown", "bot:bot", f"/profiles/{n}"], check=False)
    with open(f"{CONF_DIR}/slot-{n}.conf", "w") as f:
        f.write(f"""[program:slot-{n}]
command=/usr/local/bin/slot.sh {n}
user=bot
environment=HOME="/home/bot"
autorestart=true
startsecs=8
stopasgroup=true
killasgroup=true
stdout_logfile=/dev/fd/1
stdout_logfile_maxbytes=0
redirect_stderr=true
""")

def supervisor_update():
    subprocess.run(["supervisorctl", "reread"], capture_output=True)
    subprocess.run(["supervisorctl", "update"], capture_output=True)

def status():
    out = subprocess.run(["supervisorctl", "status"], capture_output=True, text=True).stdout
    res = []
    for line in out.splitlines():
        m = re.match(r"slot-(\d+)\s+(\S+)", line)
        if m:
            res.append({"slot": int(m.group(1)), "state": m.group(2)})
    return sorted(res, key=lambda x: x["slot"])

class H(BaseHTTPRequestHandler):
    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/slots":
            return self.reply(200, {"slots": status(), "max": MAX})
        self.reply(404, {"error": "bulunamadı"})

    def do_POST(self):
        path, _, query = self.path.partition("?")
        m = re.fullmatch(r"/slots/(\d+)/(start|stop)", path)
        if not m or int(m.group(1)) >= MAX:
            return self.reply(400, {"error": f"geçersiz yuva (0–{MAX - 1})"})
        n, action = int(m.group(1)), m.group(2)
        slots = saved()
        if action == "start":
            write_conf(n)
            save(slots + [n])
        else:
            try:
                os.remove(f"{CONF_DIR}/slot-{n}.conf")
            except FileNotFoundError:
                pass
            save([s for s in slots if s != n])
        supervisor_update()
        if action == "stop" and "wipe=1" in query:
            time.sleep(1)
            # Bağlı volume'un kendisi silinemez; içi boşaltılır
            d = f"/profiles/{n}"
            for name in os.listdir(d) if os.path.isdir(d) else []:
                p = os.path.join(d, name)
                shutil.rmtree(p, ignore_errors=True) if os.path.isdir(p) and not os.path.islink(p) else os.remove(p)
        self.reply(200, {"slots": status()})

    def log_message(self, *a):
        pass

if __name__ == "__main__":
    # Açılışta kayıtlı yuvaları geri getir; ilk kurulumda (dosya yoksa) yuva 0 açılır
    initial = saved() if os.path.exists(STATE) else [0]
    for n in initial:
        write_conf(n)
    save(initial)
    supervisor_update()
    ThreadingHTTPServer(("0.0.0.0", 7000), H).serve_forever()
