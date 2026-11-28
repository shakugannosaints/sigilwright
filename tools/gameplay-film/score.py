"""Render the original gameplay score, synchronized Foley and two summable 24-bit stems."""

import argparse
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

from foley import make_foley
from instruments import BEAT, RATE, add, bass, bow, bus, drum, hammer, rim, room, shaker

BASE = Path(__file__).resolve().parent
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def music(impact):
    strings, rhythm, melody = bus(), bus(), bus()
    rng = np.random.default_rng(62107)
    # Notes are on a 150 BPM grid. The hammer enters after the nib has touched the paper.
    # Two rising fifths recur at the opening, at full scale, and in the maker's mark.
    phrases = [
        # Beat, notes as (relative beat, MIDI note, accent), articulation, stereo center.
        (0.40, [(0, 50, 1), (0.8, 57, 0.84), (2.1, 64, 0.95)], 0.77, -0.20),
        (4.65, [(0, 59, 0.9), (1.6, 54, 0.82), (2.6, 62, 0.79)], 0.68, 0.30),
        (8.75, [(0, 57, 0.90), (0.75, 62, 0.74), (2.25, 64, 0.96)], 0.63, -0.28),
        (12.5, [(0, 66, 0.93), (0.75, 64, 0.67), (1.5, 57, 0.85), (3, 59, 0.66)], 0.49, 0.25),
        (16.0, [(0, 54, 0.84), (0.75, 57, 0.66), (1.5, 62, 0.81)], 0.43, -0.32),
        (20.25, [(0, 50, 0.93), (0.75, 57, 0.82), (1.75, 64, 1), (3.3, 69, 0.76)], 0.47, -0.24),
        (24.75, [(0, 66, 0.82), (0.75, 62, 0.9), (1.5, 59, 0.71)], 0.54, 0.34),
        (28.0, [(0, 55, 0.87), (2.75, 62, 0.72), (4.25, 64, 0.8)], 0.86, -0.39),
        (34.1, [(0, 57, 0.83), (1.5, 64, 0.7), (2.75, 66, 0.72)], 0.70, 0.36),
        (38.0, [(0, 59, 0.85), (0.75, 62, 0.67), (1.5, 66, 0.84)], 0.55, -0.18),
        (41.0, [(0, 62, 1), (1.5, 69, 0.85), (3, 76, 0.74)], 0.60, -0.30),
        (45.1, [(0, 71, 0.74), (1, 66, 0.89), (2.5, 64, 0.84)], 0.54, 0.44),
        (49.5, [(0, 50, 0.88), (1.5, 57, 0.78), (2.5, 64, 0.83)], 0.60, -0.22),
        (53.25, [(0, 59, 0.86), (0.75, 54, 0.8), (2.25, 57, 0.83)], 0.54, 0.33),
        (57.0, [(0, 50, 0.83), (0.75, 54, 0.75), (1.5, 57, 0.81)], 0.73, -0.34),
        (62.5, [(0, 57, 0.82), (0.75, 59, 0.72), (1.5, 64, 0.77)], 0.73, 0.22),
        (66.75, [(0, 50, 0.98), (0.75, 57, 0.9), (1.5, 64, 1), (3.25, 69, 0.88)], 0.45, -0.27),
        (71.0, [(0, 71, 0.82), (0.75, 66, 0.83), (1.75, 62, 0.86)], 0.66, 0.32),
        (74.0, [(0, 50, 0.98), (0.52, 57, 0.80), (1.12, 64, 0.81), (2.08, 62, 0.92)], 0.82, -0.06),
    ]
    for start, notes, felt, center in phrases:
        for i, (offset, midi, velocity) in enumerate(notes):
            at = (start + offset) * BEAT
            length = 1.32 if i == len(notes) - 1 else 0.85
            tone = hammer(midi, length, felt)
            pan = center + (-0.12, 0.08, 0.15, -0.08)[i]
            add(melody, at, tone, 0.285 * velocity, pan)
            # A stopped answering string, across the desk. Kept off the closing signature.
            if i == len(notes) - 1 and start < 73:
                add(melody, at + 0.30, hammer(midi, 0.40, 0.95), 0.057 * velocity, -pan)

    # Longer chord changes bridge picture cuts. The four skins are the broadest pre-impact voicing.
    fields = [
        # Start in seconds, duration, attack, release, notes (low to high), level.
        (0.52, 3.26, 0.73, 0.59, (50, 57, 64), 0.047),
        (3.25, 2.68, 0.52, 0.52, (47, 54, 62), 0.061),
        (5.64, 2.28, 0.32, 0.54, (50, 57, 66), 0.063),
        (7.60, 3.53, 0.67, 0.72, (43, 57, 62, 69), 0.071),
        (10.78, 2.67, 0.45, 0.70, (43, 54, 59, 64), 0.075),
        (13.10, 3.61, 0.62, 0.65, (47, 54, 62, 66), 0.077),
        (16.36, 3.53, 0.47, 0.78, (50, 57, 64, 69), 0.090),
        (19.56, 2.72, 0.30, 0.55, (45, 52, 59), 0.068),
        (21.98, 1.93, 0.33, 0.61, (43, 50, 57, 64), 0.062),
        (23.62, 2.65, 0.60, 0.54, (45, 52, 59), 0.053),
        (impact + 0.029, 3.53, 0.39, 0.91, (50, 57, 64, 66, 69), 0.101),
        (29.56, 2.29, 0.24, 1.24, (50, 57, 62, 64), 0.068),
    ]
    seats = (-0.19, 0.66, -0.76, 0.39, 0.79)
    for index, (at, length, attack, release, notes, level) in enumerate(fields):
        for i, midi in enumerate(notes):
            phase = (index * 1.8 + i * 2.19) % (2 * np.pi)
            note = bow(midi, length, phase, attack, release)
            add(strings, at + i * 0.007, note, level * (0.88 - 0.03 * i), seats[i])
            # A separately bowed desk adds width through voicing and timing.
            if i == 2 or (i == 3 and len(notes) >= 4):
                octave = 12 if len(notes) >= 4 and i == 2 else 0
                other = bow(midi + octave + 0.045, length, phase + 1.4, attack + 0.07, release)
                add(strings, at + 0.023 + i * 0.005, other, level * 0.38, -seats[i])

    # Several different meters of activity within the same pulse: open drawing, busy construction,
    # half-time color, a four-pane lift, dry routing, then one uninterrupted socket approach.
    patterns = {
        "open": ((0,), (), (2.75,)),
        "enter": ((0, 2.75), (3,), (0.75, 2.5, 3.5)),
        "build": ((0, 1.5, 3.25), (1, 3), (0.5, 1.75, 2.5, 3.5)),
        "turn": ((0, 1.75, 2.5), (1, 3), (0.5, 1.5, 2.25, 2.75, 3.5)),
        "float": ((0, 2.75), (2,), (1.5, 3.5)),
        "half": ((0, 3.25), (2,), (0.75, 2.75)),
        "links": ((0, 1.5, 2.75), (1, 3), (0.5, 1.75, 2.5, 3.5)),
        "star": ((0,), (), (0.75,)),
        "rest": ((), (), ()),
    }
    bars = [
        (38, "open"),
        (35, "enter"),
        (35, "enter"),
        (38, "build"),
        (38, "turn"),
        (31, "build"),
        (31, "turn"),
        (31, "half"),
        (35, "float"),
        (35, "float"),
        (38, "enter"),
        (38, "turn"),
        (33, "links"),
        (33, "links"),
        (31, "build"),
        (33, "star"),
        (33, "rest"),
        (38, "half"),
        (38, "star"),
        (38, "rest"),
    ]
    for bar, (root, pattern) in enumerate(bars):
        at = bar * 4 * BEAT
        kicks, rims, hats = patterns[pattern]
        for i, beat in enumerate(kicks):
            when = at + beat * BEAT
            if when >= 29.55:
                continue
            # In the first half-second leave only the nib, the motif and the low body.
            if bar or i:
                add(rhythm, when, drum(), 0.59 if i == 0 else 0.36)
            length = 0.58 if i == 0 else 0.29
            add(rhythm, when + (0.11 if bar == 0 else 0.022), bass(root, length), 0.405 if i == 0 else 0.255)
        for i, beat in enumerate(rims):
            when = at + beat * BEAT + 0.008
            add(rhythm, when, rim(rng), 0.255 if i == 0 else 0.222, -0.09)
            if bar in (4, 6, 11, 13) and i == 1:
                add(rhythm, when - 0.056, rim(rng, True), 0.078, 0.37)
        for i, beat in enumerate(hats):
            when = at + BEAT * beat + (0.012 if i % 2 else 0.003)
            add(
                rhythm,
                when,
                shaker(rng, 0.092 if i % 2 else 0.054),
                0.090 if i % 2 else 0.065,
                (0.62, -0.49, 0.46, -0.61, 0.32)[i],
            )
    # Harmonic pickup into the breath, then a sustained floor under the newly seated circle.
    add(rhythm, 25.28, bass(33, 0.77), 0.33)
    add(rhythm, impact + 0.23, bass(38, 1.26), 0.38)
    add(rhythm, 29.6, bass(38, 1.64), 0.34)
    pitched = melody + strings
    stage = pitched + room(pitched)
    t = np.arange(len(stage)) / RATE
    width = np.interp(
        t,
        [0, 3.2, 9.6, 15.95, 16.95, 19.25, 20.0, 25.9, impact + 0.35, 30.0, 31.5],
        [0.48, 0.62, 0.85, 0.83, 1.17, 1.17, 0.76, 0.58, 1.1, 0.84, 0.63],
    )
    mid = (stage[:, 0] + stage[:, 1]) / 2
    side = (stage[:, 0] - stage[:, 1]) / 2 * width
    result = rhythm + np.column_stack([mid + side, mid - side])
    # Release old notes ahead of the seat. The new chord blooms after the metal has struck.
    pocket = np.interp(
        t - impact, [-0.52, -0.22, -0.10, -0.01, 0.045, 0.32, 0.62], [1, 0.52, 0.07, 0.04, 0.04, 0.76, 1]
    )
    result *= pocket[:, None]
    trim = np.interp(t, [0, 0.42, 1.25, 2, 28.9, 29.6, 30.8, 32], [0.67, 0.67, 0.94, 1, 1, 0.77, 0.73, 0.78])
    result *= trim[:, None]
    return result.astype(np.float32)


