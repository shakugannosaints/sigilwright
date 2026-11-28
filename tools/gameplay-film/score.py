"""The 120 BPM score and pointer-timed Foley, in 48 kHz stereo."""

import argparse
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

RATE = 48_000
BEAT = 0.5
SHOTS = [
    ("draw", 5.5),
    ("place", 3),
    ("wire", 6.5),
    ("upgrade", 4.5),
    ("symmetry", 8),
    ("network", 5.5),
    ("title", 3),
]


def write_score(plates: Path, target: Path):
    mix = np.zeros((36 * RATE, 2), dtype=np.float32)
    rng = np.random.default_rng(1703)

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

    for bar in range(18):
        at = bar * 4 * BEAT
        root = [45, 45, 41, 43, 45, 48, 43, 40, 45, 41, 45, 48, 43, 41, 45, 43, 45, 45][bar]
        if bar == 17:
            for k, n in enumerate([57, 64, 71]):
                note(at + 0.035 * k, n, 0.085, 1.85, (-1 + k) * 0.45)
            continue
        for step in ([0, 2.75] if bar < 4 else [0, 1.75, 2.5, 3.5]):
            if bar == 9 and step > 1 or bar == 16 and step > 0:
                continue
            note(at + step * BEAT, root - 12, 0.21 if step == 0 else 0.115, 0.48, -0.08, 0.45)
        kick(at, 0.40)
        if bar >= 3 and bar not in (9, 16):
            kick(at + 2 * BEAT, 0.25)
        if 2 <= bar < 16:
            for beat in (1, 3):
                tick(at + beat * BEAT, 0.16 if bar >= 6 else 0.09, 0.07, True)
        if 4 <= bar < 16:
            for i in range(8):
                tick(at + i * 0.25 + (0.014 if i % 2 else 0), 0.078 if i % 2 else 0.046, (-1) ** i * 0.42)
        pattern = (
            [(0, 12), (0.75, 19), (2, 15), (3.25, 22)]
            if bar % 2 == 0
            else [(0.5, 19), (1.5, 15), (2.75, 12)]
        )
        for i, (step, interval) in enumerate(pattern):
            if bar in (0, 1, 9, 16) and i > 1:
                continue
            when = at + step * BEAT
            note(when, root + interval, 0.10, 0.70, (-1) ** i * 0.38)
            note(when + 0.1875, root + interval, 0.032, 0.4, -((-1) ** i) * 0.56)
        if 10 <= bar <= 15:
            for i, interval in enumerate((24, 19, 22)):
                note(at + (0.25 + i) * BEAT, root + interval, 0.052, 0.43, (i - 1) * 0.65)

    offset = 0
    for name, length in SHOTS:
        data = json.loads((plates / (name + ".json")).read_text("utf-8"))
        start = None
        for event in data["events"]:
            stamp = offset + event["frame"] / data["fps"]
            pan = np.clip((event["pos"][0] / 1536 - 0.5) * 1.25, -0.7, 0.7)
            if event["action"] == "down":
                tick(stamp, 0.18, pan)
                start = stamp
            elif start is not None:
                held = stamp - start
                if held > 0.45:
                    swish(start, held, 0.105 if name != "wire" else 0.075, pan)
                    note(stamp, 76 if name != "wire" else 81, 0.17, 0.63, pan)
                else:
                    note(stamp, 74, 0.075, 0.21, pan)
                start = None
        offset += length
    for at in (5.5, 8.5, 15, 19.5, 27.5, 33):
        swish(at - 0.23, 0.23, 0.105, -0.4)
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
                "loudnorm=I=-15:LRA=7:TP=-2.4",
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
