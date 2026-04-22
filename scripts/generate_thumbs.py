#!/usr/bin/env python3
"""
Generate optimized thumbnails from love/full into love/thumbs.

Usage:
  python3 scripts/generate_thumbs.py
  python3 scripts/generate_thumbs.py --width 640 --quality 80
"""

from __future__ import annotations

import argparse
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError as exc:
    raise SystemExit(
        "Pillow is required. Install with: pip install Pillow"
    ) from exc


ROOT = Path(__file__).resolve().parent.parent
FULL_DIR = ROOT / "love" / "full"
THUMB_DIR = ROOT / "love" / "thumbs"
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".avif"}

try:
    RESAMPLE_LANCZOS = Image.Resampling.LANCZOS
except AttributeError:
    RESAMPLE_LANCZOS = Image.LANCZOS


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate gallery thumbnails.")
    parser.add_argument("--width", type=int, default=640, help="Thumbnail width in pixels (default: 640)")
    parser.add_argument("--height", type=int, default=440, help="Thumbnail height in pixels (default: 440)")
    parser.add_argument("--quality", type=int, default=82, help="Compression quality 1-100 (default: 82)")
    parser.add_argument(
        "--format",
        default="webp",
        choices=["webp", "jpeg", "png"],
        help="Thumbnail output format (default: webp)",
    )
    return parser.parse_args()


def output_extension(fmt: str) -> str:
    return ".jpg" if fmt == "jpeg" else f".{fmt}"


def save_thumb(source: Path, target: Path, width: int, height: int, quality: int, fmt: str) -> None:
    with Image.open(source) as img:
        normalized = ImageOps.exif_transpose(img).convert("RGB")
        thumb = ImageOps.fit(normalized, (width, height), method=RESAMPLE_LANCZOS)
        save_kwargs = {}
        if fmt in {"webp", "jpeg"}:
            save_kwargs["quality"] = quality
            save_kwargs["optimize"] = True
        thumb.save(target, format=fmt.upper(), **save_kwargs)


def main() -> None:
    args = parse_args()
    FULL_DIR.mkdir(parents=True, exist_ok=True)
    THUMB_DIR.mkdir(parents=True, exist_ok=True)
    out_ext = output_extension(args.format)

    generated = 0
    for src in sorted(FULL_DIR.iterdir()):
        if not src.is_file() or src.suffix.lower() not in ALLOWED_EXTS:
            continue
        dst = THUMB_DIR / f"{src.stem}{out_ext}"
        save_thumb(src, dst, args.width, args.height, args.quality, args.format)
        generated += 1

    print(f"Generated {generated} thumbnails in {THUMB_DIR}")


if __name__ == "__main__":
    main()
