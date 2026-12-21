"""《折光》 — original 120 bpm score and foley for the 42 s release film.

    py -3.12 score.py path/to/audio.wav

Notes after a step number use scientific pitch notation. One step is a sixteenth
note (125 ms), one bar is two seconds. The cue sheet for gestures uses seconds.
No sound banks, samples, or player data are needed.
"""

import argparse
import re
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d

SR = 48_000
STEP = 0.125
LENGTH = 42 * SR
TAU = 2 * np.pi

# Root, upper voices (low to high), string intensity, solo line.
# B C# G# F# recurs in diminution, then in its original rhythm at the tutti.
BARS = [
    ("A1", "A2 E3 B3 C#4 G#4", 0.27, "0B4 4C#5 8G#5 12F#5"),
    ("G#1", "B2 E3 G#3 B3 F#4", 0.42, "0E5 6B4 8D#5 11E5 14B4"),
    ("F#1", "A2 E3 A3 C#4 G#4", 0.50, "0A4 3C#5 6E5 8G#5 12A5 14G#5"),
    ("E1", "B2 E3 G#3 D#4 F#4", 0.65, "0F#5 3E5 8B4 10G#4 14B4"),
    ("C#2", "G#2 B2 E3 G#3 D#4", 0.48, "0C#5 3G#4 6B4 8C#5 10G#5 12F#5"),
    ("A1", "A2 E3 G#3 C#4 B4", 0.57, "0E5 5B4 7C#5 10E5 12G#5 14B5"),
    ("F#1", "A2 E3 A3 C#4 G#4", 0.58, "0A5 6G#5 9E5 12C#5 14B4"),
    ("G#1", "B#2 F#3 B#3 D#4 E4", 0.70, "0G#4 3B#4 6D#5 8E5 10D#5 12B#4"),
    ("C#2", "G#2 B2 E3 D#4 E4", 0.22, "0C#5 8G#4 12B4 14C#5"),
    ("A1", "A2 E3 B3 C#4 G#4", 0.44, "0G#5 5F#5 8E5 11C#5"),
    ("G#1", "B2 E3 G#3 B3 F#4", 0.60, "0B4 6F#5 9E5 12B4 14G#4"),
    ("F#1", "A2 E3 A3 C#4 G#4", 0.79, "0A4 3C#5 6E5 9G#5 12A5"),
    ("G#1", "B#2 F#3 B#3 D#4 G#4", 0.88, "0G#5 3F#5 6D#5 8B#4 10G#4"),
    ("C#2", "G#2 B2 E3 G#3 D#4", 0.35, "0C#4 4G#4 8B4 12D#5"),
    ("B1", "F#2 B2 F#3 B3 E4", 0.60, "0E5 5B4 8F#5 12D#5 14B4"),
    ("A1", "A2 E3 B3 C#4 G#4", 0.92, "0B4 4C#5 8G#5 12F#5"),
    ("B1", "F#2 B2 D#3 A3 F#4", 0.98, "0D#5 3F#5 6A5 8B5 12A5 14F#5"),
    ("C#2", "G#2 B2 E3 G#3 D#4", 1.02, "0G#5 5E5 8C#5 10E5 12F#5 14G#5"),
    ("A1", "A2 E3 A3 C#4 B4", 1.16, "0B5 6A5 8G#5 11E5 14F#5"),
    ("E1", "B2 E3 G#3 D#4 F#4", 0.80, "0E5 4B4 8C#5 12G#5 14F#5"),
    ("E1", "B2 E3 G#3 B3 F#4", 0.45, "0E5"),
]


SEMITONES = dict(zip("CDEFGAB", (0, 2, 4, 5, 7, 9, 11)))


def note(name):
    return 12 * (int(name[-1]) + 1) + SEMITONES[name[0]] + name.count("#")


def hz(n):
    return 440 * 2 ** ((n - 69) / 12)


def clock(seconds):
    return np.arange(round(SR * seconds)) / SR


