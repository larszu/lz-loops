#!/usr/bin/env python3
"""LZ Loops – lokaler Server: liefert das Studio aus und schreibt Videos über ffmpeg.

Nur Standardbibliothek. Der Browser rendert jedes Bild mit WebGL und schickt die
rohen RGBA-Pixel; dieser Server reicht sie an einen ffmpeg-Prozess je Codec weiter.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import uuid
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

VERSION = "0.1.0"
HERE = Path(__file__).resolve().parent
WEB = HERE / "web"
PORT = int(os.environ.get("LZ_LOOPS_PORT", "4197"))
OUT_DIR = Path(os.environ.get("LZ_LOOPS_OUT", Path.home() / "Movies" / "LZ Loops"))

COLOR_TAGS = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]

# Codec → ffmpeg-Encoder, Dateiendung, Argumente, Teilbarkeit der Bildgröße
CODECS = {
    "prores": {
        "label": "ProRes 422 HQ", "encoder": "prores_ks", "ext": ".mov", "mod": 2,
        "args": ["-c:v", "prores_ks", "-profile:v", "3", "-vendor", "apl0", "-pix_fmt", "yuv422p10le"],
        "yuv": True,
    },
    "hap": {
        "label": "HAP", "encoder": "hap", "ext": ".mov", "mod": 4,
        "args": ["-c:v", "hap", "-format", "hap", "-chunks", "4"], "yuv": False,
    },
    "hap_q": {
        "label": "HAP Q", "encoder": "hap", "ext": ".mov", "mod": 4,
        "args": ["-c:v", "hap", "-format", "hap_q", "-chunks", "4"], "yuv": False,
    },
    "dxv": {
        "label": "DXV 3 (Resolume)", "encoder": "dxv", "ext": ".mov", "mod": 4,
        "args": ["-c:v", "dxv", "-format", "dxt1"], "yuv": False,
    },
    "h264": {
        "label": "H.264 (MP4)", "encoder": "libx264", "ext": ".mp4", "mod": 2,
        "args": ["-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p",
                 "-movflags", "+faststart"],
        "yuv": True,
    },
}

JOBS = {}
JOBS_LOCK = threading.Lock()
_ENCODERS = None


def encoders():
    """Menge der Encoder, die das installierte ffmpeg kennt (einmal ermittelt)."""
    global _ENCODERS
    if _ENCODERS is None:
        _ENCODERS = set()
        if shutil.which("ffmpeg"):
            try:
                out = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True,
                                     text=True, timeout=20).stdout
                for line in out.splitlines():
                    parts = line.split()
                    if len(parts) >= 2 and len(parts[0]) == 6:
                        _ENCODERS.add(parts[1])
            except (OSError, subprocess.SubprocessError):
                pass
    return _ENCODERS


def diag():
    enc = encoders()
    return {
        "version": VERSION,
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "outDir": str(OUT_DIR),
        "codecs": {k: {"label": c["label"], "available": c["encoder"] in enc} for k, c in CODECS.items()},
    }


def safe_name(s):
    s = re.sub(r"[^\w\- ]+", "", str(s), flags=re.UNICODE).strip().replace(" ", "_")
    return s[:80] or "loop"


def unique_path(folder, stem, ext):
    """Nie überschreiben: stem_001.ext, stem_002.ext, …"""
    n = 1
    while True:
        p = Path(folder) / f"{stem}_{n:03d}{ext}"
        if not p.exists():
            return p
        n += 1


def fps_arg(fps):
    fps = float(fps)
    for nominal in (24, 30, 60):
        if abs(fps - nominal * 1000 / 1001) < 0.01:
            return f"{nominal * 1000}/1001"
    return str(int(fps)) if fps == int(fps) else str(fps)


def ffmpeg_cmd(codec, w, h, fps, path):
    c = CODECS[codec]
    vf = "vflip"  # WebGL liest von unten nach oben
    if c["yuv"]:
        vf += ",scale=out_color_matrix=bt709:out_range=tv"
    return (["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba",
             "-s", f"{w}x{h}", "-r", fps_arg(fps), "-i", "-", "-vf", vf]
            + c["args"] + COLOR_TAGS + [str(path)])


class ExportJob:
    def __init__(self, spec):
        self.w = int(spec["width"])
        self.h = int(spec["height"])
        self.fps = spec["fps"]
        self.frames = int(spec["frames"])
        if not (16 <= self.w <= 8192 and 16 <= self.h <= 8192):
            raise ValueError("Bildgröße außerhalb 16–8192 px")
        if not 1 <= self.frames <= 100000:
            raise ValueError("Bildanzahl ungültig")
        codecs = [c for c in spec.get("codecs", []) if c in CODECS]
        if not codecs:
            raise ValueError("Kein Format gewählt")
        enc = encoders()
        missing = [CODECS[c]["label"] for c in codecs if CODECS[c]["encoder"] not in enc]
        if missing:
            raise ValueError("ffmpeg kann nicht schreiben: " + ", ".join(missing))
        for c in codecs:
            m = CODECS[c]["mod"]
            if self.w % m or self.h % m:
                raise ValueError(f"{CODECS[c]['label']} braucht eine Bildgröße, die durch {m} teilbar ist")
        folder = Path(spec.get("folder") or OUT_DIR)
        folder.mkdir(parents=True, exist_ok=True)
        stem = f"{safe_name(spec.get('name', 'loop'))}_{self.w}x{self.h}_{str(self.fps).replace('.', ',')}fps"
        self.frame_bytes = self.w * self.h * 4
        self.received = 0
        self.lock = threading.Lock()
        self.procs = []
        for c in codecs:
            suffix = "" if len(codecs) == 1 else "_" + c
            path = unique_path(folder, stem + suffix, CODECS[c]["ext"])
            path.touch()  # Namen sofort belegen, falls parallel exportiert wird
            proc = subprocess.Popen(ffmpeg_cmd(c, self.w, self.h, self.fps, path),
                                    stdin=subprocess.PIPE, stderr=subprocess.PIPE)
            self.procs.append((c, path, proc))

    def write(self, data):
        if len(data) != self.frame_bytes:
            raise ValueError(f"Bild hat {len(data)} statt {self.frame_bytes} Bytes")
        with self.lock:
            if self.received >= self.frames:
                raise ValueError("Mehr Bilder als angekündigt")
            for c, path, proc in self.procs:
                try:
                    proc.stdin.write(data)
                except BrokenPipeError:
                    raise RuntimeError(f"ffmpeg ({CODECS[c]['label']}) abgebrochen: " + self._err(proc))
            self.received += 1

    @staticmethod
    def _err(proc):
        try:
            proc.wait(timeout=5)
            return proc.stderr.read().decode("utf-8", "replace")[-600:]
        except Exception:
            return ""

    def finish(self):
        files, errors = [], []
        for c, path, proc in self.procs:
            try:
                proc.stdin.close()
            except OSError:
                pass
            rc = proc.wait()
            err = proc.stderr.read().decode("utf-8", "replace")[-600:]
            if rc == 0 and self.received == self.frames:
                files.append(str(path))
            else:
                errors.append(f"{CODECS[c]['label']}: {err or 'unvollständig'}")
                path.unlink(missing_ok=True)
        return files, errors

    def cancel(self):
        for _, path, proc in self.procs:
            proc.kill()
            proc.wait()
            path.unlink(missing_ok=True)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(WEB), **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length", "0"))
        return self.rfile.read(n) if n else b""

    def do_GET(self):
        if self.path.startswith("/api/diag"):
            return self._json(diag())
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        try:
            if u.path == "/api/export/start":
                spec = json.loads(self._body() or b"{}")
                job = ExportJob(spec)
                jid = uuid.uuid4().hex[:12]
                with JOBS_LOCK:
                    JOBS[jid] = job
                return self._json({"id": jid, "files": [str(p) for _, p, _ in job.procs]})
            m = re.fullmatch(r"/api/export/(\w+)/(frame|finish|cancel)", u.path)
            if m:
                with JOBS_LOCK:
                    job = JOBS.get(m.group(1))
                if not job:
                    return self._json({"error": "Export nicht gefunden"}, 404)
                if m.group(2) == "frame":
                    job.write(self._body())
                    return self._json({"received": job.received})
                with JOBS_LOCK:
                    JOBS.pop(m.group(1), None)
                if m.group(2) == "cancel":
                    job.cancel()
                    return self._json({"ok": True})
                files, errors = job.finish()
                return self._json({"files": files, "errors": errors}, 200 if not errors else 500)
            if u.path == "/api/still":
                q = parse_qs(u.query)
                data = self._body()
                if not data.startswith(b"\x89PNG"):
                    raise ValueError("Kein PNG")
                OUT_DIR.mkdir(parents=True, exist_ok=True)
                path = unique_path(OUT_DIR, safe_name(q.get("name", ["standbild"])[0]), ".png")
                path.write_bytes(data)
                return self._json({"file": str(path)})
            if u.path == "/api/reveal":
                OUT_DIR.mkdir(parents=True, exist_ok=True)
                opener = {"darwin": ["open"], "win32": ["explorer"]}.get(sys.platform, ["xdg-open"])
                subprocess.Popen(opener + [str(OUT_DIR)])
                return self._json({"ok": True})
        except (ValueError, KeyError, json.JSONDecodeError) as e:
            return self._json({"error": str(e)}, 400)
        except RuntimeError as e:
            return self._json({"error": str(e)}, 500)
        self._json({"error": "unbekannt"}, 404)


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://127.0.0.1:{PORT}/"
    print(f"LZ Loops {VERSION} läuft: {url}  (Ausgabe: {OUT_DIR})")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
