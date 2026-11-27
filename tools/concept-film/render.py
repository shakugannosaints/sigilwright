"""Render a frame-addressable concept film with CPU Skia and an FFmpeg raw-video pipe."""

import argparse
from pathlib import Path
import subprocess
import tempfile

import imageio_ffmpeg
import numpy as np
import skia

from drawing import W, H, PAPER
from plates import cut_disc, registration, still_wind
from score import compose
from timeline import BEAT, FRAMES, FPS, HOLD, LENGTH, STILLS


class Film:
    def __init__(self, width, height):
        self.pixels = np.empty((height, width, 4), np.uint8)
        info = skia.ImageInfo.Make(
            width, height, skia.ColorType.kBGRA_8888_ColorType, skia.AlphaType.kPremul_AlphaType
        )
        self.surface = skia.Surface.MakeRasterDirect(info, self.pixels, self.pixels.strides[0])
        self.canvas = self.surface.getCanvas()
        self.canvas.scale(width / W, height / H)

    def at(self, seconds):
        b = min(seconds, HOLD) / BEAT
        c = self.canvas
        c.save()
        if b < 8:
            cut_disc(c, b)
        elif b < 24:
            from choreography import belt

            belt(c, b)
        elif b < 40:
            from choreography import interference

            interference(c, b)
        elif b < 48:
            still_wind(c, b)
        elif b < 72:
            from choreography import chase

            chase(c, b)
        else:
            registration(c, b, b >= 88)
        c.drawRect(skia.Rect.MakeWH(W, H), PAPER)
        c.restore()
        self.surface.flushAndSubmit()
        return self.pixels

    def still(self, time, filename):
        self.at(time)
        encoded = self.surface.makeImageSnapshot().encodeToData(skia.kPNG, 100)
        filename.write_bytes(bytes(encoded))


def video(dest, score, width, height, fps, start, end, crf, preset):
    first, stop = round(start * fps), round(end * fps)
    print(f"{dest.name}  {width}×{height}  {stop-first} frames", flush=True)
    cmd = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-f",
        "rawvideo",
        "-pixel_format",
        "bgra",
        "-video_size",
        f"{width}x{height}",
        "-framerate",
        str(fps),
        "-i",
        "pipe:0",
        "-ss",
        str(start),
        "-i",
        str(score),
        "-t",
        str((stop - first) / fps),
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-vf",
        "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,"
        "setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
        "-c:v",
        "libx264",
        "-threads",
        "8",
        "-preset",
        preset,
        "-crf",
        str(crf),
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_range",
        "tv",
        "-c:a",
        "aac",
        "-b:a",
        "288k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart+write_colr",
        str(dest),
    ]
    f = Film(width, height)
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as ff:
        try:
            for i in range(first, stop):
                ff.stdin.write(memoryview(f.at(i / fps)).cast("B"))
                if (i - first + 1) % (fps * 5) == 0:
                    print(f"  {(i-first+1)/fps:g} s", flush=True)
        finally:
            ff.stdin.close()
        if ff.wait():
            raise RuntimeError("FFmpeg could not encode the film")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["stills", "animatic", "proof", "master"])
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("output"))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if args.mode == "stills":
        f = Film(1920, 1080)
        for label, t in STILLS.items():
            f.still(t, args.out / (label + ".png"))
        return
    recipe = {
        "animatic": ("animatic.mp4", 800, 450, 24, 0, LENGTH, 19, "veryfast"),
        "proof": ("registration-proof.mp4", 1280, 720, 60, 22.5, 41.25, 16, "veryfast"),
        "master": ("Sigilwright-Concept.mp4", 1920, 1080, FPS, 0, FRAMES / FPS, 15, "fast"),
    }
    name, w, h, fps, a, b, crf, preset = recipe[args.mode]
    with tempfile.TemporaryDirectory(dir=args.out) as work:
        work = Path(work)
        soundtrack = work / "score.wav"
        compose(soundtrack)
        video(work / name, soundtrack, w, h, fps, a, b, crf, preset)
        (work / name).replace(args.out / name)


if __name__ == "__main__":
    main()
