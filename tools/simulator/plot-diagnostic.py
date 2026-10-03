"""Plot archived diagnostics separately from full campaign acceptance."""
import gzip
import json
import sys
from decimal import Decimal, localcontext
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

source, destination = map(Path, sys.argv[1:3])
with gzip.open(source, "rt", encoding="utf-8") if source.suffix == ".gz" else source.open(encoding="utf-8") as stream:
    run = json.load(stream)

def logarithm(value):
    try:
        with localcontext() as context:
            context.prec = 30
            number = Decimal(str(value))
            return float(number.log10()) if number > 0 else float("nan")
    except Exception:
        # Layered Decimal representations stay in the archived data; this plot
        # must not turn an unrepresentable coordinate into a finite economy cap.
        return float("nan")

snapshots = run["snapshots"]
fig, axes = plt.subplots(3, 1, figsize=(12, 10), sharex=True)
colors = {"mana": "#bb7e26", "insight": "#3772a8", "aether": "#854bbb", "crown": "#a77925", "seal": "#40645c"}
for currency, color in colors.items():
    axes[0].plot([s["hours"] for s in snapshots], [logarithm(s["resources"].get(currency, 0)) for s in snapshots], label=currency, color=color)
for currency in ["mana", "insight", "aether"]:
    axes[1].plot([s["hours"] for s in snapshots], [logarithm(s["rates"].get(currency, 0)) for s in snapshots], label=currency, color=colors[currency])
for chapter in run["chapters"]:
    for axis in axes:
        axis.axvline(chapter["hours"], color="#999", alpha=.4, linewidth=.8)
    axes[2].text(chapter["hours"], 3.5, f"Chapter {chapter['ward']}", fontsize=9)
for index, (name, events, color) in enumerate([
    ("valuable purchase", run.get("valuablePurchases", []), "#bb7e26"),
    ("manual configuration", [r for r in run.get("configurations", []) if not r.get("automated")], "#3772a8"),
    ("new capability", run.get("capabilities", []), "#854bbb"),
]):
    axes[2].scatter([e["t"] / 3600 for e in events], [index] * len(events), s=8, alpha=.7, color=color, label=name)
axes[0].set_ylabel("log10 resources")
axes[1].set_ylabel("log10 delivered / second")
axes[2].set_yticks([0, 1, 2], ["purchase", "configuration", "capability"])
axes[2].set_ylim(-.5, 4)
axes[2].set_xlabel("Game hours (drawing is instantaneous)")
for axis in axes:
    axis.grid(alpha=.2)
    axis.legend(loc="upper left", fontsize=8)
fig.suptitle(f"Economy v3 diagnostic - {run['cohort']} - {run['termination']}\nPartial/source-drift results do not certify the complete campaign")
fig.tight_layout()
destination.parent.mkdir(parents=True, exist_ok=True)
fig.savefig(destination, dpi=150)
