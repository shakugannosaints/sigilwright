"""Cut the two Mechanical Wink recordings to picture with a shared, sparse Foley stem."""

import argparse
import json
import shutil
from pathlib import Path

import numpy as np

from instruments import RATE, add, bus, grain, room
from score import integrated, write_wav
from suno_cuts import SAMPLES, mux_score, stereo
from timeline import SHOTS

ASSETS = Path(__file__).resolve().parent / "assets" / "workshop"


def pencil(track, rng, meta, shot, first, release):
    end = meta["cues"][release]
    down = max(e["frame"] for e in meta["events"] if e["action"] == "down" and e["frame"] < end)
    start = shot.event_frame(down / meta["fps"])
    length = shot.event_frame(end / meta["fps"]) - start
    f = np.arange(start, start + length + 1)
    source = np.asarray(meta["pointer"])
    raw_frame = meta["fps"] * shot.source_time(f / shot.frames)
    xy = np.column_stack([np.interp(raw_frame, np.arange(len(source)), source[:, ch]) for ch in (0, 1)])
    # Use the moving tip alone. Still exposures, button presses and lifts do not add attacks.
    travel = np.linalg.norm(np.diff(xy, axis=0), axis=1)
    speed = np.convolve(np.pad(travel, (2, 2), mode="edge"), [0.10, 0.22, 0.36, 0.22, 0.10], "valid")
    duration = length / 60
    t = np.arange(round(duration * RATE)) / RATE
    pressure = np.interp(t * 60, np.arange(length), speed / speed.max()) ** 0.72
    edges = np.sin(np.pi / 2 * np.minimum(t / 0.058, 1)) ** 2
    edges *= np.sin(np.pi / 2 * np.minimum((duration - t) / 0.10, 1)) ** 2
    paper = grain(rng, duration, 410, 1680)
    add(track, (first + start) / 60, paper * pressure * edges, 0.023, -0.12)


def light_effects(plates):
    track = bus()
    rng = np.random.default_rng(27041)
    touch = stereo(ASSETS / "touch.flac")
    seat = stereo(ASSETS / "seat.flac")
    touch = touch / np.max(abs(touch))
    seat = seat / np.max(abs(seat))
    first = 0
    for shot in SHOTS:
        if shot.name in ("nib", "petals", "wash", "wash-more", "circuit", "stamp"):
            meta = json.loads((plates / (shot.plates[0] + ".json")).read_text("utf-8"))
            if shot.name in ("nib", "petals"):
                pencil(track, rng, meta, shot, first, "triangle" if shot.name == "nib" else "petals")
            else:
                if shot.name.startswith("wash"):
                    # Only the first filled cell and the final center mark receive a contact.
                    cue = meta["cues"]["face0" if shot.name == "wash" else "face8"]
                    raw = next(
                        e["frame"] for e in meta["events"] if e["action"] == "up" and e["frame"] >= cue
                    )
                    sound, peak, pan = touch, 0.039, 0.08
                elif shot.name == "circuit":
                    raw = meta["cues"]["connect"]
                    sound, peak, pan = touch, 0.049, 0.15
                else:
                    raw = next(e["frame"] for e in meta["events"] if e["action"] == "up")
                    sound, peak, pan = seat, 0.069, 0
                at = (first + shot.event_frame(raw / meta["fps"])) / 60
                add(track, at, sound, peak, pan)
        first += shot.frames
    # Absolute stem level, independent of how loud either music file was mastered.
    gain = min(10 ** ((-36.5 - integrated(track)) / 20), 10 ** (-23 / 20) / np.max(abs(track)))
    return track * np.float32(gain)


def first_take(path):
    # The note emerging after the rest begins at 26.492; the first note of the track is at .21.
    start = round(0.092 * RATE)
    music = stereo(path)[start : start + SAMPLES].copy()
    # The recording has an active coda. Bring it down gently under the title.
    t = np.arange(SAMPLES) / RATE
    music *= (10 ** (np.interp(t, [0, 28.9, 30.1, 32], [0, 0, -2.3, -2.8]) / 20))[:, None]
    return music


def second_take(path):
    # Leave the performance at its recorded tempo up to the last upbeat.
    source = stereo(path)
    lead = round(0.030 * RATE)
    music = bus()
    until = round(29.089 * RATE)
    music[lead : until + lead] = source[:until]
    # One beat of breathing room gives the final answer to the title. The tail of
    # the preceding note continues into that rest in a short, filtered room.
    decay_start = round(28.66 * RATE) + lead
    bridge = music[decay_start : round(29.60 * RATE)].copy()
    fade = round(0.057 * RATE)
    end = until + lead - decay_start
    bridge[end - fade : end] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None] ** 2
    music[decay_start : decay_start + len(bridge)] = bridge + 0.28 * room(bridge)

    final_at = round(29.60 * RATE)
    cue = round(29.103 * RATE)
    preroll = round(0.017 * RATE)
    attack = round(0.225 * RATE)
    blend = round(0.065 * RATE)
    title = source[cue - preroll : cue + attack + blend].copy()
    title[:preroll] *= np.sin(np.linspace(0, np.pi / 2, preroll))[:, None] ** 2
    music[final_at - preroll : final_at + attack + blend] += title
    # Stretch only the ringing decay. The original articulation plays on the title frame.
    tail_end = SAMPLES - final_at - attack
    rate = (len(source) - cue - attack) / (tail_end + round(0.04 * RATE))
    tail = stereo(path, f"atrim=start_sample={cue+attack},atempo={rate},apad,atrim=end_sample={tail_end}")
    weight = np.sin(np.linspace(0, np.pi / 2, blend))[:, None] ** 2
    splice = final_at + attack
    music[splice : splice + blend] = music[splice : splice + blend] * (1 - weight) + tail[:blend] * weight
    music[splice + blend :] = tail[blend:]
    return music


def render(plates, music_dir, picture, output):
    output.mkdir(parents=True, exist_ok=True)
    effects = light_effects(plates)
    fx_pcm = np.rint(effects * 8388607).astype(np.int32)
    write_wav(output / "轻音效.wav", fx_pcm)
    print(f"Effects {integrated(effects):.1f} LUFS, {20*np.log10(np.max(abs(effects))):.1f} dBFS", flush=True)
    for title, arrange in [("The Mechanical Wink", first_take), ("The Mechanical Wink (1)", second_take)]:
        music = arrange(music_dir / (title + ".wav"))
        music[:240] *= np.sin(np.linspace(0, np.pi / 2, 240))[:, None] ** 2
        fade = round(0.48 * RATE)
        music[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None] ** 2
        # Match the music, leaving the foley at identical absolute level in both versions.
        music *= 10 ** ((-17.9 - integrated(music)) / 20)
        music_pcm = np.rint(music * 8388607).astype(np.int32)
        mux_score(picture, output / (title + ".mp4"), music_pcm + fx_pcm)
        print(title, flush=True)
    shutil.copyfile(ASSETS / "Suno-prompt.txt", output / "Suno提示词.txt")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "plates", type=Path, help="the captured edit's plates directory with its gesture JSON files"
    )
    cli.add_argument("music_dir", type=Path, help="the directory containing the two original WAV recordings")
    cli.add_argument("picture", type=Path, help="the locked 32-second gameplay film")
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    render(args.plates, args.music_dir, args.picture, args.output)
