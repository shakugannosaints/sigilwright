"""Instruments and acoustic space for the gameplay film, all at the master clock."""

import numpy as np

from timeline import FRAMES

RATE = 48_000
TAU = 2 * np.pi
BEAT = 0.4


def bus():
    return np.zeros((FRAMES * RATE // 60, 2), dtype=np.float32)


def time(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def add(track, at, signal, level, pan=0):
    """Position a mono source (scalar or moving pan) or balance a stereo recording."""
    first = round(at * RATE)
    start = max(0, -first)
    end = min(len(signal), len(track) - first)
    if start >= end:
        return
    samples = signal[start:end]
    angle = (1 + pan) * np.pi / 4
    if np.ndim(angle):
        angle = angle[start:end]
    dest = track[first + start : first + end]
    if samples.ndim == 1:
        dest[:, 0] += level * samples * np.cos(angle)
        dest[:, 1] += level * samples * np.sin(angle)
    else:
        dest[:, 0] += level * np.sqrt(2) * samples[:, 0] * np.cos(angle)
        dest[:, 1] += level * np.sqrt(2) * samples[:, 1] * np.sin(angle)


def grain(rng, length, low, high):
    """Rounded band edges keep the paper, air and shell noise distinct."""
    n = round(length * RATE)
    white = rng.normal(size=n)
    freq = np.fft.rfftfreq(n, 1 / RATE)
    band = (1 - np.exp(-((freq / low) ** 2))) / (1 + (freq / high) ** 6)
    wave = np.fft.irfft(np.fft.rfft(white) * band, n=n)
    return wave / np.sqrt(np.mean(wave * wave))


def hammer(midi, length, felt=0.5):
    # A pair of slightly mistuned courses beating against a wooden bridge.
    t = time(length)
    f = hz(midi)
    p = TAU * f * t
    tone = np.zeros_like(t)
    for partial, weight, life in [
        (1, 0.81, 0.60),
        (2.003, 0.50, 0.43),
        (3.015, 0.41, 0.27),
        (4.041, 0.28, 0.17),
        (6.09, 0.20, 0.105),
        (9.18, 0.14, 0.070),
    ]:
        shading = 1 / (1 + felt * (partial - 1) * 0.27)
        detune = partial * p * 1.0016
        tone += weight * shading * np.exp(-t / life) * (0.68 * np.sin(partial * p) + 0.32 * np.sin(detune))
    attack = grain(np.random.default_rng(round(midi * 100)), 0.065, 1300, 4700)
    tone[: len(attack)] += (0.34 - 0.17 * felt) * attack * np.exp(-t[: len(attack)] * 85)
    return tone * (1 - np.exp(-t / (0.0027 + 0.0025 * felt))) * np.clip((length - t) / 0.075, 0, 1)


def bow(midi, length, phase, attack, release):
    t = time(length)
    f = hz(midi)
    # Bow pressure changes the proportions of the first few harmonics; no high sawtooth veil.
    vibrato = 0.34 * np.sin(TAU * 4.6 * t + phase) * np.minimum(1, t / 0.6)
    drift = 0.66 * np.sin(TAU * 0.48 * t + phase) + vibrato
    p = TAU * f * t + drift
    pressure = 0.5 + 0.5 * np.sin(TAU * 0.29 * t + phase)
    tone = (
        np.sin(p)
        + (0.22 + 0.14 * pressure) * np.sin(2 * p + 0.3)
        + 0.15 * np.sin(3 * p + 0.24)
        + 0.052 * np.sin(5 * p + 0.6)
    )
    envelope = np.sin(0.5 * np.pi * np.minimum(t / attack, 1)) ** 2
    envelope *= np.sin(0.5 * np.pi * np.minimum((length - t) / release, 1)) ** 2
    return tone * envelope * (0.85 + 0.15 * pressure)


def bass(midi, length):
    t = time(length)
    p = TAU * hz(midi) * t
    pluck = np.exp(-7.4 * t)
    wave = np.sin(p) + (0.20 + 0.32 * pluck) * np.sin(2 * p) + 0.20 * pluck * np.sin(3 * p)
    env = (1 - np.exp(-135 * t)) * np.exp(-1.7 * t / length) * np.minimum(1, (length - t) / 0.06)
    return np.tanh(1.15 * wave) * env


def drum(length=0.29, body=54):
    t = time(length)
    phase = TAU * (body * t + 1.8 * (1 - np.exp(-30 * t)) + 0.09 * (1 - np.exp(-175 * t)))
    skin = np.sin(phase) + 0.22 * np.sin(1.51 * phase) * np.exp(-28 * t)
    return skin * (1 - np.exp(-1200 * t)) * np.exp(-4.8 * t / length) * np.minimum(1, (length - t) * 100)


def rim(rng, tight=False):
    length = 0.17 if tight else 0.26
    t = time(length)
    shell = (np.sin(TAU * 186 * t) + 0.48 * np.sin(TAU * 329 * t)) * np.exp(-37 * t)
    snares = grain(rng, length, 530, 4400) * (0.64 * np.exp(-32 * t) + 0.10 * np.exp(-12 * t))
    return (shell * 0.65 + snares) * np.minimum(1, t * 990) * np.minimum(1, (length - t) * 90)


def shaker(rng, length):
    t = time(length)
    seeds = grain(rng, length, 2300, 8700)
    e = (1 - np.exp(-500 * t)) * np.exp(-5.4 * t / length)
    return seeds * e * np.minimum(1, (length - t) * 160)


def room(dry):
    # Early lateral reflections followed by two short, decorrelated diffuse tails.
    wet = np.zeros_like(dry)
    for ms, gain, crossed in [(19, 0.19, True), (31, 0.15, False), (47, 0.12, True), (73, 0.09, False)]:
        n = round(RATE * ms / 1000)
        wet[n:] += gain * (dry[:-n, ::-1] if crossed else dry[:-n])
    rng = np.random.default_rng(2419)
    length = 0.78
    t = time(length)
    for ch in (0, 1):
        ir = grain(rng, length, 140, 3600) * np.exp(-7.7 * t) * np.minimum(1, t / 0.045)
        ir *= 0.25 / np.sqrt(ir @ ir)
        n = 1 << (len(dry) + len(ir) - 2).bit_length()
        source = 0.65 * dry[:, ch] + 0.35 * dry[:, 1 - ch]
        wet[:, ch] += np.fft.irfft(np.fft.rfft(source, n) * np.fft.rfft(ir, n), n)[: len(dry)]
    return wet
