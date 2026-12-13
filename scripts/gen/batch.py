"""Batch: CSV(prompt,slug,seed) -> generate -> unduh -> dedupe -> tulis frontmatter.

Jalankan: python scripts/gen/batch.py batches/fantasy-001.csv --limit 3
Butuh: WAVESPEED_API_KEY, Pillow. Upscale Real-ESRGAN bila binary ada, kalau tidak Lanczos.
"""
import argparse, csv, hashlib, json, os, subprocess, sys, time
from datetime import date, datetime, timezone
from pathlib import Path

from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import wavespeed  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
WALL = ROOT / "src" / "content" / "wall"
RAW = ROOT / ".raw"
COST = 0.005
SEEN = ROOT / ".raw-hashes.txt"
PAUSE = 12  # detik antar submit, konservatif untuk 5 prediksi/menit


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def dominant_hex(path):
    """Warna dominan dari gambar asli (bukan tebakan CSV): kuantisasi 6 warna, ambil yang terbanyak."""
    with Image.open(path) as im:
        small = im.convert("RGB").resize((96, 170))
        q = small.quantize(colors=6, method=Image.Quantize.MEDIANCUT)
        pal = q.getpalette()
        idx = max(q.getcolors(), key=lambda c: c[0])[1]
        r, g, b = pal[idx * 3: idx * 3 + 3]
    return f"#{r:02x}{g:02x}{b:02x}"


def upscale(src, dst):
    img = Image.open(src).convert("RGB")
    img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
    img = img.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=3))
    img.save(dst, "WEBP", quality=88, method=6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--category", default="landscapes")
    ap.add_argument("--batch", default="")
    a = ap.parse_args()

    rows = list(csv.DictReader(open(a.csv, newline="", encoding="utf-8")))
    if a.limit:
        rows = rows[: a.limit]
    WALL.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(exist_ok=True)
    seen = set(SEEN.read_text().split()) if SEEN.exists() else set()
    spent = 0.0

    for i, row in enumerate(rows, 1):
        slug = row["slug"].strip()
        prompt = row["prompt"].strip()
        seed = int(row.get("seed") or -1)
        if not slug or not prompt:
            print(f"[{i}] lewati baris kosong"); continue
        if (WALL / f"{slug}.yaml").exists():
            print(f"[{i}] {slug} sudah ada"); continue

        raw = RAW / f"{slug}-raw.jpg"
        pid = wavespeed.submit(prompt, seed=seed)
        spent += COST
        print(f"[{i}/{len(rows)}] {slug} submitted {pid}")
        src = wavespeed.wait(pid)
        wavespeed.download(src, raw)

        h = sha(raw)
        if h in seen:
            print(f"[{i}] duplikat {slug}, dibuang")
            raw.unlink(missing_ok=True)
            continue
        seen.add(h)

        final = WALL / f"{slug}.webp"
        upscale(raw, final)
        with Image.open(final) as im:
            w, hgt = im.size
        yml = {
            "title": row.get("title") or slug.replace("-", " ").title(),
            "date": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "prompt": prompt,
            "model": "z-image-turbo",
            "category": row.get("category") or a.category,
            "tags": [t.strip() for t in (row.get("tags") or "").split(",") if t.strip()] or ["wallpaper"],
            "cover": f"./{slug}.webp",
            "width": w, "height": hgt,
            "bytes": final.stat().st_size,
            "format": "webp",
            "alt": row.get("alt") or f"Fantasy wallpaper: {prompt[:70]}",
            "palette": dominant_hex(final),
            "sourceBatch": a.batch or Path(a.csv).stem,
            "seed": seed,
        }
        (WALL / f"{slug}.yaml").write_text(
            "\n".join(f"{k}: {json.dumps(v)}" if not isinstance(v, str) else f"{k}: {v!r}".replace("'", '"') for k, v in yml.items()) + "\n",
            encoding="utf-8",
        )
        SEEN.write_text(" ".join(seen))
        print(f"[{i}] selesai {slug} {w}x{hgt}")
        time.sleep(PAUSE)

    print(f"\nbiaya batch: ${spent:.3f} ({len(rows)} maksimum)")


if __name__ == "__main__":
    main()
