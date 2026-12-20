"""The ember and the moth. 120 BPM in 6/4. Render a 60 s stereo master.

Python 3.12 with numpy, scipy, pyloudnorm. First render downloads 57 individual
instrument notes from VSCO 2 Community Edition (CC0), recorded by Sam Gossner
and Simon Dalzell. https://github.com/sgossner/VSCO-2-CE
"""

from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np
from scipy import ndimage, signal
from scipy.io import wavfile
import pyloudnorm as pyln

SR = 48000
TAU = 2 * np.pi
ROOT = Path(__file__).resolve().parents[2] / "shots/nocturne"
SOURCE = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/"
RNG = np.random.default_rng(1269)

# Instrument, range of source recordings (MIDI pitch measured at concert pitch).
BANK = {
    "cb": ("Strings/Solo Contrabass/SusVib/BKCtbss_SusVib_{}_v3_rr1", "C1 E1 A1", 24),
    "vc": ("Strings/Cello Section/susvib/susvib_{}_v3_1", "D2 A2 E3", 24),
    "va": ("Strings/Viola Section/susvib/ViolaEns_susvib_{}_v1_1", "D3 A3", 24),
    "vn": ("Strings/Violin Section/susVib/VlnEns_susVib_{}_v2", "D3 A3 E4 G4 B4 D5", 24),
    "solo": ("Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_{}_p", "G3 C4 E4 A4 C5 E5 A5", 12),
    "horn": ("Brass/F Horn/sus/MOHorn_sus_{}_v3_1", "D2 F2 A2 C3", 24),
    "hp": ("Strings/Harp/KSHarp_{}_mf", "A2 E3 G3 B3 D4 F4 A4 C5 E5 G5 B5", 12),
    "sp1": ("Strings/Cello Section/spic/spic_{}_v2_RR1", "C1 G1 D2 A2", 24),
    "sp2": ("Strings/Cello Section/spic/spic_{}_v2_RR2", "C1 G1 D2 A2", 24),
    "sp3": ("Strings/Viola Section/spic/Violas_spic_{}_v2_rr1", "G2 D3 A3 E4", 24),
    "sp4": ("Strings/Violin Section/Spic/VlnEns_Spic_{}_v2_rr2", "D3 A3 E4", 24),
}
DRUMS = {
    "drum": "drums/bass/bdrum_fff_1",
    "mute": "drums/bass/bdrum_muted_fff_2",
    "stick": "drums/other/ethnic/giant/sticks/EthnicLargeSticks_hit_fff_1",
    "hand": "drums/other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_1",
    "gong": "varMetal/Gong/gong_hit_f",
    "cymbal": "varMetal/Cymbals/susp/susp_hit_softmall_mp",
}
SOURCES = {}


def pitch(name):
    return "C D EF G A B".index(name[0]) + int(name[1]) * 12


for inst, (pattern, pitches, octave) in BANK.items():
    SOURCES[inst] = {pitch(k) + octave: pattern.format(k) for k in pitches.split()}
for inst, name in DRUMS.items():
    SOURCES[inst] = {60: f"VSCO 1 Percussion/{name}"}


def sample(name):
    return library / f"{name.rsplit('/', 1)[1]}.wav"


def fetch(name):
    path = sample(name)
    if path.exists():
        return
    with urlopen(SOURCE + quote(name + ".wav"), timeout=45) as response:
        data = response.read()
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE" or len(data) != int.from_bytes(data[4:8], "little") + 8:
        raise ValueError(f"Incomplete WAV file for {name}")
    path.write_bytes(data)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def time(length):
    return np.arange(round(SR * length)) / SR


def filter_sound(s, cutoff, kind="lowpass"):
    return signal.sosfilt(signal.butter(2, cutoff, kind, fs=SR, output="sos"), s, axis=0)


def fade(t, start, end):
    v = np.clip((t - start) / (end - start), 0, 1)
    return (3 - 2 * v) * v * v


def rms(a):
    return np.sqrt((a * a).mean())


# Independent hall and direct buses let a blade swipe stay right by the ear
# even as the strings open up behind it. Amplitudes use short-term RMS.
direct = np.zeros((SR * 60, 2))
send = np.zeros_like(direct)


def mix(at, sound, gain, pan=0.0, wet=0.3):
    start = round(at * SR)
    k = max(-start, 0)
    start += k
    sound = sound[k : k + len(direct) - start]
    if sound.ndim == 1:
        sound = sound[:, None]
    if isinstance(pan, np.ndarray):
        pan = pan[k : k + len(sound)]
    stereo = sound * (gain * np.sqrt(np.array([1 - pan, 1 + pan]).T))
    direct[start : start + len(sound)] += stereo
    send[start : start + len(sound)] += stereo * wet


