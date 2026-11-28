"""Render the actual recorded plates, timed captions, original score and foley."""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import imageio_ffmpeg

from edit import Edit
from score import SHOTS, write_score


def render(plates, output, width=1920, fps=60):
    output.parent.mkdir(parents=True, exist_ok=True)
    cv2.setNumThreads(3)
    editor = Edit(width)
    previous = None
    with tempfile.TemporaryDirectory(prefix="render-", dir=output.parent) as temp:
        audio = Path(temp) / "score.wav"
        write_score(plates, audio)
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        soundtrack = Path(temp) / "soundtrack.m4a"
        # Master the complete score before streaming images. This keeps the
        # audio filter's processing independent of the pace of the video pipe.
        subprocess.run(
            [
                ffmpeg,
                "-nostdin",
                "-y",
                "-v",
                "error",
                "-i",
                str(audio),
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
                str(soundtrack),
            ],
            check=True,
        )
        cmd = [
            ffmpeg,
            "-nostdin",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pixel_format",
            "bgr24",
            "-video_size",
            f"{width}x{editor.h}",
            "-framerate",
            str(fps),
            "-i",
            "pipe:0",
            "-i",
            str(soundtrack),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-vf",
            "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
            "-c:v",
            "libx264",
            "-threads",
            "6",
            "-preset",
            "fast",
            "-crf",
            "16",
            "-g",
            str(fps * 2),
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-colorspace",
            "bt709",
            "-color_range",
            "tv",
            "-c:a",
            "copy",
            "-metadata",
            "title=法阵工学 · 实机玩法宣传片",
            "-movflags",
            "+faststart",
            str(output),
        ]
        with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
            try:
                for name, seconds in SHOTS:
                    meta = json.loads((plates / (name + ".json")).read_text("utf-8"))
                    video = cv2.VideoCapture(str(plates / (name + ".mp4")))
                    try:
                        assert video.isOpened() and round(video.get(cv2.CAP_PROP_FRAME_COUNT)) == len(
                            meta["pointer"]
                        )
                        assert len(meta["pointer"]) == round(seconds * meta["fps"])
                        assert (
                            int(video.get(cv2.CAP_PROP_FRAME_WIDTH))
                            == meta["viewport"]["width"] * meta["density"]
                        )
                        assert (
                            int(video.get(cv2.CAP_PROP_FRAME_HEIGHT))
                            == meta["viewport"]["height"] * meta["density"]
                        )
                        index = -1
                        for i in range(round(seconds * fps)):
                            t = i / fps
                            requested = min(int(t * meta["fps"] + 1e-7), len(meta["pointer"]) - 1)
                            while index < requested:
                                if not video.grab():
                                    raise IOError(f"Short plate {name} at {index}")
                                index += 1
                            ok, source = video.retrieve()
                            if not ok:
                                raise IOError(f"Decoding {name} frame {index} failed")
                            frame = editor.compose(name, source, meta, t, previous)
                            encoder.stdin.write(memoryview(frame))
                        previous = frame.copy()
                        print(name, flush=True)
                    finally:
                        video.release()
            finally:
                encoder.stdin.close()
            if encoder.wait():
                raise RuntimeError("FFmpeg did not complete the render")


if __name__ == "__main__":
    base = Path(__file__).resolve().parent
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--plates", type=Path, default=base / "plates")
    cli.add_argument("--out", type=Path)
    cli.add_argument("--preview", action="store_true", help="960 × 540, 24 fps")
    args = cli.parse_args()
    name = "Sigilwright-Gameplay-Preview.mp4" if args.preview else "Sigilwright-Gameplay.mp4"
    render(
        args.plates,
        args.out or base / "output" / name,
        960 if args.preview else 1920,
        24 if args.preview else 60,
    )