def integrated(signal):
    log = subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-nostats",
            "-f",
            "f32le",
            "-ar",
            str(RATE),
            "-ac",
            "2",
            "-i",
            "pipe:0",
            "-af",
            "ebur128",
            "-f",
            "null",
            "-",
        ],
        input=signal.astype("<f4", copy=False).tobytes(),
        stderr=subprocess.PIPE,
        check=True,
    ).stderr.decode("utf-8", "replace")
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", log)[-1])


def master(music, fx):
    # Very light sidechain on the instrumental bus. Drawings and enamel retain a front edge.
    step = RATE // 100
    level = np.sqrt(np.mean(fx.reshape(-1, step, 2) ** 2, axis=(1, 2)))
    control = np.clip((level - 0.019) / 0.085, 0, 1)
    for i in range(1, len(control)):
        control[i] = max(control[i], control[i - 1] * 0.914)
    samples = np.arange(len(fx))
    duck = np.interp(samples, np.arange(len(control)) * step, 10 ** (-2.55 * control / 20))
    music *= duck[:, None]
    # Leave a smooth, finite, stereo room tail at the physical end of the picture.
    fade = round(0.32 * RATE)
    for track in (music, fx):
        track[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None] ** 2
    total = music + fx
    before = integrated(total)
    gain = 10 ** ((-14.8 - before) / 20)
    # Conservative linked lookahead, no group delay. Apply one envelope to BOTH stems.
    step = RATE // 1000
    peak = np.max(np.abs(total).reshape(-1, step, 2), axis=(1, 2)) * gain
    allowed = np.minimum(0, -2.05 - 20 * np.log10(np.maximum(peak, 1e-8)))
    reduction = allowed.copy()
    look = 6
    for n in range(1, look + 1):
        reduction[:-n] = np.minimum(reduction[:-n], allowed[n:] * (1 - n / (look + 1)))
    for i in range(1, len(reduction)):
        reduction[i] = min(reduction[i], reduction[i - 1] * 0.989)
    edges = np.minimum(np.r_[reduction[0], reduction], np.r_[reduction, reduction[-1]])
    linked = gain * np.interp(samples, np.arange(len(edges)) * step, 10 ** (edges / 20))
    print(
        f"Raw {before:.1f} LUFS | static gain {20*np.log10(gain):+.2f} dB | max reduction {-reduction.min():.2f} dB"
    )
    return [np.rint(track * linked[:, None] * 8388607).astype(np.int32) for track in (music, fx)]