@lru_cache(maxsize=None)
def recording(name):
    import warnings

    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", "Chunk .* not understood", wavfile.WavFileWarning)
        rate, x = wavfile.read(sample(name))
    x = x.astype(float)
    if x.ndim == 1:
        x = np.column_stack((x, x))
    x = x[: rate * 8]
    # Remove microphone rumble and leading padding before the attack.
    x = signal.sosfilt(signal.butter(2, 28, "highpass", fs=rate, output="sos"), x, axis=0)
    threshold = np.abs(x).max() * 0.04
    first = np.flatnonzero(abs(x).max(axis=1) > threshold)[0]
    x = x[max(0, first - int(rate * 0.009)) :]
    return rate, x.astype(np.float32)


def note(
    inst,
    at,
    n,
    length,
    gain,
    pan=0.0,
    wet=0.43,
    *,
    attack=0.04,
    end=0.22,
    cutoff=9500,
    bend=0.0,
    swell=0.0,
    speed=1.0,
    reverse=False,
):
    """Resample individual notes, with nonuniform bowing and a short portamento."""
    key = min(SOURCES[inst], key=lambda m: abs(m - n))
    rate, x = recording(SOURCES[inst][key])
    tune = 0.08 if inst == "hp" else 0
    speed *= 2 ** ((n - key + tune + RNG.normal(0, 0.022)) / 12)
    bow = inst in ("cb", "vc", "va", "vn", "solo", "horn")
    advance = 0.072 if bow else 0.014
    skip = RNG.uniform(0.06, 0.28) if bow and bend else 0
    t = time(length + end + advance)
    read_at = t * speed + skip
    if bend:
        read_at += np.cumsum((1 - fade(t, 0.02, 0.16)) * bend * 0.058 * speed / SR)
    pos = rate * read_at
    i = pos.astype(np.int32)
    if i[-1] >= len(x) - 1:
        raise ValueError(f"Insufficient sample duration: {inst} {n}, {length}")
    y = x[i] + (pos - i)[:, None] * (x[i + 1] - x[i])
    if cutoff:
        y = filter_sound(y, cutoff)
    # Equalize sections without clamping the dynamic contours inside each note.
    window = int(SR * (0.95 if bow else 0.09))
    scale = rms(y[:window])
    env = fade(t, 0, attack) * (1 - fade(t, advance + length, t[-1]))
    if swell:
        env *= np.interp(t, [0, length * 0.65, length], [1 - swell, 1 + swell * 0.4, 0.88])
    y *= (env / scale)[:, None]
    if reverse:
        mix(at - length, y[::-1], gain, pan, wet)
    else:
        mix(at - advance + RNG.normal(0, 0.006 if bow else 0.003), y, gain, pan, wet)


def harp(at, n, g, pan=0.0, length=1.5):
    note("hp", at, n, length, g, pan, 0.59, attack=0.005, end=0.35, cutoff=5800)


def crystal(at, n, gain, pan=0.0, length=3.0):
    """Brittle attack, then a falling beating doublet like the rim of a glass."""
    t = time(length)
    phi = TAU * hz(n) * (t - 0.0005 * np.exp(-t * 17))
    y = np.sin(phi) + 0.61 * np.sin(phi * 1.0017 + 0.2)
    for ratio, amp, decay in [(2.012, 0.43, 3), (2.73, 0.2, 8), (4.06, 0.18, 8), (6.05, 0.08, 14)]:
        y += amp * np.sin(phi * ratio) * np.exp(-t * decay)
    y *= fade(t, 0, 0.006) * np.exp(-4 * t / length) * fade(t, length, length * 0.7)
    mix(at, y, gain * 1.24, pan, 0.92)


def pedal(at, n, length, gain, swell=0.0, attack=0.06):
    t = time(length + 0.19)
    p = TAU * hz(n) * t
    vib = 0.6 * np.sin(1.18 * t)
    y = 0.95 * np.sin(p) + 0.52 * np.sin(2 * p + vib) + 0.34 * np.sin(3 * p + 0.3)
    y += 0.22 * np.sin(4 * p - vib) + 0.12 * np.sin(5 * p + vib)
    y = np.tanh(y * 1.2)
    y *= fade(t, 0, attack) * fade(t, length + 0.19, length)
    y *= (1 - swell) + 1.3 * swell * fade(t, 0, length)
    mix(at, y, gain, wet=0.03)


