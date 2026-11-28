"""Foley referenced to the recorded gestures and the first visible frame of each cue."""

import json
import wave
from pathlib import Path

import numpy as np

from instruments import RATE, TAU, add, bus, grain, time
from timeline import SHOTS


def tap(rng, frequency, hardness=0.6):
    length = 0.22
    t = time(length)
    p = TAU * frequency * t
    body = np.sin(p) * np.exp(-43 * t) + 0.50 * np.sin(p * 2.71) * np.exp(-73 * t)
    attack = grain(rng, length, 600, 2300 + 3100 * hardness) * np.exp(-205 * t)
    return (body + hardness * attack) * np.minimum(t * 1200, 1) * np.minimum((length - t) * 90, 1)


def trace(track, rng, at, length, f0, f1, level, left, right):
    # A moving edge rubbing a rim; low motion stays below the native glass harmonics.
    t = time(length)
    p = t / length
    phase = TAU * (f0 * t + (f1 - f0) * t * p / 2)
    texture = grain(rng, length, min(f0, f1), 5 * max(f0, f1))
    edge = np.sin(np.pi * p) ** 1.6 * (0.48 * texture + 0.26 * np.sin(phase) + 0.11 * np.sin(2.06 * phase))
    add(track, at, edge, level, left + (right - left) * p)


def pen_strokes(track, rng, positions, origin, start_frame):
    # positions has one [x,y,held] entry per edited frame, including contiguous cuts.
    held = positions[:, 2].astype(bool)
    changes = np.diff(np.r_[False, held, False].astype(int))
    for lo, hi in zip(np.flatnonzero(changes == 1), np.flatnonzero(changes == -1)):
        pos = positions[lo:hi, :2]
        travel = np.linalg.norm(np.diff(pos, axis=0), axis=1)
        if travel.sum() < 5 or len(travel) < 3:
            continue
        length = len(pos) / 60
        t = time(length)
        frames = np.arange(len(pos)) / 60
        # Three exposures of smoothing remove the recorder's 0.1 CSS px rounding.
        speed = np.convolve(np.pad(travel * 60, (1, 2), mode="edge"), [0.25, 0.5, 0.25], "valid")
        motion = np.clip(np.interp(t, frames, speed) / 260, 0, 2.2)
        pan = np.clip((np.interp(t, frames, pos[:, 0]) - origin[0]) / 440 - 0.08, -0.75, 0.75)
        angle = TAU * np.cumsum(44 + 89 * np.sqrt(motion)) / RATE
        fiber = grain(rng, length, 640, 3750) + 0.19 * grain(rng, length, 2400, 8400)
        tooth = 0.76 + 0.17 * np.sin(angle) + 0.09 * np.sin(1.53 * angle + 0.8)
        drag = np.minimum(1, t / 0.021) * np.minimum(1, (length - t) / 0.045)
        contact = fiber * tooth * np.tanh(motion**0.55) * drag
        at = (start_frame + lo) / 60
        add(track, at, contact, 0.13, pan)
        add(track, at, tap(rng, 410, 0.32), 0.135, pan[0])


def ink(rng, material):
    # Body of a droplet and the short ceramic edge of the filled cell.
    pitch, rise, decay, top = {
        "fire": (357, 430, 20, 4400),
        "water": (275, 555, 16, 3400),
        "earth": (188, 230, 27, 2100),
        "wind": (464, 330, 23, 5400),
    }[material]
    length = 0.34
    t = time(length)
    p = TAU * (pitch * t + rise * (t - 0.026 * (1 - np.exp(-t / 0.026))))
    drop = (np.sin(p) + 0.22 * np.sin(1.96 * p)) * np.exp(-decay * t)
    lip = 0.42 * grain(rng, length, 680, top) * np.exp(-92 * t)
    return (drop + lip) * np.minimum(1, t * 580) * np.minimum(1, (length - t) * 35)


def socket_landing(track, rng, at):
    length = 1.32
    t = time(length)
    # Start with a wooden seat, settle into a centered low D with an audible second harmonic.
    p = TAU * (36.71 * t + 2.7 * (1 - np.exp(-25 * t)))
    body = np.sin(p) + 0.47 * np.sin(2 * p) * np.exp(-2.6 * t) + 0.27 * np.sin(3 * p) * np.exp(-6 * t)
    add(track, at, body * (1 - np.exp(-900 * t)) * np.exp(-4.2 * t) * np.minimum(1, (length - t) * 20), 0.88)
    add(track, at, tap(rng, 158, 0.85), 0.42)
    for pair, (f, spread) in enumerate([(293.66, 0.16), (440.0, 0.77), (659.26, 0.77)]):
        when = at + pair * 2 / 60
        for side in (-1, 1):
            # The two opposite bezels strike together, with slightly different overtones.
            p = TAU * f * (1 + side * 0.0022) * t
            metal = (
                np.sin(p) * np.exp(-4.3 * t)
                + 0.39 * np.sin(2.71 * p) * np.exp(-11 * t)
                + 0.27 * np.sin(4.12 * p) * np.exp(-22 * t)
            )
            env = (1 - np.exp(-850 * t)) * np.minimum(1, (length - t) * 22)
            add(track, when, env * metal, 0.095 - pair * 0.012, side * spread)
            add(track, when, tap(rng, f * 0.77, 0.8), 0.073, side * spread)


