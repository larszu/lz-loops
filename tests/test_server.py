import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402


class Helfer(unittest.TestCase):
    def test_nie_ueberschreiben(self):
        with tempfile.TemporaryDirectory() as d:
            a = server.unique_path(d, "loop", ".mov")
            a.touch()
            b = server.unique_path(d, "loop", ".mov")
            self.assertEqual(a.name, "loop_001.mov")
            self.assertEqual(b.name, "loop_002.mov")

    def test_fps(self):
        self.assertEqual(server.fps_arg(29.97), "30000/1001")
        self.assertEqual(server.fps_arg(23.976), "24000/1001")
        self.assertEqual(server.fps_arg(25), "25")

    def test_name(self):
        self.assertEqual(server.safe_name("Großer Gott / Advent"), "Großer_Gott__Advent")
        self.assertEqual(server.safe_name("../.."), "loop")


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg fehlt")
class Export(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = tempfile.mkdtemp()
        server.OUT_DIR = Path(cls.out)
        cls.srv = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.base = f"http://127.0.0.1:{cls.srv.server_address[1]}"
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        shutil.rmtree(cls.out, ignore_errors=True)

    def post(self, path, body, raw=False):
        data = body if raw else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, data=data, method="POST")
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_h264_export(self):
        self.export_codecs(["h264"])

    def test_alle_verfuegbaren_formate(self):
        enc = server.encoders()
        codecs = [k for k, c in server.CODECS.items() if c["encoder"] in enc]
        self.export_codecs(codecs)

    def export_codecs(self, codecs):
        w, h, n = 64, 36, 5
        st, job = self.post("/api/export/start", {"name": "Test", "width": w, "height": h, "fps": 25, "frames": n, "codecs": codecs})
        self.assertEqual(st, 200, job)
        for i in range(n):
            st, _ = self.post(f"/api/export/{job['id']}/frame", bytes([i * 40 % 256]) * (w * h * 4), raw=True)
            self.assertEqual(st, 200)
        st, res = self.post(f"/api/export/{job['id']}/finish", {})
        self.assertEqual(st, 200, res)
        self.assertEqual(len(res["files"]), len(codecs))
        for f in res["files"]:
            self.assertTrue(os.path.getsize(f) > 0, f)

    def test_falsche_bildgroesse(self):
        st, job = self.post("/api/export/start", {"name": "x", "width": 64, "height": 36, "fps": 25, "frames": 2, "codecs": ["h264"]})
        st, err = self.post(f"/api/export/{job['id']}/frame", b"\0" * 10, raw=True)
        self.assertEqual(st, 400)
        self.post(f"/api/export/{job['id']}/cancel", {})

    def test_unvollstaendig_wird_verworfen(self):
        st, job = self.post("/api/export/start", {"name": "kurz", "width": 64, "height": 36, "fps": 25, "frames": 3, "codecs": ["h264"]})
        self.post(f"/api/export/{job['id']}/frame", b"\0" * (64 * 36 * 4), raw=True)
        st, res = self.post(f"/api/export/{job['id']}/finish", {})
        self.assertEqual(st, 500)
        self.assertFalse(any(Path(self.out).glob("kurz*")))

    def test_ungerade_groesse_abgelehnt(self):
        st, err = self.post("/api/export/start", {"name": "x", "width": 65, "height": 36, "fps": 25, "frames": 2, "codecs": ["h264"]})
        self.assertEqual(st, 400)
        self.assertIn("teilbar", err["error"])


if __name__ == "__main__":
    unittest.main()