def mallet(at, gain, root=26, *, tail=1.0, metal=False):
    """Acoustic bass drum, skin, low sine body and the subsonic drop."""
    note("drum", at, 60, 1.5 * tail, 1.63 * gain, 0.02, 0.22, attack=0.004, speed=0.8)
    note("stick", at + 0.014, 60, 0.4, 1.14 * gain, -0.24, 0.38, attack=0.003, speed=0.79)
    note("hand", at - 0.008, 60, 0.5, 1.07 * gain, 0.26, 0.24, attack=0.003, speed=0.62)
    if metal:
        note("gong", at, 60, 2.95, 0.39 * gain, -0.18, 0.53, speed=0.58, cutoff=3200)
        note("cymbal", at + 0.025, 60, 2.9, 0.23 * gain, 0.28, 0.54, speed=0.82)
    t = time(tail * 1.45)
    phi = TAU * (hz(root) * t - 1.8 * np.exp(-50 * t) - 0.9 * np.exp(-8 * t))
    y = np.sin(phi) + 0.41 * np.sin(2 * phi) + 0.15 * np.sin(3 * phi)
    y *= fade(t, 0, 0.007) * np.exp(-4.5 * t / tail) * fade(t, t[-1], t[-1] * 0.68)
    mix(at, y, gain * 2.42, wet=0.045)


def tap(at, g, pan):
    note(
        RNG.choice(["stick", "hand", "mute"]),
        at,
        60,
        0.37,
        g * 1.11,
        pan,
        0.51,
        attack=0.004,
        end=0.2,
        cutoff=7900,
        speed=RNG.uniform(0.65, 1.08),
    )


def hiss(t, lo, hi):
    x = RNG.normal(size=len(t))
    x = filter_sound(x, (lo, hi), "bandpass")
    return x / rms(x)


def wing(at, amp, width=1.0, direction=1):
    # A ribbon of air moves across the head. The separate high flutter breaks
    # up into irregular granules as a wing unfurls into the listener's space.
    t = time(1.58 * width)
    u = t / width
    sweep = fade(u, 0, 0.52) * fade(u, 1.58, 0.51)
    closer = np.exp(-(((u - 0.57) / 0.13) ** 2))
    silk = hiss(t, 1250, 8000)
    silk *= 0.75 + 0.50 * np.sin(TAU * (7 * u + 14 * u * u)) + 0.35 * np.sin(TAU * 42 * u)
    y = hiss(t, 80, 320) * sweep + 0.39 * hiss(t, 520, 2300) * sweep**2
    y += 0.28 * silk * (closer + 0.37 * sweep)
    mix(at - 0.56 * width, y, amp, direction * (fade(u, 0.19, 0.96) * 1.6 - 0.8), 0.42)


def gleam(at, gain, pan, n):
    # A stylus point on grain, followed by sympathetic string resonance.
    t = time(0.105)
    click = (0.42 * hiss(t, 3000, 9000) + np.sin(TAU * t * hz(n + 12))) * np.exp(-75 * t)
    mix(at, click * fade(t, 0, 0.0015) * fade(t, 0.10, 0.06), gain * 1.9, pan, 0.21)
    crystal(at + 0.01, n, gain * 0.22, pan, 1.1)


def sweep(end, length, gain):
    """Bow the attack backwards, with an airy high band entering last."""
    t = time(length + 0.23)
    u = t / length
    env = fade(u, 0, 1.05) ** 2 * fade(t, length + 0.23, length)
    y = hiss(t, 98, 275) * env + 0.26 * hiss(t, 800, 5200) * env**3
    mix(end - length, y, gain, 0.45 * np.sin(4 * u), 0.22)
    note("cymbal", end - 0.02, 60, length, gain * 0.29, -0.4, 0.5, end=0.1, attack=0.052, speed=0.66, reverse=True)


def line(at, inst, events, gain, pan, *, octave=0, cutoff=6850):
    """(duration in beats, pitch, stress). Start inside the bow on slurs."""
    previous = 0
    for beats, k, stress in events:
        if k:
            bend = np.clip((previous - k) * 0.16, -0.8, 0.8) if previous else 0.0
            note(
                inst,
                at,
                k + octave,
                beats * 0.5 - 0.035,
                gain * stress,
                pan,
                0.53,
                attack=0.06 if previous else 0.10,
                end=0.17,
                cutoff=cutoff,
                bend=bend,
                swell=0.32 if beats >= 2 else 0.09,
            )
        at += beats * 0.5
        previous = k


def foundation(at, length, chord, gain, swell=0.3):
    """Sub, double bass, cello, viola. Reserve the upper register for the tune."""
    root, bass, cello, viola = chord
    pedal(at, root, length - 0.04, gain * 1.5, swell)
    for inst, n, pan, amp in [("cb", bass, 0.08, 0.76), ("vc", cello, 0.36, 0.66), ("va", viola, -0.42, 0.49)]:
        note(inst, at, n, length - 0.08, gain * amp, pan, cutoff=4200, attack=0.12, end=0.29, swell=swell)


