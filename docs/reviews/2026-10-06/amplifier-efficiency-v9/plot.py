"""Plot recorded III-VI funding peaks, using separate currency configurations."""
from pathlib import Path
from decimal import Decimal
import json
import sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

root = Path(__file__).parent
runs = json.loads((root / "metrics.json").read_text(encoding="utf-8"))["runs"]
plt.rcParams.update({"font.size": 9, "text.color": "#dce4f4", "axes.labelcolor": "#dce4f4",
                     "xtick.color": "#aab6cf", "ytick.color": "#aab6cf", "axes.edgecolor": "#53637f"})
fig, axes = plt.subplots(3, 3, figsize=(12, 8), facecolor="#0b1125", constrained_layout=True)
for row, name in enumerate(["ordinary", "skilled", "dense"]):
    for col, currency in enumerate(["mana", "insight", "aether"]):
        ax = axes[row, col]
        ax.set_facecolor("#111a31")
        for side, color, label in [("before", "#80a9de", "v8"), ("after", "#e6c36b", "v9")]:
            run = next(r for r in runs if r["name"] == name and r["side"] == side)
            pts = [(p["t"] / 3600, float(Decimal(p["rates"][currency]).log10())) for p in run["growth"]
                   if Decimal(p["rates"][currency]) > 0]
            ax.plot(*zip(*pts), "o-", color=color, markersize=3, linewidth=1.5, label=label)
        ax.set_title(f"{name} / {currency}")
        ax.set_xlabel("Economy time from new save (hours)")
        ax.set_ylabel("log10(resource / second)")
        ax.grid(alpha=.15)
        ax.legend(facecolor="#111a31", edgecolor="#53637f")
fig.suptitle("III-VI checkpoint funding peaks (currencies use separate configurations)")
fig.savefig(root / "growth.svg", facecolor=fig.get_facecolor())
svg = root / "growth.svg"
svg.write_text("\n".join(line.rstrip() for line in svg.read_text(encoding="utf-8").splitlines()) + "\n", encoding="utf-8")
if len(sys.argv) > 1:
    fig.savefig(sys.argv[1], facecolor=fig.get_facecolor(), dpi=130)
plt.close(fig)
