"""Edit decisions on a 60 fps timeline. One beat is 24 frames at 150 BPM."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Shot:
    name: str
    frames: int
    plates: tuple[str, ...]
    source_in: float
    source_out: float

    def source_time(self, progress):
        return self.source_in + progress * (self.source_out - self.source_in)


SKINS = ("default", "brass", "blueprint", "obsidian")
SHOTS = (
    Shot("overture", 48, ("rosette",), 0.35, 1.15),
    Shot("triangle", 72, ("draw",), 0.02, 1.54),
    Shot("circle", 72, ("draw",), 2.28, 3.75),
    Shot("save", 24, ("draw",), 3.85, 4.36),
    Shot("place", 96, ("place",), 0.23, 2.04),
    Shot("wire", 96, ("wire",), 0.20, 2.24),
    Shot("yield", 48, ("wire",), 2.40, 5.65),
    Shot("ink", 48, ("upgrade",), 0.78, 1.92),
    Shot("petals", 72, ("symmetry",), 0.44, 2.02),
    Shot("points", 72, ("symmetry",), 2.80, 4.30),
    Shot("routing", 120, ("network",), 0.24, 2.95),
    Shot("ley", 144, ("ley",), 0, 3.04),
    Shot("ley-lock", 48, ("ley",), 3.04, 4.52),
    Shot("stars", 144, ("stars",), 0, 3.08),
    Shot("pigment", 144, ("paint",), 0.02, 3.14),
    Shot("quartet", 192, tuple("facet-" + s for s in SKINS), 0, 2.08),
    Shot("socket", 96, ("nest",), 0.02, 0.90),
    Shot("stamp", 96, ("nest",), 0.90, 1.88),
    Shot("orrery", 144, ("nest",), 1.90, 4.88),
    Shot("title", 144, ("title", "nest"), 0.26, 2.64),
)

FRAMES = sum(shot.frames for shot in SHOTS)