def mechanism(at, pattern, gain, upper=False):
    """Antiphonal spiccato, grouped in threes then twos across the barline."""
    for i, n in enumerate(pattern):
        if not n:
            continue
        g = gain * [1, 0.50, 0.60, 0.93, 0.46, 0.56, 1.02, 0.57, 0.9, 0.56, 0.87, 0.52][i % 12]
        t = at + 0.25 * i + RNG.normal(0, 0.0055)
        note("sp1" if i % 2 else "sp2", t, n, 0.16, g, 0.33, attack=0.008, end=0.146, wet=0.26, cutoff=6700)
        if upper:
            note(
                "sp3" if i % 2 else "sp4",
                t + 0.011,
                n + 19 if n < 43 else n + 12,
                0.13,
                g * 0.74,
                -0.42,
                0.39,
                attack=0.011,
                end=0.12,
            )


def prologue():
    # A thread hangs in the air. Start with a tiny contact, then open the space.
    gleam(0.047, 0.43, -0.1, 81)
    harp(0.11, 50, 0.66, -0.08, 3.0)
    pedal(0.018, 26, 5.92, 1.22, 0.37, 0.62)
    note("cb", 0.07, 38, 5.66, 0.34, 0.19, 0.59, cutoff=1250, attack=0.74, swell=0.62)
    note("va", 0.35, 64, 2.46, 0.19, -0.37, 0.71, cutoff=2600, attack=0.51, swell=0.62)
    note("hp", 2.91, 69, 2.42, 0.42, 0.44, 0.71, reverse=True)
    crystal(0.84, 88, 0.135, 0.47)
    wing(1.21, 0.21, 0.62, -1)
    sweep(3.0, 1.85, 0.37)
    wing(3.0, 0.84, 1.48)
    mallet(3.0, 0.74, tail=1.8)
    for beat, n, g in [(0, 69, 0.82), (1.5, 74, 0.88), (3, 76, 0.68), (4, 70, 0.65), (5, 69, 0.56)]:
        harp(3.0 + beat * 0.5, n, g, -0.21 + beat * 0.08)
        crystal(3.01 + beat * 0.5, n + 12, g * 0.35, 0.25 - beat * 0.08, 2.5)
    note("solo", 3.0, 81, 2.61, 0.18, -0.15, 0.71, attack=0.72, cutoff=3600, swell=0.52)
    wing(4.48, 0.31, 0.73, -1)
    sweep(6.0, 1.42, 0.61)

    # Six-second answer: the drawn circle finds its descending bass line.
    mallet(6.0, 1.17, 34, tail=1.35, metal=True)
    foundation(6, 3, (34, 46, 53, 62), 0.83, 0.48)
    foundation(9, 3, (33, 45, 52, 61), 0.9, 0.48)
    line(
        6,
        "solo",
        [
            (2.5, 69, 0.87),
            (0.5, 67, 0.69),
            (2, 65, 0.81),
            (1, 64, 0.86),
            (2, 62, 0.73),
            (1, 64, 0.87),
            (2, 61, 0.8),
            (1, 57, 0.65),
        ],
        0.51,
        -0.05,
        cutoff=4550,
    )
    for i, n in enumerate([46, 53, 62, 69, 74, 76, 45, 52, 61, 70, 69, 64]):
        harp(6 + i * 0.5, n, 0.71 if i in (0, 6) else 0.38, 0.46 * np.sin(i * 2.6), 1.4)
        if i % 2:
            gleam(6 + i * 0.5, 0.32, 0.61 * np.sin(i), n + 12)
    mechanism(9, [45, 0, 52, 45, 0, 52, 49, 52, 57, 58, 57, 52], 0.42)
    wing(8.94, 0.42, 0.98, -1)
    tap(9, 0.95, 0.3)
    tap(10.5, 0.71, -0.28)
    sweep(12.0, 2.37, 0.69)


