"""Edit decisions on a 60 fps timeline. One beat is 24 frames at 150 BPM."""

from dataclasses import dataclass
import math


@dataclass(frozen=True)
class Shot:
    name: str
    frames: int
    plates: tuple[str, ...]
    source_in: float
    source_out: float

    def source_time(self, progress):
        return self.source_in + progress * (self.source_out - self.source_in)

    def event_frame(self, source_time):
        """First output frame whose native exposure shows this event."""
        return math.ceil(
            (source_time - self.source_in) * self.frames / (self.source_out - self.source_in) - 1e-8
        )


SKINS = ("default", "brass", "blueprint", "obsidian")
# The outgoing camera keeps running into these incoming shots, in native 60 fps frames.
OVERLAPS = {"wash": 21, "ley": 19, "stars": 11, "socket": 22}
SHOTS = (
    Shot("nib", 96, ("nib",), 0, 1.83),
    Shot("compass", 96, ("compass",), 0.10, 1.50),
    Shot("reflect", 48, ("compass",), 1.50, 2.28),
    Shot("linkage", 96, ("linkage",), 0, 1.67),
    Shot("hex", 72, ("frame",), 0, 1.06),
    Shot("hub", 48, ("frame",), 1.06, 2.82),
    Shot("petals", 120, ("petalwork",), 0, 2.00),
    Shot("eyes", 72, ("petalwork",), 2.00, 3.28),
    Shot("wash", 144, ("lacquer",), 0.13, 2.65),
    Shot("wash-more", 96, ("lacquer",), 2.65, 5.91),
    Shot("enamel", 96, ("enamel",), 0.02, 1.72),
    Shot("quartet", 192, tuple("facet-" + s for s in SKINS), 0, 2.08),
    Shot("circuit", 144, ("circuit", "rosette"), 0, 2.19),
    Shot("ley", 96, ("ley",), 0.02, 3.40),
    Shot("stars", 72, ("stars",), 0.02, 2.46),
    Shot("socket", 72, ("nest",), 0.02, 0.90),
    Shot("stamp", 96, ("nest",), 0.90, 134 / 60),
    Shot("orrery", 120, ("nest",), 134 / 60, 4.88),
    Shot("title", 144, ("title", "rosette", "nest"), 0.26, 2.64),
)

FRAMES = sum(shot.frames for shot in SHOTS)