def write_wav(path, pcm):
    if np.abs(pcm).max() >= 8388608:
        raise ValueError("24-bit bus exceeded full scale")
    with wave.open(str(path), "wb") as wav:
        wav.setparams((2, 3, RATE, 0, "NONE", "not compressed"))
        packed = pcm.astype("<i4", copy=False).reshape(-1).view("u1").reshape(-1, 4)[:, :3]
        wav.writeframes(packed.tobytes())


def write_score(plates, target, stems=None):
    fx, impact = make_foley(plates)
    music_pcm, fx_pcm = master(music(impact), fx)
    write_wav(target, music_pcm + fx_pcm)
    if stems:
        stems.mkdir(parents=True, exist_ok=True)
        write_wav(stems / "配乐.wav", music_pcm)
        write_wav(stems / "音效.wav", fx_pcm)
    print(f"Socket seat frame {round(impact*60)} | first sample {round(impact*RATE)}")
    subprocess.run(
        [
            FFMPEG,
            "-nostdin",
            "-y",
            "-v",
            "error",
            "-i",
            str(target),
            "-c:a",
            "aac",
            "-b:a",
            "256k",
            "-ar",
            str(RATE),
            "-movflags",
            "+faststart",
            str(plates / "soundtrack.m4a"),
        ],
        check=True,
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--plates", type=Path, default=BASE / "plates")
    cli.add_argument("--wav", type=Path, help="keep the mastered 24-bit PCM sum")
    cli.add_argument("--stems", type=Path, help="write time-aligned music and effects as 24-bit PCM")
    args = cli.parse_args()
    with tempfile.TemporaryDirectory(prefix="score-", dir=args.plates) as temp:
        write_score(args.plates, args.wav or Path(temp) / "mix.wav", args.stems)
