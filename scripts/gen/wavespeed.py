"""Klien WaveSpeed Z-Image-Turbo.

Memakai binary curl lewat subprocess: via requests/http.client gateway sering menjawab
"Model not found" pada slot waktu tertentu, sementara curl lolos. Submit hanya diulang
bila respons itu (task belum dibuat, aman dari tagihan ganda).
"""
import json, os, shutil, subprocess, time

API = "https://api.wavespeed.ai/api/v3"
MODEL_PATH = "/wavespeed-ai/z-image/turbo"
KEY = os.environ.get("WAVESPEED_API_KEY", "")
CURL = shutil.which("curl") or "curl"
HEAD = ["-H", "Accept: application/json", "-H", "User-Agent: silkplate/1.0"]


def _curl(args):
    auth = ["-H", f"Authorization: Bearer {KEY}"]
    p = subprocess.run(
        [CURL, "-sS", "--max-time", "90", *auth, *HEAD, *args],
        capture_output=True, text=True, encoding="utf-8",
    )
    if p.returncode != 0:
        raise RuntimeError(f"curl gagal: {p.stderr[:200]}")
    return p.stdout


def _json(args):
    raw = _curl(args)
    try:
        out = json.loads(raw)
    except ValueError:
        raise RuntimeError(f"bukan JSON: {raw[:200]!r}")
    if out.get("code") not in (None, 200):
        raise RuntimeError(f"API {out.get('code')}: {out.get('message')}")
    return out


def submit(prompt, size="864*1536", seed=-1, fmt="jpeg", tries=8):
    if not KEY:
        raise SystemExit("WAVESPEED_API_KEY kosong")
    body = json.dumps({"prompt": prompt, "size": size, "seed": seed, "output_format": fmt})
    last = None
    for attempt in range(tries):
        try:
            out = _json(["-X", "POST", API + MODEL_PATH, "-H", "Content-Type: application/json", "-d", body])
        except RuntimeError as e:
            last = e
            if "Model not found" in str(e):
                time.sleep(min(30, 2 * 2 ** attempt))
                continue
            raise
        pid = (out.get("data") or {}).get("id")
        if not pid:
            raise RuntimeError(f"submit tanpa id: {out}")
        return pid
    raise last


def wait(pid, timeout=240):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            out = _json([f"{API}/predictions/{pid}/result"])
        except RuntimeError as e:
            msg = str(e)
            if "Prediction not found" in msg or ": 429" in msg or ": 5" in msg:
                time.sleep(5)
                continue
            raise
        d = out.get("data") or {}
        st = d.get("status")
        if st == "completed":
            return d["outputs"][0]
        if st in ("failed", "cancelled", "timeout", "deleted"):
            raise RuntimeError(f"{pid} {st}: {d.get('error')}")
        time.sleep(2)
    raise TimeoutError(pid)


def download(url, path):
    """Unduh segera: file provider hilang dalam 7 hari."""
    subprocess.run([CURL, "-sS", "--max-time", "120", "-o", path, url], check=True)
    return path