def workshop():
    mallet(12, 1.04, tail=0.78)
    for i, n in enumerate([74, 81, 77, 76, 74, 69, 72, 79, 76, 74, 72, 67]):
        # Off-centre pencil scratches with a dry mechanical catch.
        at = 12 + i * 0.5
        width = [0.24, 0.38, 0.12, 0.18, 0.28, 0.21, 0.34, 0.16, 0.13, 0.23, 0.22, 0.33][i]
        t = time(width)
        rasp = hiss(t, 1380 + 270 * (i % 4), 7900) * fade(t, 0, 0.033) * fade(t, width, width * 0.42)
        pan = np.sin(i * 0.85) * 0.61
        mix(at + 0.052, rasp * (1 + 0.48 * np.sin(t * (97 + i * 9))), 0.155 if i < 6 else 0.094, pan, 0.11)
        gleam(at, 0.55, pan, n)
        harp(at, n - 12, 0.45, pan * 0.46, 0.85)
    mechanism(12, [38, 45, 50, 38, 53, 50, 45, 50, 53, 50, 45, 40], 0.87)
    mechanism(15, [36, 43, 48, 36, 52, 48, 43, 48, 52, 48, 43, 40], 0.96, True)
    foundation(12, 3, (26, 38, 57, 65), 0.64)
    foundation(15, 3, (24, 36, 55, 64), 0.73)
    for j in (0, 1.5, 3.0, 4.5, 5.5):
        tap(12 + j, 0.83 if j < 4 else 1.03, 0.44 * np.cos(j * 3))
    line(
        13.5,
        "vc",
        [(1, 50, 0.87), (1.5, 57, 1), (0.5, 53, 0.83), (3, 52, 0.88), (1, 55, 0.97), (2, 60, 1.0)],
        0.65,
        0.08,
        cutoff=3800,
    )
    wing(15, 0.39, 0.57)
    sweep(18, 2.15, 0.89)


def vault():
    mallet(18, 1.48, 34, metal=True)
    foundation(18, 3, (34, 46, 53, 62), 1.07)
    foundation(21, 1.5, (27, 39, 58, 67), 1.05)
    foundation(22.5, 1.5, (33, 45, 52, 61), 1.14)
    mechanism(18, [46, 53, 57, 58, 57, 53, 46, 53, 50, 53, 57, 62], 1.03, True)
    mechanism(21, [39, 46, 51, 55, 58, 62, 45, 52, 57, 58, 61, 64], 1.17, True)
    line(
        18, "horn", [(3, 50, 0.76), (2, 53, 0.84), (1, 57, 0.83), (3, 58, 0.97), (2, 57, 1), (1, 52, 0.85)], 0.73, -0.15
    )
    line(18, "vn", [(4, 69, 1), (2, 70, 0.86), (2, 74, 1), (1, 75, 0.93), (3, 76, 1)], 0.47, -0.29)
    for t, g in [(18, 0.57), (19.5, 0.48), (21, 0.52), (22, 0.43), (22.5, 0.51), (23, 0.55), (23.5, 0.46)]:
        wing(t, g, 0.715 if t < 22 else 0.41, 1 if t % 2 else -1)
        tap(t, g * 2.18, 0.43 * np.cos(t * 2))
    mallet(21, 1.21, 27)
    for i in range(9):
        tap(23 + i / 9, 0.42 + i * 0.127, 0.54 * (-1) ** i)
    sweep(24.0, 2.89, 1.21)


def circuit():
    mallet(24, 1.65, 26, metal=True)
    foundation(24, 3, (26, 38, 53, 69), 1.12)
    foundation(27, 3, (29, 41, 60, 69), 1.05)
    mechanism(24, [38, 45, 0, 50, 53, 0, 57, 50, 45, 50, 53, 57], 0.89, True)
    mechanism(27, [41, 48, 0, 53, 57, 0, 60, 57, 53, 48, 52, 53], 1.0, True)
    line(
        24,
        "vn",
        [
            (1.5, 69, 1),
            (1.5, 74, 0.94),
            (1, 76, 1),
            (1, 70, 0.86),
            (1, 69, 0.89),
            (2.5, 72, 1),
            (0.5, 74, 0.8),
            (1, 69, 0.9),
            (1, 67, 0.91),
            (1, 65, 0.81),
        ],
        0.78,
        -0.18,
    )
    line(24, "vc", [(3, 50, 0.82), (1, 52, 0.72), (2, 53, 0.81), (3, 57, 0.83), (1, 55, 0.93), (2, 53, 1)], 0.81, 0.14)
    for i, n in enumerate(
        [62, 69, 74, 77, 76, 74, 69, 74, 82, 81, 74, 69, 65, 69, 72, 77, 79, 81, 84, 81, 79, 77, 72, 69]
    ):
        at = 24 + i * 0.25
        pan = 0.68 * np.sin(i * 0.78)
        harp(at, n, 0.57 if i % 3 == 0 else 0.46, pan, 1.0)
        gleam(at, 0.6 if i % 3 == 0 else 0.35, -pan, n if n > 75 else n + 12)
    for offset in (1.5, 2.5, 2.75, 3.0, 4.5, 5.0, 5.5):
        tap(24 + offset, 1.5 if offset in [1.5, 3.0, 4.5] else 0.98, 0.35 * np.sin(offset * 4))
    mallet(27, 1.07, 29)
    wing(26.98, 0.54, 0.69, -1)
    sweep(30, 2.2, 1.02)


