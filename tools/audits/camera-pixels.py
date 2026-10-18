"""Compare completed native camera captures; requires the existing Pillow runtime."""
import hashlib
import json
import math
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageStat

root, output = map(Path, sys.argv[1:3])
rows = []
for scene in ("nested", "pan"):
    paths = [root / f"capture-final-{variant}-{scene}.png" for variant in ("baseline", "candidate")]
    meta = []
    for variant in ("baseline", "candidate"):
        text = (root / f"capture-final-{variant}-{scene}.txt").read_text(encoding="utf-8")
        meta.append(json.loads(text.split("### Result\n")[1].split("\n### Ran Playwright code")[0]))
    if any(abs(meta[0]["view"][k] - meta[1]["view"][k]) > 1e-9 for k in ("zoom", "px", "py")):
        raise RuntimeError(f"Camera poses diverged before pixel comparison: {scene}")
    images = [Image.open(p).convert("RGB") for p in paths]
    if images[0].size != images[1].size:
        raise RuntimeError(f"Capture dimensions diverged: {scene}")
    diff = ImageChops.difference(*images)
    stats = ImageStat.Stat(diff)
    row = {"scene": scene, "size": images[0].size,
           "inkPixels": [sum(max(p) > 50 for p in im.get_flattened_data()) for im in images],
           "mae": sum(stats.mean) / 3, "rms": math.sqrt(sum(v * v for v in stats.rms) / 3),
           "max": max(hi for lo, hi in diff.getextrema()),
           "changedPixels": sum(any(v for v in p) for p in diff.get_flattened_data()),
           "changedOver8": sum(any(v > 8 for v in p) for p in diff.get_flattened_data()),
           "sha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}}
    rows.append(row)
    if min(row["inkPixels"]) < 1000 or row["rms"] > .05 or row["max"] > 8 or row["changedOver8"]:
        raise RuntimeError(json.dumps(row))
output.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
print(json.dumps(rows))
