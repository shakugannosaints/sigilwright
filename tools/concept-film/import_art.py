"""Refresh the film's bundled artwork from a complete Sigilwright checkout."""

from pathlib import Path
import re
import shutil
import xml.etree.ElementTree as ET

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSETS = HERE / "assets"
NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", NS)


def wordmark():
    font_dir = ROOT / "src/ui/styles/fonts"
    root = ET.Element("svg", xmlns=NS, width="610", height="204", viewBox="0 0 610 204")
    credits = []
    for face, text, weight, size, spacing, x, baseline in [
        ("NotoSerifSC", "法阵工学", 560, 127, 15, 0, 121),
        ("Cormorant", "SIGILWRIGHT", 540, 47, 9, 4, 196),
    ]:
        font = TTFont(font_dir / f"{face}.subset.woff2")
        glyphs = font.getGlyphSet(location={"wght": weight})
        scale = size / font["head"].unitsPerEm
        for char in text:
            glyph = glyphs[font.getBestCmap()[ord(char)]]
            pen = SVGPathPen(glyphs)
            glyph.draw(pen)
            ET.SubElement(
                root,
                "path",
                d=pen.getCommands(),
                fill="#fff3d9",
                transform=f"translate({x:.4f} {baseline}) scale({scale} {-scale})",
            )
            x += glyph.width * scale + spacing
        credits.append(font["name"].getDebugName(0))
    ET.ElementTree(root).write(ASSETS / "wordmark.svg", encoding="utf-8")
    ofl = (ROOT / "public/licenses/Saira-OFL.txt").read_text("utf-8")
    ofl = ofl[ofl.index("This Font Software") :]
    (ASSETS / "FONT-LICENSE.txt").write_text("\n\n".join(credits) + "\n\n" + ofl, "utf-8")


def native_layers():
    wind = ROOT / "docs/designs/2026-10-09-early-wind"
    fire = ROOT / "docs/designs/2026-10-05-max-p"
    for src, dest in [(wind, "wind"), (fire, "fire")]:
        shutil.copyfile(src / "design.json", ASSETS / f"{dest}.json")
    source = ET.parse(fire / "preview.svg")
    ring = next(e for e in source.iter() if e.get("class") == "ins-ring")
    ring.attrib.pop("transform")  # The game's y-up parent and this y-flip cancel.
    # Use portable local stroke widths. A few glyphs have a local scale of .004.
    for el in ring.iter():
        if "stroke-width" not in el.attrib:
            continue
        transform = re.search(r"scale\(([^ )]+)", el.get("transform", ""))
        scale = float(transform[1]) if transform else 1
        el.set("stroke", "#ffe9a8")
        el.set("stroke-width", str(0.0033 / scale))
        el.attrib.pop("vector-effect", None)
    wrapper = ET.Element(f"{{{NS}}}svg", width="1000", height="1000", viewBox="-1.2 -1.2 2.4 2.4")
    wrapper.append(ring)
    ET.ElementTree(wrapper).write(ASSETS / "inscription.svg", encoding="utf-8")

    emblem = ET.parse(ROOT / "assets/share/qq-group-avatar-title-transparent.svg").getroot()
    styles = {"em-ward": 3.15, "em-line": 2.9, "em-fine": 2.35, "em-tick": 1.8, "em-node": 2.2}
    emblem.set("width", "400")
    emblem.set("height", "400")
    emblem.remove(next(e for e in emblem if e.tag.endswith("style")))
    for el in emblem.iter():
        for name in el.get("class", "").split():
            if name in styles:
                el.attrib.update(
                    {
                        "stroke": "#e8c47a",
                        "fill": "none",
                        "stroke-width": str(styles[name]),
                        "stroke-linecap": "round",
                        "stroke-linejoin": "round",
                    }
                )
    ET.ElementTree(emblem).write(ASSETS / "emblem.svg", encoding="utf-8")


if __name__ == "__main__":
    native_layers()
    wordmark()