def sidereal():
    mallet(30, 1.49, 34, metal=True)
    foundation(30, 2, (34, 46, 53, 62), 0.97)
    foundation(32, 2, (27, 39, 58, 67), 1.1)
    foundation(34, 2, (33, 45, 52, 61), 1.23)
    line(
        30,
        "solo",
        [(1.5, 69, 1), (1.5, 74, 0.95), (1, 76, 0.92), (2, 79, 1), (2, 77, 0.93), (4, 76, 0.91)],
        0.72,
        -0.11,
    )
    line(30, "vn", [(4, 74, 0.94), (4, 75, 1), (4, 81, 0.9)], 0.49, 0.25)
    line(30, "horn", [(4, 53, 1), (4, 55, 0.9), (4, 57, 1)], 0.77, -0.19)
    for j, scale in enumerate(
        [
            [46, 53, 57, 62, 65, 69, 74, 77, 81, 86],
            [51, 55, 58, 62, 67, 70, 74, 75, 79, 82, 86],
            [45, 52, 57, 61, 64, 70, 73, 76, 81, 85, 88, 93],
        ]
    ):
        for i, n in enumerate(scale):
            at = 30 + 2 * j + 2 * (i / len(scale)) ** 0.82
            pan = (i / len(scale) - 0.5) * 1.32
            if n <= 85:
                harp(at, n, 0.62 if i % 3 else 0.82, pan, 0.74)
            crystal(at, n, 0.22 if i % 3 else 0.36, -pan, 1.22)
        wing(30 + j * 2, 0.65, 0.99, (-1) ** j)
        if j:
            mallet(30 + 2 * j, 1.13, [34, 27, 33][j])
    sweep(36.0, 3.4, 1.17)
    # Tiny points of light after the long ascent.
    mallet(36, 0.96, 26, tail=1.82)
    note("hp", 36.0, 50, 2.98, 0.83, -0.17, 0.68)
    note("vn", 36.0, 81, 3.35, 0.24, 0.04, 0.8, attack=0.31, swell=0.41, cutoff=3600)
    pedal(36, 26, 2.98, 0.74)
    for i, n in enumerate([74, 81, 88, 89, 86, 81, 77, 76, 74, 69, 64]):
        at = 36 + i * 0.333
        pan = 0.61 * np.cos(i * 1.8)
        harp(at, n - 12, 0.57, pan, 0.84)
        crystal(at, n, 0.4 if i % 2 == 0 else 0.28, -pan, 1.14)
        gleam(at, 0.34, pan, n)
    wing(39.42, 0.14, 0.76, -1)
    gleam(40.27, 0.19, 0.03, 81)
    crystal(40.31, 81, 0.125, 0.14, 1.56)
    note("hp", 41.96, 74, 1.19, 0.42, 0.02, 0.43, reverse=True)
    sweep(42.0, 0.92, 1.19)


