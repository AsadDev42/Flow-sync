"""Build bundled reaction data from Emojibase 18.0.0 English compact.json.

Usage: python scripts/generate-emoji-catalog.py /path/to/en/compact.json
Download the pinned package using npm pack emojibase-data@18.0.0.
"""
import json
import sys
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit(__doc__)
source = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
root = Path(__file__).resolve().parents[1] / "src/components/chat/emoji-data"
groups = {0, 1, 3, 4, 5, 6, 7, 8, 9}

def write(name, rows):
    result = json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n"
    (root / name).write_text(result, encoding="utf-8")

base, variants = [], []
for row in sorted(source, key=lambda row: row.get("order", 0)):
    if row.get("group") not in groups:
        # Regional indicators, hair and skin components are not standalone
        # emoji reactions. Their full flag/person sequences remain included.
        continue
    emoji = row["unicode"]
    base.append([emoji, row["label"], row["group"], " ".join(row.get("tags", []))])
    if row.get("skins"):
        variants.append([emoji, [
            [skin["unicode"], skin["label"].split(": ", 1)[-1]] for skin in row["skins"]
        ]])

assert len(base) >= 1900 and len(variants) >= 300
assert len({row[0] for row in base}) == len(base)
write("catalog.json", base)
write("variants.json", variants)
