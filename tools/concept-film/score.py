"""Original instrumental score for the film. All oscillators and percussion are synthesized."""

from pathlib import Path
import wave

import numpy as np
from scipy import signal

from timeline import ALIGN, BEAT, LENGTH, RATE, RIBBON_NOTES, WIND_ATTACK, WIND_NOTES

TAU = 2 * np.pi
NOTES = (62, 69, 65)
ROOTS = (38, 34, 43, 33)
CHORDS = ((50, 57, 60, 64), (46, 53, 57, 60), (43, 50, 53, 57), (45, 52, 55, 62))


def clock(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def fade(t, attack, release):
    return np.minimum(1, t / attack) * np.minimum(1, (len(t) / RATE - t) / release)


def noise(rng, t, band):
    sos = signal.butter(3, band, btype="bandpass", fs=RATE, output="sos")
    return signal.sosfilt(sos, rng.standard_normal(len(t)))


def kick(rng, heavy=False):
    t = clock(0.57 if heavy else 0.36)
    f = 45 if heavy else 51
    body = np.sin(TAU * (f * t + 4.55 * (1 - np.exp(-33 * t)))) * np.exp(
        -t * (8.5 if heavy else 12)
    )
    click = noise(rng, t, (1900, 7600)) * np.exp(-155 * t) * 0.26
    return (body + click) * fade(t, 0.001, 0.035)


def snare(rng, tight=False):
    t = clock(0.16 if tight else 0.30)
    brush = noise(rng, t, (1250, 10400))
    transient = (
        np.exp(-17 * t)
        + 0.5 * np.exp(-(((t - 0.012) / 0.004) ** 2))
        + 0.36 * np.exp(-(((t - 0.022) / 0.0045) ** 2))
    )
    drum = np.sin(TAU * (184 * t + 0.65 * (1 - np.exp(-43 * t)))) * np.exp(-27 * t)
    return (0.9 * brush * transient + drum * 0.36) * fade(t, 0.0015, 0.027)


def hat(rng, open_hat):
    t = clock(0.23 if open_hat else 0.084)
    fizz = noise(rng, t, (5500, 15800))
    metal = np.sign(np.sin(TAU * 5221 * t)) * np.sin(TAU * 3593 * t)
    return (fizz + 0.17 * metal) * np.exp(-t * (20 if open_hat else 70)) * fade(t, 0.001, 0.012)


def bass(note, duration, accent):
    t = clock(duration)
    phase = TAU * (hz(note) * t + 0.052 * (1 - np.exp(-45 * t)))
    edge = np.exp(-t * 10) * accent
    y = (
        np.sin(phase)
        + 0.31 * np.sin(2 * phase + 0.25)
        + edge * (0.24 * np.sin(3 * phase) + 0.13 * np.sin(5 * phase))
    )
    return np.tanh(y * 1.45) * (0.6 + 0.4 * np.exp(-11 * t)) * fade(t, 0.006, 0.05)


def pluck(note, length=0.72):
    t = clock(length)
    p = TAU * hz(note) * t
    m = 2.2 * np.exp(-13 * t)
    y = np.sin(p + m * np.sin(2 * p)) + 0.22 * np.sin(2.003 * p + 0.31) + 0.10 * np.sin(4.01 * p)
    return y * np.exp(-5.4 * t) * fade(t, 0.004, 0.064)


def tine(note, decay=0.34):
    t = clock(decay * 3.1)
    p = TAU * hz(note) * t
    y = sum(
        level * np.sin(p * ratio) * np.exp(-t / (decay / loss))
        for ratio, level, loss in [
            (1, 0.65, 1.7),
            (2.74, 0.40, 3.5),
            (4.17, 0.24, 5.5),
            (6.33, 0.11, 9),
        ]
    )
    return y * fade(t, 0.0017, 0.09)


def wash(chord, seconds, left):
    t = clock(seconds)
    y = np.zeros_like(t)
    for i, n in enumerate(chord):
        p = TAU * hz(n) * t
        detune = (1 if left else -1) * (0.0014 + 0.0002 * i)
        y += (
            np.sin(p * (1 + detune) + i * 0.77)
            + 0.48 * np.sin(2 * p * (1 - detune) + i)
            + 0.20 * np.sin(3 * p * (1 + detune))
        ) / len(chord)
    return y * fade(t, 0.24, 0.36) * (0.87 + 0.13 * np.sin(TAU * t * 0.41))


def compose(destination: Path):
    rng = np.random.default_rng(12845)
    length = round(LENGTH * RATE)
    rhythm = np.zeros((length, 2))
    music = np.zeros_like(rhythm)
    fx = np.zeros_like(rhythm)
    ducks = np.ones(length)

    def put(track, beat, y, gain, pan=0):
        pos = round(beat * BEAT * RATE)
        part = y[: length - pos]
        if len(part):
            angle = (pan + 1) * np.pi / 4
            track[pos : pos + len(part)] += (
                part[:, None] * np.array([np.cos(angle), np.sin(angle)]) * gain
            )

    def echo(track, beat, y, gain, pan):
        put(track, beat, y, gain, pan)
        put(track, beat + 0.375, y, gain * 0.19, -pan * 0.78 + 0.11)
        put(track, beat + 0.75, y, gain * 0.08, pan * 0.5 - 0.17)

    def thump(beat, gain, heavy=False):
        put(rhythm, beat, kick(rng, heavy), gain)
        start = round(beat * BEAT * RATE)
        t = clock(0.27)
        ducks[start : start + len(t)] = np.minimum(
            ducks[start : start + len(t)], 1 - 0.47 * np.exp(-t * 16)
        )

    for bar in range(24):
        b = 4 * bar
        chord = CHORDS[(bar // 2) % 4]
        if bar in (10, 11):
            continue
        pad_gain = 0.095 if bar < 12 else (0.24 if 20 <= bar < 22 else 0.16)
        if bar == 23:
            pad_gain = 0.07
        dur = 4 * BEAT + 0.12
        put(music, b, wash(chord, dur, True), pad_gain, -0.92)
        put(music, b, wash(chord, dur, False), pad_gain, 0.92)
        if bar >= 22:
            continue
        if bar == 0:
            kicks = []
        elif bar == 1:
            kicks = [2.0]
        elif bar < 4:
            kicks = [0, 2.75]
        elif bar in (9, 19):
            kicks = [0, 1.5, 2.25]
        elif bar < 12 or bar == 20:
            kicks = [0, 1.75, 2.5]
        else:
            kicks = [0, 1.5, 2, 3.5] if bar % 2 else [0, 0.75, 2, 2.75]
        for step in kicks:
            thump(b + step, 0.78 if step == 0 else 0.60, b + step == ALIGN)
        if bar:
            for step in ([1.0, 3.0] if bar > 3 else [3.0]):
                if bar in (9, 19) and step == 3:
                    continue
                put(rhythm, b + step, snare(rng), 0.40 if step == 3 else 0.32, -0.08)
        if bar > 0:
            for h in range(8):
                if (bar in (9, 19) and h >= 6) or (bar < 4 and h % 2 == 0):
                    continue
                off = h / 2 + (0.034 if h % 2 else 0)
                put(
                    rhythm,
                    b + off,
                    hat(rng, h == 5 and bar % 2 == 1),
                    0.15 if h % 2 else 0.075,
                    (-1) ** h * 0.28,
                )
            if bar in (7, 14, 17, 18, 21):
                for s in (3.25, 3.50, 3.75):
                    put(rhythm, b + s, snare(rng, True), 0.095 + (s - 3) * 0.12, 0.28)
        root = ROOTS[(bar // 2) % 4]
        bassline = [
            (0, 0, 0.65),
            (0.875, 12, 0.32),
            (1.5, 0, 0.45),
            (2.5, 7, 0.47),
            (3.25, 0, 0.48),
        ]
        if bar < 2:
            bassline = [(2.0, 0, 0.9)] if bar == 1 else []
        for step, interval, dur in bassline:
            if bar in (9, 19) and step > 2.5:
                continue
            put(music, b + step, bass(root + interval, dur * BEAT, 0.55 if bar < 12 else 1.1), 0.38)
        if bar in (0, 2, 4, 6, 8, 12, 14, 16, 18, 20, 21):
            for i, step in enumerate((0.0, 0.75, 1.625)):
                if bar == 0:
                    step += 0.5
                note = NOTES[i] + (12 if bar in (8, 16, 21) else 0)
                echo(
                    music,
                    b + step,
                    pluck(note),
                    0.24 if bar < 12 else 0.29,
                    (-0.27, 0.30, -0.08)[i],
                )
            if bar in (14, 16, 20, 21):
                for i, step in enumerate((2.5, 3, 3.5)):
                    echo(
                        music,
                        b + step,
                        pluck(NOTES[(i + 2) % 3] + 12, 0.48),
                        0.15,
                        (-1) ** i * 0.46,
                    )

    # A single dry sweep crosses the eight ports in the quiet two bars.
    for i, note in enumerate(WIND_NOTES):
        echo(
            fx,
            40 + i + WIND_ATTACK,
            tine(note, 0.26),
            0.085,
            np.sin(i * np.pi / 4) * 0.72,
        )
    for i, beat in enumerate(RIBBON_NOTES):
        echo(fx, beat, tine(62 + (0, 7, 3, 12)[i % 4], 0.16), 0.19, (-1) ** i * 0.72)

    # Track the blade, the travelling tip, plate changes and the last intake of breath.
    for end, beats, gain, pan in [
        (1.5, 1.45, 0.20, -0.48),
        (8, 1, 0.17, 0.5),
        (24, 1.7, 0.28, 0.45),
        (32, 1.25, 0.20, -0.4),
        (39, 0.85, 0.24, 0.5),
        (48, 1, 0.24, -0.55),
        (56, 1.5, 0.24, 0.4),
        (64, 1.5, 0.23, -0.52),
        (72, 1.5, 0.26, 0.35),
        (80, 3.4, 0.34, 0),
    ]:
        t = clock(beats * BEAT)
        u = t / (beats * BEAT)
        hiss = noise(rng, t, (850, 10400)) * u**2
        chirp = np.sin(TAU * (115 * t + 820 / (beats * BEAT) * t * t)) * 0.15 * u**2
        put(fx, end - beats, hiss + chirp, gain, pan)
    for b, n, pan in [
        (1.5, 86, -0.55),
        (4, 74, 0.2),
        (16, 81, 0.52),
        (22, 74, -0.24),
        (28, 77, 0.42),
        (34, 86, -0.4),
        (48, 62, -0.40),
        (52, 74, 0.3),
        (56, 69, -0.3),
        (60, 77, 0.45),
        (64, 69, -0.4),
        (68, 77, 0.4),
        (72, 81, -0.3),
    ]:
        echo(fx, b, tine(n, 0.19), 0.18, pan)
    # The alignment transient starts on the same sample boundary as video frame 2250.
    for pan, note in [(-0.62, 74), (0, 62), (0.62, 81)]:
        put(fx, ALIGN, tine(note, 0.70), 0.37, pan)
    for i, n in enumerate((62, 69, 65)):
        echo(music, 88 + i * 0.72, pluck(n, 0.96), 0.18, (i - 1) * 0.4)
    echo(fx, 91.25, tine(74, 0.95), 0.19, 0)
    put(music, 90, bass(38, 1.15, 0.35), 0.19)

    # A short stereo reflection glues the notes while keeping the dry beat legible.
    mix = rhythm + music * ducks[:, None] + fx
    for delay, gain in [(2573, 0.050), (4127, 0.040), (6197, 0.033), (9439, 0.025)]:
        mix[delay:] += (music[:-delay, ::-1] + fx[:-delay, ::-1]) * gain
    mix = signal.sosfilt(signal.butter(2, 26, btype="highpass", fs=RATE, output="sos"), mix, axis=0)
    mix = np.tanh(mix * 1.48)
    mix *= 0.87 / np.max(np.abs(mix))
    mix[-int(0.24 * RATE) :] *= np.linspace(1, 0, int(0.24 * RATE))[:, None]
    pcm = np.rint(np.clip(mix, -1, 1) * 32767).astype("<i2")
    with wave.open(str(destination), "wb") as wav:
        wav.setparams((2, 2, RATE, len(pcm), "NONE", "not compressed"))
        wav.writeframes(pcm.tobytes())


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    compose(parser.parse_args().destination)