def apotheosis():
    foundation(42, 3, (26, 38, 57, 65), 1.35)
    foundation(45, 3, (34, 46, 53, 62), 1.48)
    foundation(48, 1.5, (31, 43, 58, 65), 1.54)
    foundation(49.5, 1.5, (27, 39, 58, 67), 1.52)
    foundation(51, 1.5, (33, 45, 52, 62), 1.53)
    foundation(52.5, 1.27, (33, 45, 52, 61), 1.69)
    theme = [
        (1.5, 69, 1),
        (1.5, 74, 0.95),
        (1, 76, 1),
        (1, 70, 0.94),
        (1, 69, 0.89),
        (2, 77, 1),
        (1, 76, 0.94),
        (1.5, 74, 1),
        (0.5, 72, 0.88),
        (1, 69, 0.84),
        (1.5, 70, 1),
        (0.5, 69, 0.95),
        (1, 67, 0.95),
        (2, 75, 1),
        (1, 74, 0.97),
        (2, 76, 1),
        (0.5, 77, 0.84),
        (0.5, 79, 0.8),
        (2.4, 81, 1),
    ]
    line(42, "vn", theme, 1.12, -0.29, cutoff=8300)
    line(42, "solo", theme, 0.67, 0.14, cutoff=6100)
    line(42, "vc", theme, 1.0, 0.32, octave=-12)
    line(
        42,
        "horn",
        [(3, 50, 1), (3, 53, 1), (4, 58, 0.93), (2, 57, 1), (3, 55, 1), (3, 58, 1), (3, 62, 0.93), (2.5, 61, 1)],
        1.1,
        -0.17,
        cutoff=5700,
    )
    line(45, "vn", [(6, 81, 0.79), (3, 79, 0.86), (3, 82, 0.83), (3, 86, 0.8), (2.5, 85, 0.82)], 0.68, 0.38)
    patterns = [
        [38, 45, 50, 38, 53, 50, 45, 50, 53, 50, 45, 40],
        [46, 53, 57, 58, 57, 53, 46, 53, 50, 53, 57, 62],
        [43, 50, 55, 58, 55, 50, 39, 46, 51, 55, 58, 62],
        [45, 52, 57, 62, 57, 52, 45, 52, 57, 61, 64, 0],
    ]
    for step, (pat, root) in enumerate(zip(patterns, [26, 34, 31, 33])):
        at = 42 + step * 3
        mechanism(at, pat, 1.37, True)
        mallet(at, 2.16, root, tail=1.21, metal=step != 1)
        if step != 3:
            mallet(at + 1.5, 1.46, root if step < 2 else 27, tail=0.82)
            wing(at + 2.87, 0.69, 0.68, -1 if step % 2 else 1)
        for beat in ([1.5, 2, 2.5, 3, 3.75, 4.5, 5, 5.5] if step != 3 else [1, 1.5, 2, 3, 3.5, 4, 4.5, 4.75, 5]):
            tap(at + beat * 0.5, 1.86 if beat % 1.5 == 0 else 1.13, 0.46 * np.cos(beat * 4))
    for offset, n in zip([0, 0.75, 1.5, 3, 4.5, 6, 7.5, 9, 10.5], [81, 86, 88, 89, 86, 82, 87, 88, 93]):
        crystal(42 + offset, n, 0.56, RNG.uniform(-0.58, 0.58), 2.0)
    sweep(48.0, 1.89, 0.71)
    sweep(53.66, 2.56, 1.21)

    # Reverse the minor third to a major third as the final seal arrives.
    mallet(54, 2.18, 26, tail=2.2, metal=True)
    pedal(54, 26, 4.48, 1.92, attack=0.017)
    for inst, n, amp, pan in [
        ("cb", 38, 0.91, 0.05),
        ("vc", 57, 0.81, 0.36),
        ("horn", 50, 0.86, -0.23),
        ("va", 66, 0.68, -0.08),
        ("vn", 74, 0.77, -0.4),
        ("solo", 81, 0.45, 0.24),
    ]:
        note(inst, 54, n, 1.83, amp, pan, 0.72, attack=0.035, end=2.22, cutoff=5100)
    for i, n in enumerate([50, 57, 66, 69, 74, 76, 81]):
        harp(54 + i * 0.037, n, 0.78, -0.44 + i * 0.14, 2.4)
    wing(54.18, 0.69, 1.21)
    for i, n in enumerate([69, 74, 76]):
        harp(56 + i * 0.72, n, 0.56 - i * 0.07, 0.03, 1.69)
        crystal(56 + i * 0.72, n + 12, 0.25 - i * 0.04, (-1) ** i * 0.32, 2.2)
    gleam(58.05, 0.26, 0.0, 86)


def wake():
    # A detuned low reed follows the moving line. Add a cluster of high,
    # slowly inharmonic bell grains where the current turns into stars.
    for at, root, length, gain in [
        (6, 34, 1.62, 0.46),
        (12, 26, 0.86, 0.53),
        (15, 24, 1.2, 0.47),
        (18, 34, 1.72, 0.74),
        (21, 27, 1.25, 0.78),
        (22.5, 33, 1.28, 0.52),
        (24, 26, 2.5, 0.81),
        (27, 29, 2.28, 0.94),
        (30, 34, 1.7, 0.74),
        (32, 27, 1.62, 0.69),
        (34, 33, 1.86, 0.75),
        (42, 26, 1.71, 1.24),
        (45, 34, 2.28, 1.29),
        (48, 31, 1.46, 1.31),
        (49.5, 27, 1.31, 1.32),
        (51, 33, 2.61, 1.42),
        (54, 26, 3.1, 0.95),
    ]:
        t = time(length)
        p = TAU * hz(root) * (t - 0.0016 * np.exp(-23 * t))
        breath = 0.42 + 0.13 * np.cos(4 * TAU * t) + 0.31 * np.exp(-3.0 * t)
        distortion = (np.sin(2 * p) + 0.33 * np.sin(7 * p + 0.6) + 0.53 * np.sin(3.011 * p)) * breath
        y = np.tanh(2.3 * distortion) * fade(t, 0, 0.026) * fade(t, length, length * 0.35)
        mix(at, y, gain, 0.0, 0.11)
    for at, chord, scale in [
        (3, [81, 86, 88], 0.54),
        (6, [82, 86, 89], 0.42),
        (24, [81, 86, 88, 89], 0.61),
        (30, [81, 82, 86, 89], 0.91),
        (32, [82, 86, 87, 91], 0.92),
        (34, [81, 85, 88, 94], 1.0),
        (36, [81, 86, 88, 89, 93], 0.75),
        (48, [79, 82, 86, 89, 91], 0.94),
        (54, [81, 86, 88, 90], 0.91),
    ]:
        for i in range(24):
            n = RNG.choice(chord) + RNG.normal(0, 0.13)
            crystal(
                at + RNG.uniform(0, 1.48),
                n,
                scale * RNG.uniform(0.033, 0.109),
                RNG.uniform(-0.95, 0.95),
                RNG.uniform(0.18, 0.78),
            )


