"""150 BPM original score, with spatial Foley at the edited input times."""

import argparse
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from timeline import SHOTS, FRAMES

RATE = 48_000
BEAT = 0.4


def write_score(plates: Path, target: Path):
    mix = np.zeros((FRAMES * RATE // 60, 2), dtype=np.float32)
    rng = np.random.default_rng(3209)

    def put(start, signal, pan=0):
        index = round(start * RATE)
        n = min(len(signal), len(mix) - index)
        if n > 0:
            angle = (pan + 1) * np.pi / 4
            mix[index : index + n] += signal[:n, None] * np.array([np.cos(angle), np.sin(angle)])

    def times(length):
        return np.arange(round(length * RATE)) / RATE

    def note(at, midi, level, length=0.7, pan=0, strike=1):
        t = times(length)
        hz = 440 * 2 ** ((midi - 69) / 12)
        rad = 2 * np.pi * hz * t
        attack = 1 - np.exp(-t * 335)
        body = np.sin(rad + strike * 0.28 * np.sin(2.01 * rad) * np.exp(-12 * t))
        tine = 0.39 * np.sin(2.98 * rad) * np.exp(-12 * t) + 0.20 * np.sin(5.06 * rad) * np.exp(-28 * t)
        env = attack * np.exp(-4.9 * t / length) * np.minimum(1, (length - t) * 60)
        put(at, level * (body + tine) * env, pan)

    def swish(at, length, level, pan):
        t = times(length)
        noise = rng.normal(size=t.shape)
        grit = np.convolve(noise, np.ones(5) / 5, "same") - np.convolve(noise, np.ones(27) / 27, "same")
        motion = np.sin(np.pi * t / length) ** 1.8
        put(at, level * motion * (grit + 0.18 * np.sin(2 * np.pi * (1110 * t + 410 * t * t))), pan)

    def travel(at, length, level, left, right, base):
        # One pitched sliver of metal moves across the two loudspeakers.
        t = times(length)
        p = t / length
        grit = rng.normal(size=t.shape)
        grit = np.convolve(grit, [0.28, 0.37, 0, -0.37, -0.28], "same")
        phase = 2 * np.pi * base * (t + t * t / length)
        body = 0.37 * np.sin(phase) + 0.17 * np.sin(2.03 * phase) + 0.48 * grit
        env = np.sin(np.pi * p) ** 1.35
        put(at, level * env * body * np.cos(p * np.pi / 2), left)
        put(at, level * env * body * np.sin(p * np.pi / 2), right)

    def pen(at, length, pan):
        t = times(length)
        grain = rng.normal(size=t.shape)
        fiber = np.convolve(grain, [0.32, 0.38, 0, -0.38, -0.32], "same")
        drag = np.sin(np.pi * t / length) ** 0.65
        grain_rate = 87 * t + 34 * t * t / length
        texture = 0.44 + 0.14 * np.sin(2 * np.pi * grain_rate)
        put(at, 0.14 * drag * texture * fiber, pan)

    def kick(at, level):
        t = times(0.29)
        put(
            at,
            level
            * (1 - np.exp(-t * 800))
            * np.exp(-14 * t)
            * np.sin(2 * np.pi * (48 * t + 2.1 * (1 - np.exp(-33 * t)))),
        )

    def tick(at, level, pan, snare=False):
        t = times(0.16 if snare else 0.063)
        noise = rng.normal(size=t.shape)
        high = np.diff(noise, prepend=0) * 0.35
        shell = 0.37 * np.sin(2 * np.pi * (182 if snare else 1490) * t) * np.exp(-44 * t)
        put(at, level * np.exp(-t * (33 if snare else 90)) * (high + shell), pan)

    def bass(at, midi, level, length):
        t = times(length)
        phase = 2 * np.pi * 440 * 2 ** ((midi - 69) / 12) * t
        body = (
            np.sin(phase)
            + 0.27 * np.sin(2 * phase) * np.exp(-6 * t)
            + 0.14 * np.sin(3 * phase) * np.exp(-11 * t)
        )
        put(
            at,
            level
            * np.tanh(1.65 * body)
            * (1 - np.exp(-110 * t))
            * np.exp(-3 * t / length)
            * np.minimum(1, (length - t) * 52),
        )

    def bell(at, midi, level, pan, length=1.6):
        t = times(length)
        phase = 2 * np.pi * 440 * 2 ** ((midi - 69) / 12) * t
        tone = sum(
            v * np.sin(h * phase) * np.exp(-d * t)
            for v, h, d in [(1, 1, 3), (0.38, 2.004, 4), (0.20, 2.71, 6), (0.18, 4.09, 7)]
        )
        put(at, level * tone * (1 - np.exp(-190 * t)) * np.minimum(1, (length - t) * 24), pan)

    roots = [38, 38, 41, 36, 38, 38, 41, 43, 38, 36, 41, 43, 38, 41, 36, 38, 38, 34, 38, 38]
    for bar, root in enumerate(roots):
        at = bar * 4 * BEAT
        if bar >= 18:
            continue
        # Leave room for the opening pen, the changing enamel and the first socket.
        light = bar in (0, 2, 9, 15)
        accents = [0] if light else ([0, 1.75, 2.5] if bar % 2 else [0, 2, 3.5])
        if bar == 16:
            accents = [0, 1.25, 2.5, 3.25]
        for j, beat in enumerate(accents):
            kick(at + beat * BEAT, 0.56 if not j else 0.35)
            bass(at + beat * BEAT + 0.025, root, 0.30 if not j else 0.20, 0.47 if not j else 0.27)
        if not light:
            for beat in (1, 3):
                tick(at + beat * BEAT, 0.31, 0.05, True)
                tick(at + beat * BEAT + 0.014, 0.12, -0.22, True)
            for i in range(8):
                tick(at + i * 0.2 + (0.012 if i % 2 else 0), 0.115 if i % 2 else 0.055, (-1) ** i * 0.55)
            if bar in (4, 7, 12, 14):
                for j in range(3):
                    tick(at + 1.43 + j * 0.052, 0.075 * (1 + j / 2), 0.34)
        for i, (beat, interval) in enumerate(((0, 19), (0.75, 26), (2.25, 22), (3.5, 17))):
            if (light or bar < 2) and i % 2:
                continue
            if bar == 17 and beat > 2:
                continue
            pan = (-1) ** i * 0.42
            note(at + beat * BEAT, root + interval, 0.105, 0.56, pan, 1.65)
            note(at + (beat + 0.375) * BEAT, root + interval, 0.030, 0.35, -pan, 0.55)
        if bar in (5, 8, 11, 13, 16):
            for i, interval in enumerate([19, 26, 29]):
                bell(at + i * 0.035, root + interval, 0.047, (i - 1) * 0.64, 0.95)

    # Remove the drum bed under the socket strike, leaving the stylus and paired collars audible.
    stamp_frame = 0
    for shot in SHOTS:
        if shot.name == "stamp":
            nest = json.loads((plates / "nest.json").read_text("utf-8"))
            drop = next(e["frame"] for e in nest["events"] if e["action"] == "up")
            stamp_frame += shot.event_frame(drop / nest["fps"])
            break
        stamp_frame += shot.frames
    impact = stamp_frame / 60
    at = np.arange(len(mix)) / RATE - impact
    pocket = np.interp(at, [-0.39, -0.09, 0.05, 0.50], [1, 0.17, 0.17, 1])
    mix *= pocket[:, None]
    travel(impact - 0.39, 0.34, 0.16, 0.55, -0.2, 187)

    elapsed = 0
    for shot in SHOTS:
        length = shot.frames / 60
        data = json.loads((plates / (shot.plates[0] + ".json")).read_text("utf-8"))
        speed = length / (shot.source_out - shot.source_in)
        drawing = shot.name in ("nib", "linkage", "hex", "hub", "petals", "eyes", "quartet", "stamp")
        if drawing:
            keys = np.array(data["pointer"])
            held = keys[:, 2].astype(bool)
            changes = np.diff(np.r_[False, held, False].astype(int))
            for first, end in zip(np.flatnonzero(changes == 1), np.flatnonzero(changes == -1)):
                a = max(first / data["fps"], shot.source_in)
                b = min(end / data["fps"], shot.source_out)
                if (b - a) * speed > 0.26:
                    pan = np.clip((keys[(first + end) // 2, 0] / 1536 - 0.5) * 1.5, -0.65, 0.65)
                    pen(elapsed + (a - shot.source_in) * speed, (b - a) * speed, pan)
        face_frames = set(data.get("cues", {}).values()) if shot.name.startswith("wash") else set()
        for event in data["events"]:
            t = event["frame"] / data["fps"]
            if not shot.source_in <= t < shot.source_out:
                continue
            when = elapsed + shot.event_frame(t) / 60
            pan = np.clip((event["pos"][0] / 1536 - 0.5) * 1.6, -0.68, 0.68)
            if event["action"] == "down":
                tick(when, 0.14, pan)
            elif shot.name.startswith("wash"):
                # The swatch selects silently. The landing bucket rings across the stereo field.
                if event["frame"] - round(0.10 * data["fps"]) in face_frames:
                    bell(when, 76 if pan > 0 else 71, 0.12, pan, 0.7)
            elif shot.name in ("stars", "petals", "quartet", "stamp"):
                bell(
                    when, {"stars": 81, "petals": 74, "quartet": 78, "stamp": 69}[shot.name], 0.115, pan
                )
                if shot.name == "stamp":
                    kick(when, 0.98)
                    bass(when + 0.012, 33, 0.49, 1.0)
                    # Opposite sockets seat together, separated by two picture frames.
                    for i, (midi, pan) in enumerate([(62, 0.10), (69, -0.72), (76, 0.72)]):
                        tick(when + i / 30, 0.17, pan, True)
                        bell(when + i / 30, midi, 0.14 - i * 0.014, pan, 1.35)
                        bell(when + i / 30 + 0.014, midi + 12, 0.041, -pan, 0.64)
            elif shot.name == "circuit":
                kick(when, 0.53)
                bell(when, 69, 0.17, 0.42)
            else:
                note(when, 76 if shot.name == "linkage" else 74, 0.12, 0.31, pan, 1.8)
        if shot.name == "reflect":
            folded = elapsed + shot.event_frame(data["cues"]["mirror"] / data["fps"]) / 60
            travel(folded, 0.27, 0.105, -0.49, 0.49, 305)
        elif shot.name == "linkage":
            tick(elapsed + 0.14, 0.15, -0.78)
            tick(elapsed + 0.22, 0.15, 0.78)
        elif shot.name == "wash":
            for i in range(3):
                tick(elapsed + (3 + 4 * i) / 60, 0.15, (-1) ** i * 0.66)
            travel(elapsed - 0.09, 0.37, 0.17, -0.63, 0.47, 448)
        elif shot.name == "quartet":
            for i, pan in enumerate((-0.72, 0.72, -0.48, 0.48)):
                note(elapsed + 0.12 + i * 0.058, 69 + i * 2, 0.063, 0.25, pan, 2.1)
        elif shot.name == "ley":
            travel(elapsed - 0.12, 0.38, 0.17, 0.75, -0.48, 284)
        elif shot.name == "stars":
            bell(elapsed + 0.07, 88, 0.081, -0.37, 0.55)
        elif shot.name == "socket":
            travel(elapsed - 0.18, 0.38, 0.17, 0.44, 0, 143)
        elif shot.name in ("petals", "circuit", "title"):
            swish(elapsed - 0.16, 0.16, 0.13, (-1) ** (elapsed // 2) * 0.47)
        elapsed += length
    for at, ns in [
        (0, [50, 57, 69]),
        (16.4, [57, 64, 74]),
        (28.0, [57, 64]),
        (29.6, [50, 57, 62, 69]),
    ]:
        kick(at, 0.42)
        for i, n in enumerate(ns):
            bell(at + 0.028 * i, n, 0.09, (i - (len(ns) - 1) / 2) * 0.42, 2.1)
    bass(29.6, 38, 0.33, 1.7)
    mix *= np.minimum(1, np.arange(len(mix)) / (RATE * 0.012))[:, None]
    mix[-round(0.5 * RATE) :] *= np.linspace(1, 0, round(0.5 * RATE))[:, None]
    mix = np.tanh(1.4 * mix)
    with wave.open(str(target), "wb") as wav:
        wav.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        wav.writeframes((mix * 30000).astype("<i2").tobytes())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--plates", type=Path, default=Path(__file__).resolve().parent / "plates")
    cli.add_argument("--wav", type=Path, help="also keep the unmastered stereo mix for editing")
    args = cli.parse_args()
    with tempfile.TemporaryDirectory(prefix="score-", dir=args.plates) as temp:
        wav = args.wav or Path(temp) / "mix.wav"
        write_score(args.plates, wav)
        subprocess.run(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-nostdin",
                "-y",
                "-v",
                "error",
                "-i",
                str(wav),
                "-af",
                "loudnorm=I=-15:LRA=7:TP=-2.4,aresample=48000,"
                "alimiter=limit=0.67:attack=4:release=60:level=0:latency=1",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                str(args.plates / "soundtrack.m4a"),
            ],
            check=True,
        )
