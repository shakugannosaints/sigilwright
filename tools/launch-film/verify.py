"""Check both 42-second launch masters. Usage: py -3.12 verify.py zh.mp4 en.mp4"""

import argparse
import json
import subprocess
from fractions import Fraction
from pathlib import Path

import imageio_ffmpeg
import numpy as np

FPS = 60
SECONDS = 42
SHARED = 38 * FPS
HOLD = 2 * FPS


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def inspect(path):
    result = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-of",
            "json",
            "-show_data_hash",
            "sha256",
            "-show_entries",
            "stream:packet=stream_index,pts,duration,data_hash:format=format_name,duration",
            str(path),
        ]
    )
    probe = json.loads(result)
    container = probe["format"]
    require("mp4" in container["format_name"].split(","), f"{path}: expected MP4")
    require(abs(float(container["duration"]) - SECONDS) < 1 / FPS, f"{path}: expected 42 s")

    def track(kind, **spec):
        tracks = [s for s in probe["streams"] if s["codec_type"] == kind]
        require(len(tracks) == 1, f"{path}: expected one {kind} track")
        stream = tracks[0]
        for key, expected in spec.items():
            require(
                stream.get(key) == expected, f"{path}: expected {key}={expected}, found {stream.get(key)}"
            )
        packets = sorted(
            (p["pts"], p["duration"], p["data_hash"])
            for p in probe["packets"]
            if p["stream_index"] == stream["index"]
        )
        return Fraction(stream["time_base"]), packets

    tick, video = track(
        "video",
        codec_name="h264",
        width=1920,
        height=1080,
        pix_fmt="yuv420p",
        color_range="tv",
        color_space="bt709",
        color_transfer="bt709",
        color_primaries="bt709",
    )
    # Compare presentation order, not decode order (B-frames).
    require(len(video) == FPS * SECONDS, f"{path}: found {len(video)} frames, expected 2520")
    for i, (pts, duration, _) in enumerate(video):
        require(
            pts * tick * FPS == i and duration * tick * FPS == 1,
            f"{path}: frame {i} is off the 60 fps grid",
        )

    _, audio = track(
        "audio",
        codec_name="aac",
        sample_rate="48000",
        channel_layout="stereo",
        time_base="1/48000",
        start_pts=0,
    )
    # AAC priming packets may precede zero and the last block can be padded.
    require(
        audio and audio[0][0] <= 0 and abs(audio[-1][0] + audio[-1][1] - SECONDS * 48000) < 1024,
        f"{path}: incomplete or overlong audio",
    )
    require(
        all(p[0] + p[1] == q[0] for p, q in zip(audio, audio[1:])), f"{path}: discontinuous AAC timestamps"
    )
    return [digest for _, _, digest in video[:SHARED]], audio


def decode(path, language):
    # Decode from the start. Only the last four seconds need to cross the pipe.
    raw = subprocess.check_output(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-i",
            str(path),
            "-map",
            "0:v:0",
            "-vf",
            f"trim=start_frame={SHARED},scale=320:180:flags=area,format=gray",
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "pipe:1",
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-",
        ]
    )
    require(len(raw) == (FPS * SECONDS - SHARED) * 180 * 320, f"{path}: decoded frame count mismatch")
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 180, 320)
    # Allow minor H.264 quantization differences across the final hold.
    drift = np.abs(frames[-HOLD:].astype(np.int16) - frames[-1]).mean(axis=(1, 2)).max()
    require(drift < 0.75, f"{path}: unstable title card, max frame MAE {drift:.3f}")
    print(f"{language} {path}: decoded 2520 frames, 40-42s max frame MAE {drift:.3f}")
    return frames[:, 48:132, 64:256].astype(np.int16)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zh", type=Path)
    parser.add_argument("en", type=Path)
    args = parser.parse_args()
    zh, zh_audio = inspect(args.zh)
    en, en_audio = inspect(args.en)
    require(zh == en, "The first 38 s have different video packets")
    require(zh_audio == en_audio, "AAC packets or timestamps differ")
    delta = np.abs(decode(args.zh, "ZH") - decode(args.en, "EN")).mean(axis=(1, 2))
    # Tail encoding is independent. Look for visible changes around the title reveal.
    require(delta[: FPS // 2].max() < 1.5, "Visible differences before 38.5 s")
    require(delta[-1] > 2, "The two title cards are too similar")
    first = (SHARED + np.argmax(delta > 0.4)) / FPS
    print(f"Shared 38 s and identical AAC. Title divergence at {first:.3f} s, final MAE {delta[-1]:.2f}.")


if __name__ == "__main__":
    main()
