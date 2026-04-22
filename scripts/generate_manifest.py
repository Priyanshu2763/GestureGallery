#!/usr/bin/env python3
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
LOVE = ROOT / "love"
FULL = LOVE / "full"
THUMBS = LOVE / "thumbs"
MANIFEST = LOVE / "manifest.json"
ALLOWED = {".jpg", ".jpeg", ".png", ".webp", ".avif"}


def to_web_path(path: Path) -> str:
    return str(path.relative_to(ROOT)).replace("\\", "/")


def build_manifest():
    items = []
    for full_file in sorted(FULL.iterdir()):
        if not full_file.is_file():
            continue
        if full_file.suffix.lower() not in ALLOWED:
            continue
        stem = full_file.stem
        thumb_match = None
        for ext in ALLOWED:
            candidate = THUMBS / f"{stem}{ext}"
            if candidate.exists():
                thumb_match = candidate
                break

        items.append(
            {
                "id": stem,
                "thumb": to_web_path(thumb_match if thumb_match else full_file),
                "full": to_web_path(full_file),
            }
        )
    return items


def main():
    LOVE.mkdir(exist_ok=True)
    FULL.mkdir(exist_ok=True)
    THUMBS.mkdir(exist_ok=True)
    items = build_manifest()
    payload = {"images": items}
    MANIFEST.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(items)} items to {MANIFEST}")


if __name__ == "__main__":
    main()