def voices():
    result = {}
    for name in ("connect", "resonate-six", "star"):
        path = Path(__file__).resolve().parent / "assets/audio" / (name + ".wav")
        with wave.open(str(path), "rb") as wav:
            assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) == (2, 2, RATE)
            result[name] = np.frombuffer(wav.readframes(wav.getnframes()), "<i2").reshape(-1, 2) / 32768
    return result


def make_foley(plates):
    fx = bus()
    rng = np.random.default_rng(81731)
    native = voices()
    groups = {}
    starts = {}
    frame = 0
    for shot in SHOTS:
        starts[shot.name] = frame / 60
        groups.setdefault(shot.plates[0], []).append((frame, shot))
        frame += shot.frames
    for name, exposures in groups.items():
        data = json.loads((plates / (name + ".json")).read_text(encoding="utf-8"))
        fps = data["fps"]
        anchors = data["anchors"]
        cues = data.get("cues", {})
        events = data["events"]
        ups = [e for e in events if e["action"] == "up"]

        def when(raw):
            for first, shot in exposures:
                if shot.source_in <= raw / fps < shot.source_out:
                    return (first + shot.event_frame(raw / fps)) / 60
            raise ValueError(f"{name} frame {raw} outside its edit")

        if name in ("nib", "linkage", "frame", "petalwork", "facet-default", "nest"):
            xy = np.asarray(data["pointer"])
            parts = []
            for first, shot in exposures:
                src = fps * shot.source_time(np.arange(shot.frames) / shot.frames)
                coords = [np.interp(src, np.arange(len(xy)), xy[:, axis]) for axis in (0, 1)]
                parts.append(np.column_stack([*coords, xy[np.floor(src + 1e-7).astype(int), 2]]))
            pen_strokes(fx, rng, np.concatenate(parts), anchors["origin"], exposures[0][0])

        if name in ("nib", "compass", "frame", "linkage"):
            pitches = {
                "triangle": 321,
                "outer": 610,
                "inner": 820,
                "mirror": 405,
                "hex": 290,
                "bezel": 415,
                "hub": 670,
                "collar": 555,
                "stretched": 363,
            }
            for cue, raw in cues.items():
                at = when(raw)
                add(fx, at, tap(rng, pitches[cue]), 0.215 if cue in ("triangle", "hex") else 0.16)
                if cue in ("outer", "inner", "mirror"):
                    left, right = (-0.63, 0.64) if cue != "inner" else (0.54, -0.43)
                    length = 0.28 if cue == "mirror" else 0.16
                    trace(fx, rng, at, length, 270, pitches[cue], 0.085, left, right)
        elif name in ("petalwork", "facet-default"):
            for cue in (("petals", "eyes") if name == "petalwork" else ("sixPoints",)):
                at = when(cues[cue])
                add(fx, at, tap(rng, 385, 0.50), 0.13)
                if cue != "eyes":
                    add(fx, at, native["resonate-six"], 2.9 if cue == "petals" else 2.45)
                else:
                    add(fx, at, ink(rng, "wind"), 0.16, -0.18)
        elif name == "lacquer":
            for i, (target, material) in enumerate(zip(anchors["targets"], anchors["colors"])):
                release = next(e for e in ups if e["frame"] >= cues["face" + str(i)])
                pan = np.clip((target[0] - anchors["origin"][0]) / 320, -0.74, 0.74)
                add(fx, when(release["frame"]), ink(rng, material), 0.31 if i == 8 else 0.24, pan)
        elif name == "enamel":
            for cue, material in (("ring", "water"), ("spine", "fire")):
                add(fx, when(cues[cue]), ink(rng, material), 0.21, 0.44 if cue == "ring" else -0.12)
        elif name == "circuit":
            at = when(cues["connect"])
            add(fx, at, tap(rng, 213, 0.9), 0.25, 0.40)
            add(fx, at, native["connect"], 18, 0.40)
            trace(fx, rng, at + 0.035, 0.37, 188, 610, 0.107, -0.46, 0.48)
        elif name == "ley":
            for i, event in enumerate(ups):
                at = when(event["frame"])
                pan = np.clip((event["pos"][0] - anchors["home"][0]) / 355, -0.75, 0.75)
                add(fx, at, tap(rng, 258 + 50 * i, 0.58), 0.18, pan)
                if i:
                    add(fx, at, native["connect"], 10.5, pan)
        elif name == "stars":
            shot = exposures[0][1]
            for i, event in enumerate(e for e in ups if e["frame"] / fps < shot.source_out):
                pan = np.clip((event["pos"][0] - 736) / 255, -0.7, 0.7)
                add(fx, when(event["frame"]), native["star"], (1.5, 0.95, 1.03, 1.35)[i], pan)
        elif name == "nest":
            impact = when(ups[0]["frame"])
            trace(fx, rng, impact - 0.61, 0.50, 137, 477, 0.11, 0.55, 0)
            socket_landing(fx, rng, impact)

    # Optical transitions share the materials already on screen.
    for name, length, f0, f1, level, left, right in [
        ("wash", 0.37, 270, 970, 0.112, -0.59, 0.51),
        ("quartet", 0.42, 440, 240, 0.072, -0.76, 0.71),
        ("ley", 0.32, 682, 240, 0.092, 0.65, -0.61),
        ("socket", 0.44, 466, 111, 0.115, 0.50, 0),
    ]:
        trace(fx, rng, starts[name] - length * 0.27, length, f0, f1, level, left, right)
    return fx, impact
