"""Render native game plates and the locked stereo soundtrack."""

import argparse
import json
import subprocess
from contextlib import ExitStack
from pathlib import Path

import cv2
import imageio_ffmpeg

from edit import Edit
from timeline import SHOTS


class Plate:
    def __init__(self, plates, name):
        self.name = name
        self.meta = json.loads((plates / (name + ".json")).read_text("utf-8"))
        self.video = cv2.VideoCapture(
            str(plates / (name + ".mp4")), cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, 2]
        )
        self.index = -1
        if not self.video.isOpened():
            raise OSError(f"Missing camera plate {name}")
        assert round(self.video.get(cv2.CAP_PROP_FRAME_COUNT)) == len(self.meta["pointer"])
        assert (
            round(self.video.get(cv2.CAP_PROP_FRAME_WIDTH))
            == self.meta["viewport"]["width"] * self.meta["density"]
        )

    def read(self, t):
        index = min(int(t * self.meta["fps"] + 1e-7), len(self.meta["pointer"]) - 1)
        if self.index == -1 and index:
            self.video.set(cv2.CAP_PROP_POS_FRAMES, index)
            self.index = index - 1
        if index == self.index:
            return self.frame
        while self.index < index:
            if not self.video.grab():
                raise IOError(f"{self.name} ended at {self.index}")
            self.index += 1
        ok, self.frame = self.video.retrieve()
        if not ok:
            raise IOError(f"Could not decode {self.name} at {index}")
        return self.frame


def render(plates, output, width=1920, fps=60):
    output.parent.mkdir(parents=True, exist_ok=True)
    cv2.setNumThreads(3)
    editor = Edit(width)
    previous = None
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    soundtrack = plates / "soundtrack.m4a"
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
        "title=法阵工学",
        "-movflags",
        "+faststart",
        str(output),
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        try:
            elapsed = 0
            for shot in SHOTS:
                with ExitStack() as stack:
                    streams = []
                    for name in shot.plates:
                        source = Plate(plates, name)
                        stack.callback(source.video.release)
                        streams.append(source)
                    records = [s.meta for s in streams]
                    start = round(elapsed * fps / 60)
                    end = round((elapsed + shot.frames) * fps / 60)
                    for i in range(end - start):
                        u = i / (end - start)
                        t = shot.source_time(u)
                        frames = [s.read(t) for s in streams]
                        picture = editor.compose(shot, frames, records, u, t, previous)
                        encoder.stdin.write(memoryview(picture))
                    previous = picture.copy()
                    elapsed += shot.frames
                print(shot.name, flush=True)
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
    name = "Sigilwright-Gameplay-Preview.mp4" if args.preview else "Sigilwright-Gameplay-Cut.mp4"
    render(
        args.plates,
        args.out or base / "output" / name,
        960 if args.preview else 1920,
        24 if args.preview else 60,
    )