def hall():
    # Broadband stone early reflections, followed by a dense stereo tail.
    t = time(4.42)
    early = [(0.024, 0.32), (0.037, 0.24), (0.054, 0.18), (0.072, 0.13), (0.100, 0.12)]
    diffuse = np.zeros_like(send)
    for channel in (0, 1):
        ir = np.zeros_like(t)
        for lo, hi, rt60, amount in [(130, 530, 3.7, 0.218), (530, 3700, 3.24, 0.45), (3700, 10100, 2.1, 0.22)]:
            band = hiss(t, lo, hi) * np.exp(-6.908 * t / rt60) * fade(t, 0.026, 0.11)
            ir += band * amount / np.linalg.norm(band)
        for sec, vol in early:
            i = int((sec + RNG.uniform(-0.006, 0.006)) * SR)
            ir[i] += vol * RNG.choice([-1, 1])
        source = 0.73 * send[:, channel] + 0.27 * send[:, 1 - channel]
        source = filter_sound(filter_sound(source, 132, "highpass"), 7200)
        diffuse[:, channel] = signal.oaconvolve(source, ir)[: len(send)]
    return diffuse


def master():
    t = time(60)
    audio = direct + hall()
    # Articulate the paper fibres and mallet attacks above the brass.
    audio += 0.47 * filter_sound(audio, 4400, "highpass")
    audio = filter_sound(audio, 26, "highpass")
    # Let the orchestra take a breath before each group of strokes.
    for hit in (18, 21, 24, 27, 30, 32, 34, 36, 43.5, 45, 46.5, 48, 49.5, 51, 52.5):
        i = round(hit * SR)
        width = round(0.15 * SR)
        x = np.linspace(0, 1, width)
        audio[i - width : i] *= (1 - 0.33 * fade(x, 0, 0.6) * fade(x, 1, 0.78))[:, None]
    # The gap before the full orchestra is part of the score.
    gain = np.interp(
        t,
        [0, 3, 6, 11.8, 12, 18, 24, 30, 35.97, 36, 39.6, 40, 40.21, 41.6, 42, 48, 51, 53.62, 53.89, 54, 56, 58, 60],
        [
            1.33,
            1.3,
            1.25,
            1.12,
            1.14,
            1.02,
            1.05,
            1.08,
            1.02,
            1.26,
            1.27,
            0.11,
            0.79,
            0.9,
            0.99,
            1.0,
            1.0,
            1.0,
            0.19,
            0.97,
            0.93,
            0.98,
            0.35,
        ],
    )
    audio *= (gain * fade(t, 0, 0.02) * fade(t, 59.96, 57.6))[:, None]
    meter = pyln.Meter(SR)
    level = meter.integrated_loudness(audio)
    audio *= 10 ** ((-13.8 - level) / 20)
    # A linked stereo limiter. Ease peaks before quantizing.
    peak = abs(audio).max(axis=1)
    envelope = ndimage.maximum_filter1d(peak, int(SR * 0.071), origin=int(SR * 0.027))
    reduction = np.minimum(1, 0.83 / np.maximum(envelope, 0.00001))
    reduction = ndimage.uniform_filter1d(reduction, int(0.011 * SR))
    audio *= reduction[:, None]
    print(
        "Loudness %.2f LUFS, peak %.2f dBFS, max gain reduction %.2f dB"
        % (meter.integrated_loudness(audio), 20 * np.log10(abs(audio).max()), -20 * np.log10(reduction.min()))
    )
    ROOT.mkdir(exist_ok=True, parents=True)
    wavfile.write(ROOT / "score.wav", SR, np.rint(audio * 2147483647).astype(np.int32))


if __name__ == "__main__":
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("--samples", type=Path, default=ROOT / "vsco", help="Cache for the instrument notes")
    library = cli.parse_args().samples
    library.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(5) as workers:
        list(workers.map(fetch, (name for group in SOURCES.values() for name in group.values())))
    for section in [prologue, workshop, vault, circuit, sidereal, apotheosis, wake, master]:
        print(section.__name__, flush=True)
        section()