def filt(x, cutoff, kind="lowpass", order=2):
    sos = signal.butter(order, cutoff, kind, fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def taper(t, duration, fade_in, fade_out):
    x = np.minimum(t / fade_in, (duration - t) / fade_out)
    return np.sin(np.clip(x, 0, 1) * np.pi / 2) ** 2


def level(x):
    return np.sqrt(np.mean(x * x))


def noise(t, bottom, top):
    x = filt(rng.standard_normal(len(t)), [bottom, top], "bandpass")
    return x / level(x)


def place(track, start, x, vol, pan=0):
    i = round(start * SR)
    n = min(len(x), LENGTH - i)
    if n <= 0:
        return
    track[i : i + n, 0] += x[:n] * (vol * np.sqrt(1 - pan))
    track[i : i + n, 1] += x[:n] * (vol * np.sqrt(1 + pan))


def tine(start, n, vol, pan=0, long=False):
    """Felt hammer, two beating strings, and the short glassy chime above them."""
    f = hz(n)
    decay = (0.54 if long else 0.30) * (440 / f) ** 0.27
    t = clock(6 * decay)
    bend = 0.0014 * (1 - np.exp(-t * 32))
    p = TAU * f * (t + bend * 0.12)
    y = np.sin(p) * 0.56 + 0.34 * np.sin(p * 1.0018)
    y += 0.41 * np.sin(2.0006 * p + 0.15) * np.exp(-t * 2)
    y += 0.22 * np.sin(3.002 * p + 0.4) * np.exp(-t * 6)
    y += 0.14 * np.sin(4.04 * p) * np.exp(-t * 12)
    y += 0.14 * np.sin(5.34 * p) * np.exp(-t * 26)
    y *= np.exp(-t / decay) * taper(t, t[-1], 0.0045, 0.12)
    hit = t[: round(0.066 * SR)]
    y[: len(hit)] += 0.061 * noise(hit, 720, 4900) * np.exp(-hit * 105) * taper(hit, 0.066, 0.0006, 0.01)
    place(melody, start, y, vol * (550 / f) ** 0.18, pan)


def glass(start, n, vol, pan):
    """Resonating rim, with the two split modes of each partial on opposite sides."""
    t = clock(1.72)
    p = TAU * hz(n) * t
    for side in (-1, 1):
        a = p * (1 + side * 0.0017)
        y = np.sin(a) + 0.22 * np.sin(2.01 * a) * np.exp(-t * 6)
        y += (0.17 * np.sin(2.78 * a) + 0.29 * np.sin(4.16 * a)) * np.exp(-t * 14)
        y *= taper(t, t[-1], 0.0023, 0.16) * np.exp(-t * 4.1)
        place(melody, start + 0.007 * (side + 1), y, vol * 0.74, pan + 0.58 * side)


def pick(start, n, vol, pan, decay=0.135):
    """Palm-muted plucks, with harmonic nulls from the plucking point."""
    t = clock(5 * decay)
    ph = TAU * hz(n) * (t + 0.00012 * (1 - np.exp(-t * 45)))
    position = rng.uniform(0.172, 0.31)
    y = np.zeros(len(t))
    for i in range(1, 10):
        amp = np.sin(np.pi * i * position) / i**0.94
        y += amp * np.sin(ph * i) * np.exp(-t * (0.9 + (i - 1) * 0.48) / decay)
    y *= taper(t, t[-1], 0.0018, 0.04)
    place(plucks, start, y, vol, pan)


def section(start, n, duration, vol, pan, bow=0.2, release=0.4):
    """Two detuned, independently bowed parts of a string/synth bed."""
    t = clock(duration + release)
    env = taper(t, duration + release, bow, release)
    for side in (-1, 1):
        f = hz(n + side * rng.uniform(0.032, 0.092))
        drift = np.sin(TAU * rng.uniform(0.4, 1.1) * t + rng.uniform(0, TAU))
        vib = np.sin(TAU * rng.uniform(4.8, 5.8) * t + rng.uniform(0, TAU))
        p = TAU * f * t + drift * 1.2 + vib * 0.105
        phase = rng.uniform(0, TAU)
        # A harmonically limited saw with a slow, evolving notch.
        y = np.sin(p + phase) + 0.49 * np.sin(2 * p + phase)
        y += 0.27 * np.sin(3 * p + phase) + 0.16 * np.sin(4 * p + phase)
        y += (0.18 + 0.07 * drift) * np.sin(5 * p + phase) + 0.103 * np.sin(7 * p + phase)
        y += 0.085 * np.sin(8 * p) + 0.067 * np.sin(11 * p)
        y *= env * (0.87 + 0.13 * drift)
        place(sustain, start, y, vol * 0.52, pan + side * 0.65)


def low(start, n, dur, vol):
    t = clock(dur + 0.08)
    p = TAU * hz(n) * (t + 0.00085 * (1 - np.exp(-t * 92)))
    y = 0.87 * np.sin(p) + 0.38 * np.sin(2 * p) + 0.125 * np.sin(3 * p)
    y += 0.28 * np.sin(2.013 * p + 0.05) * np.exp(-t * 2.4)
    y += (0.20 * np.sin(4 * p) + 0.13 * np.sin(5 * p) + 0.088 * np.sin(8 * p)) * np.exp(-t * 14)
    y = np.tanh(1.25 * y) * np.exp(-t * 0.87) * taper(t, t[-1], 0.007, 0.091)
    place(bass, start, y, vol)


def kick(start, vol):
    t = clock(0.56)
    ph = TAU * (48 * t + 2.13 * (1 - np.exp(-33 * t)) + 0.26 * (1 - np.exp(-310 * t)))
    y = np.tanh(1.9 * np.sin(ph)) * np.exp(-t * 9.6)
    y += noise(t, 490, 4400) * 0.22 * np.exp(-t * 244)
    y *= taper(t, 0.56, 0.0009, 0.09)
    place(beat, start, y, vol)
    kicks.append((start, vol))


def snap(start, vol):
    t = clock(0.39)
    ph = TAU * (195 * t + 1.62 * (1 - np.exp(-t * 56)))
    body = (np.sin(ph) + 0.38 * np.sin(1.72 * ph)) * np.exp(-t * 32)
    body += 0.32 * noise(t, 900, 7300) * np.exp(-t * 19)
    place(beat, start, body * taper(t, t[-1], 0.0008, 0.09), vol)
    for delay, pan in [(0.004, -0.42), (0.014, 0.43), (0.023, -0.05)]:
        x = noise(t, 985, 3200) * np.exp(-t * (12 if delay > 0.02 else 74))
        place(beat, start + delay, x * taper(t, t[-1], 0.001, 0.09), vol * 0.34, pan)


def brush(start, vol, pan, length=0.035):
    t = clock(length * 6)
    y = noise(t, 6130, 14800)
    y += 0.46 * np.sin(5410 * TAU * t) * np.sin(2120 * TAU * t)
    y *= np.exp(-t / length) * taper(t, t[-1], 0.003, length)
    place(beat, start, y, vol, pan)


def tick(start, vol, pan=0):
    t = clock(0.125)
    f = rng.uniform(1000, 1240)
    y = np.sin(TAU * f * t) + 0.4 * np.sin(1.633 * TAU * f * t) + 0.68 * noise(t, 620, 6400)
    place(gestures, start, y * np.exp(-t * 82) * taper(t, 0.125, 0.0006, 0.02), vol, pan)


def block(start, n, vol, pan):
    """Tuned wood and two fast, brighter bending modes for engraved strokes."""
    t = clock(0.31)
    p = TAU * hz(n) * (t + 0.00021 * (1 - np.exp(-t * 97)))
    y = np.sin(p) * np.exp(-t * 18)
    y += 0.57 * np.sin(3.44 * p) * np.exp(-t * 44) + 0.32 * np.sin(6.12 * p) * np.exp(-t * 87)
    y += 0.36 * noise(t, 2300, 7400) * np.exp(-t * 215)
    place(beat, start, y * taper(t, t[-1], 0.001, 0.035), vol, pan)


def shadow():
    """A low bowed C# comes forward as the field inverts, then recedes to the edges."""
    t = clock(1.98)
    f = hz(note("C#2"))
    for side in (-1, 1):
        p = TAU * f * (t * (1 + side * 0.004) + 0.0039 * (1 - np.exp(-t * 27)))
        y = np.zeros_like(t)
        for k in (2, 3, 4, 5, 6, 7, 9, 10, 12, 14):
            y += np.sin(k * p + 0.21 * k) * (2 / k) ** 1.12 * np.exp(-t * (k - 2) * 0.51)
        y *= (0.74 + 0.26 * np.cos(4 * TAU * t)) * np.exp(-t * 1.04)
        place(gestures, 26, y * taper(t, t[-1], 0.034, 0.38), 0.073, side * 0.78)


def sweep(end, length, vol, direction):
    t = clock(length)
    y = 0.52 * noise(t, 305, 2100) + 0.25 * noise(t, 3300, 9400)
    y *= taper(t, length, length * 0.94, 0.018) * (t / length) ** 2
    for side in (-1, 1):
        place(
            gestures,
            end - length + 0.005 * side,
            y * (1 + direction * side * (1.8 * t / length - 0.84)),
            vol * 0.54,
            side * 0.94,
        )


def glow(start, vol):
    t = clock(2.05)
    for pan in (-0.79, 0.79):
        air = 0.5 * noise(t, 2600, 11100) + 0.22 * noise(t, 600, 2000)
        place(gestures, start, air * np.exp(-t * 2.6) * taper(t, t[-1], 0.012, 0.55), vol, pan)
    p = TAU * (41 * t + 7.8 * (1 - np.exp(-t * 6)))
    place(gestures, start, np.sin(p) * np.exp(-3.3 * t) * taper(t, t[-1], 0.005, 0.5), vol * 4.2)


# The bass line leaves room for the kick on downbeats. Steps are local to a bar.
GROOVES = {
    # kicks, snare, octave-bass answer positions, intensity of the 16th notes
    "intro": ((), (), (), 0),
    "paper": ((0, 10), (12,), (10,), 0.44),
    "square": ((0, 6, 10), (4, 12), (6, 10, 14), 0.78),
    "seal": ((0, 4, 8, 12), (4, 12), (3, 6, 10, 13), 0.96),
    "curve": ((0, 4, 8, 11), (4, 12), (3, 6, 11), 0.93),
    "rest": ((0,), (), (), 0),
    "lit": ((0, 8), (8,), (9,), 0.37),
    "full": ((0, 4, 8, 12), (4, 12), (2, 6, 9, 12, 14), 1),
    "cut": ((0, 4, 8), (4,), (3, 6, 9), 0.89),
}
FEEL = (
    "intro paper square square seal curve seal curve rest paper square "
    "seal cut lit square full full full full rest intro"
).split()
PATTERNS = [
    # (sixteenth, chord degree index). The last two degrees are raised by one octave.
    [(2, 2), (7, 3), (10, 1), (15, 4)],
    [(2, 1), (5, 2), (7, 4), (10, 2), (13, 3), (15, 1)],
    [(1, 3), (2, 1), (4, 4), (6, 2), (7, 5), (9, 3), (10, 2), (13, 4), (15, 2)],
    [(0, 1), (2, 3), (3, 4), (5, 6), (6, 4), (8, 2), (10, 4), (11, 5), (13, 6), (14, 3), (15, 4)],
]


def arrange():
    pans = (-0.29, 0.20, 0.33, -0.16)
    for bar, (root, chord, strength, line) in enumerate(BARS):
        at = bar * 2
        pitches = [note(n) for n in chord.split()]
        lead = [(int(step), note(name)) for step, name in re.findall(r"(\d+)([A-G]#?\d)", line)]
        for j, (step, n) in enumerate(lead):
            target = at + step * STEP
            emphasis = 1.12 if step % 4 == 0 else 0.84
            vol = (0.142 if bar < 15 else 0.166) * emphasis * (1 - 0.04 * (j % 3))
            if bar in (8, 13, 20):
                vol *= 0.84
            pan = pans[j % 4] * (1 if bar == 0 else 0.73)
            tine(target, n, vol, pan, step == 0 or bar in (0, 13, 20))
            if bar not in (8, 13, 19, 20):
                pick(target + 0.003, n - 12, vol * 0.59, -pan, 0.24)
            if bar in (0, 8, 19, 20) or (15 <= bar <= 18 and step % 4 == 0):
                glass(target + 0.011, n + 12, vol * (0.29 if bar <= 8 else 0.19), -pan)
            if bar in (4, 5, 6, 7, 15, 16, 17, 18):
                # Short bowed answers carry the tune over the denser rhythmic cells.
                end = lead[j + 1][0] if j + 1 < len(lead) else 16
                section(target, n - 12, (end - step) * 0.112, 0.080, pan, 0.038, 0.089)
        for i, n in enumerate(pitches):
            onset = at + 0.013 * i
            length = 1.30 if bar == 12 else 1.92
            section(
                onset,
                n,
                length,
                strength * 0.058,
                i * 0.14 - 0.27,
                0.41 if bar <= 1 else 0.18,
                0.23 if bar in (7, 12) else 0.49,
            )
        kind = FEEL[bar]
        kicks_at, snaps, replies, density = GROOVES[kind]
        for step in kicks_at:
            kick(at + step * STEP, (0.42 if step == 0 else 0.34) * (0.76 if bar <= 1 else 1))
        for step in snaps:
            if 4 <= bar <= 7:
                snap(at + step * STEP + 0.006, 0.08 if step == 4 else 0.147)
                block(at + step * STEP, pitches[2 if step == 4 else 3], 0.119, 0.27 if step == 4 else -0.17)
            else:
                snap(at + step * STEP + 0.006, 0.168 if density > 0.6 else 0.12)
        if density:
            for j in range(16):
                if (bar == 12 and j >= 11) or (j % 2 and (j + bar) % 5 >= 2):
                    continue
                vol = (0.053 if j % 4 == 2 else 0.022 if j % 2 else 0.025) * density
                when = at + j * STEP + (rng.uniform(0.004, 0.011) if j % 2 else 0)
                brush(when, vol, 0.34 if j % 2 else -0.24, 0.09 if j % 8 == 6 else 0.025)
            if bar in (3, 5, 9, 11, 14, 17):
                for i in range(3):
                    tick(at + 1.625 + i * 0.083, 0.044 + 0.01 * i, -0.68 + 0.52 * i)
        # Root and fifth respond to the notes above, interleaving with the drums.
        r = note(root)
        for j, step in enumerate((0, *replies)):
            nxt = replies[j] if j < len(replies) else (12 if bar == 12 else 16)
            n = r
            if j and (j + bar) % 4 == 0:
                n += 12
            elif j and (j + bar) % 5 == 0:
                n += 7
            amp = 0.218 if j == 0 else 0.176
            if bar in (0, 8, 20):
                amp *= 0.59
            low(at + step * STEP, n, (nxt - step) * STEP - 0.031, amp)
        if bar in (0, 8, 13, 19, 20):
            continue
        pattern = PATTERNS[0 if density < 0.5 else 1 if density < 0.8 else 2 if bar < 15 else 3]
        high = pitches + [pitches[2] + 12, pitches[3] + 12]
        for j, (step, degree) in enumerate(pattern):
            if bar == 12 and step >= 11:
                continue
            when = at + step * STEP + rng.uniform(0.001, 0.007)
            pan = np.sin((bar * 13 + j) * 0.79) * 0.65
            pick(when, high[degree], rng.uniform(0.073, 0.115) * density, pan)

    # Small answering taps follow the etched line, then disappear at the cut to white.
    for s, notes in [
        (2.25, "B3 E4"),
        (3.25, "F#4 E4 B3"),
        (8.75, "G#3 B3"),
        (9.625, "E4 B3 G#3"),
        (10.25, "C#4"),
        (11, "E4 G#4"),
        (12.75, "C#4 E4"),
        (13.375, "A4 G#4"),
        (14.25, "D#4"),
        (15.375, "F#4 D#4 B#3"),
    ]:
        for j, name in enumerate(notes.split()):
            block(s + j * 0.125, note(name), 0.081 - 0.008 * j, 0.64 * np.cos(s * 2 + j))

    # An ascending response appears inside the arcs, doubling in speed into the star.
    for s, division, notes, accent in [
        (18.25, 0.25, "A4 B4 C#5 E5", 0.040),
        (19.5, 0.125, "E5 C#5 B4", 0.036),
        (20.25, 0.25, "E4 G#4 B4 D#5", 0.050),
        (21.5, 0.125, "B4 D#5 F#5", 0.045),
        (22.25, 0.25, "F#4 A4 C#5 E5 F#5 G#5", 0.055),
        (24, 0.125, "G#3 B#3 D#4 F#4 G#4 B#4 D#5 F#5", 0.061),
        (25, 0.0625, "G#5 B#5 D#6 F#6 G#6", 0.046),
        (28.25, 0.125, "B3 E4 F#4 B4", 0.046),
        (29.25, 0.125, "D#4 F#4 B4 D#5 F#5", 0.054),
    ]:
        for j, name in enumerate(notes.split()):
            glass(s + j * division, note(name), accent * (1 - 0.11 * (j % 3)), 0.39 * np.sin(s + j * 0.86))

    # Hold the answer to the solo above the changing bass rather than retriggering every bar.
    for s, n, d, amp in [
        (3.5, "B4", 0.94, 0.024),
        (4.5, "C#5", 1.23, 0.027),
        (6, "B4", 1.77, 0.03),
        (9.5, "C#5", 1.15, 0.028),
        (10.75, "B4", 1.12, 0.03),
        (12, "A4", 1.84, 0.044),
        (14, "G#4", 1.47, 0.048),
        (18, "C#5", 1.27, 0.031),
        (19.5, "B4", 1.86, 0.04),
        (21.5, "E5", 1.98, 0.037),
        (23.5, "F#5", 1.77, 0.037),
        (27, "G#4", 0.95, 0.028),
        (28, "B4", 1.76, 0.045),
        (30, "E5", 1.8, 0.046),
        (32, "F#5", 1.89, 0.042),
        (34, "G#5", 1.78, 0.048),
        (35.125, "B4", 0.91, 0.049),
        (35.5, "E5", 1.86, 0.045),
        (36, "A5", 0.73, 0.039),
        (36, "C#5", 1.8, 0.065),
        (38, "B4", 1.52, 0.032),
    ]:
        section(s, note(n), d, amp, 0.11, 0.25, 0.31)

    marks = (2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 25.5, 26, 28, 30, 32, 34, 36, 38, 39.5)
    for s in sorted((*marks, 0, 0.5, 1, 1.5, 38.5, 39, 40)):
        tick(s, 0.105 if s in (0, 0.5, 1, 1.5, 25.5, 38.5, 39, 39.5) else 0.068, 0.28 * np.sin(4 * s))
    for i, s in enumerate(marks):
        strong = s in (6, 8, 16, 24, 26, 30, 36, 38)
        sweep(s, 0.75 if strong else 0.24, 0.095 if strong else 0.046, (-1) ** i)
    for s, vol in [
        (2, 0.024),
        (6, 0.030),
        (8, 0.034),
        (16, 0.022),
        (18, 0.023),
        (22, 0.030),
        (26, 0.057),
        (30, 0.041),
        (34, 0.025),
        (36, 0.048),
        (38, 0.038),
        (40, 0.023),
    ]:
        glow(s, vol)
    for s, name in [
        (3, "E4"),
        (6, "B3"),
        (8, "C#4"),
        (16, "G#4"),
        (26, "C#5"),
        (30, "E4"),
        (36, "E5"),
        (38, "E4"),
        (40, "B4"),
    ]:
        tine(s, note(name), 0.089, 0.25, True)
    glass(25.5, note("B#5"), 0.09, 0)
    shadow()
    for j, name in enumerate(("A4", "E5", "G#5", "B5", "C#6", "E6")):
        glass(36 + j / 24, note(name), 0.054 - 0.004 * j, 0.37 - 0.13 * j)


def hall(x, decay, delay):
    mono = x.mean(axis=1)
    t = clock(decay)
    env = np.exp(-6.3 * t / decay) * taper(t, decay, 0.016, 0.1)
    out = np.empty_like(x)
    for side in range(2):
        impulse = rng.standard_normal(t.size) * env
        impulse /= np.linalg.norm(impulse)
        for dt in (0.021, 0.033, 0.048, 0.064):
            impulse[round((dt + rng.uniform(-0.003, 0.003)) * SR)] += rng.uniform(0.19, 0.33)
        start = round(delay * SR)
        out[:start, side] = 0
        out[start:, side] = signal.oaconvolve(mono, impulse)[: LENGTH - start]
    return filt(out, [190, 6500], "bandpass")


def mix():
    plucked = melody + plucks
    echo = np.zeros_like(beat)
    for i in range(1, 4):
        lag = round(0.375 * SR * i)
        echo[lag:, i % 2] += 0.36**i * plucked[:-lag, 1 - i % 2]
    echoes = filt(echo, [305, 4700], "bandpass")
    room = hall(plucked + beat * 0.24 + gestures * 0.68, 0.58, 0.008) * 0.28
    room += hall(melody + 0.72 * sustain + echoes + gestures * 0.5, 2.38, 0.033) * 0.33
    pad = filt(sustain, 4790)
    duck = np.ones(LENGTH)
    tt = clock(0.37)
    for s, v in kicks:
        k = round(SR * s)
        duck[k : k + len(tt)] *= 1 - 0.95 * v * np.exp(-tt * 9) * taper(tt, 0.37, 0.005, 0.05)
    bed = (bass + pad + room + echoes) * duck[:, None]
    mix = filt(beat + gestures + plucked + bed, 29, "highpass")
    mix += 0.25 * (mix - mix.mean(axis=1, keepdims=True))
    # Silence opens up around the two cuts. The last chord fades into the title hold.
    curve = [
        (0, 1),
        (2, 0.93),
        (8, 0.95),
        (15.78, 0.98),
        (15.92, 0.11),
        (15.997, 0.1),
        (16, 0.91),
        (17.6, 0.86),
        (22, 0.94),
        (25.32, 1),
        (25.45, 0.29),
        (25.98, 0.45),
        (26, 1.13),
        (28, 0.98),
        (30, 1.06),
        (36, 1.13),
        (37.9, 1.1),
        (38, 0.98),
        (40.28, 0.94),
        (41.46, 0.34),
        (41.95, 0),
    ]
    mix *= np.interp(clock(42), *zip(*curve))[:, None]
    # Offline peak control with a shared gain on both channels preserves stereo placement.
    mix *= 0.15 / level(mix)
    peak = maximum_filter1d(np.max(np.abs(mix), axis=1), size=963)
    reduction = np.maximum(1, peak / 0.8)
    smoothed = signal.lfilter([0.004], [1, -0.996], reduction - 1) + 1
    mix /= smoothed[:, None]
    mix *= 0.825 / np.max(np.abs(mix))
    return mix


def render(path):
    global rng, melody, sustain, bass, beat, plucks, gestures, kicks
    rng = np.random.default_rng(74115)
    melody, sustain, bass, beat, plucks, gestures = (np.zeros((LENGTH, 2)) for _ in range(6))
    kicks = []
    arrange()
    master = mix()
    dither = rng.random(master.shape) - rng.random(master.shape)
    wavfile.write(path, SR, np.rint(master * 32767 + dither).astype(np.int16))


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("output", type=Path)
    render(args.parse_args().output)
