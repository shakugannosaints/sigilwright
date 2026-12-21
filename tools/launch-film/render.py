"""Render the same performance twice, changing only the language of the end card."""

import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

import imageio_ffmpeg
import skia

from ink import NIGHT, PAPER, Pen, finish
from forms import chain, script_scene
from resonance import resonance
from crown import crown
import lettering

HERE = Path(__file__).resolve().parent
CUTS = (0, 4, 8, 12, 16, 18, 22, 26, 30, 34, 38)
LANGUAGES = ("zh", "en")


def draw(surface, t, lang="zh"):
    c = surface.getCanvas()
    c.clear(NIGHT if t >= 26 else PAPER)
    scale = surface.width() / 1920
    c.save()
    c.scale(scale, scale)
    c.save()
    c.translate(960, 540)
    p = Pen(c, scale)
    if t < 8:
        chain(p, t)
    elif t < 18:
        script_scene(p, t)
    elif t < 26:
        resonance(p, t)
    else:
        crown(p, t)
    finish(c, t)
    c.restore()
    if t > 38.5:
        lettering.draw(c, t, lang)
    c.restore()


def expose(surface, t, lang):
    # A short shutter softens the fastest travelling strokes without softening still frames.
    motion = (
        (0.53, 1.92),
        (2.37, 3.39),
        (7.12, 7.87),
        (8.52, 9.61),
        (11.34, 13.32),
        (19.64, 21.98),
        (23.11, 25.21),
        (28.54, 30.68),
        (31.72, 35.31),
        (38.12, 38.91),
    )
    if not any(a < t < b for a, b in motion):
        draw(surface, t, lang)
        return
    draw(surface, t - 0.0025, lang)
    first = surface.makeImageSnapshot()
    draw(surface, t + 0.0025, lang)
    last = surface.makeImageSnapshot()
    draw(surface, t, lang)
    c = surface.getCanvas()
    c.drawImage(first, 0, 0, paint=skia.Paint(Alphaf=0.333333))
    c.drawImage(last, 0, 0, paint=skia.Paint(Alphaf=0.25))


def video(start, end, lang, work, preview):
    width, fps = (960, 30) if preview else (1920, 60)
    height = width * 9 // 16
    file = work / f"{start:02d}-{lang}.mp4"
    surface = skia.Surface(
        skia.ImageInfo.Make(width, height, skia.kBGRA_8888_ColorType, skia.kPremul_AlphaType)
    )
    pixels = skia.Pixmap()
    args = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgra",
        "-s",
        f"{width}x{height}",
        "-framerate",
        str(fps),
        "-i",
        "pipe:0",
        "-an",
        "-filter_threads",
        "1",
        "-vf",
        "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,"
        "setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast" if preview else "fast",
        "-crf",
        "17" if preview else "14",
        "-threads",
        "3",
        "-g",
        str(fps * 2),
        "-bf",
        "0",
        "-video_track_timescale",
        "60000",
        str(file),
    ]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as pipe:
        for i in range(start * fps, end * fps):
            if i <= 40 * fps:
                (draw if preview else expose)(surface, i / fps, lang)
            if not surface.peekPixels(pixels):
                raise RuntimeError("Cannot read the raster surface")
            pipe.stdin.write(memoryview(pixels).cast("B"))
    if pipe.returncode:
        raise subprocess.CalledProcessError(pipe.returncode, args)
    print(f'{start:02d}-{end:02d}  {lang or "shared"}', flush=True)
    return file


def combine(clips, wav, target):
    playlist = clips[0].parent / "playlist.ffconcat"
    playlist.write_text("".join(f"file '{part.name}'\n" for part in clips), encoding="ascii")
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-v",
            "error",
            "-y",
            "-f",
            "concat",
            "-i",
            str(playlist),
            "-i",
            str(wav),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "256k",
            "-movflags",
            "+faststart",
            str(target),
        ],
        check=True,
    )


def archive(target):
    with ZipFile(target, "w", compression=ZIP_DEFLATED) as z:
        for name in [
            "ink.py",
            "forms.py",
            "resonance.py",
            "crown.py",
            "lettering.py",
            "score.py",
            "render.py",
            "verify.py",
            "README.md",
            "requirements.txt",
            "FONT-LICENSE.txt",
        ]:
            z.write(HERE / name, name)
        for font in ["Cormorant", "NotoSansSC", "NotoSerifSC"]:
            file = lettering._FONTS / f"{font}.subset.woff2"
            z.write(file, "fonts/" + file.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", action="store_true", help="960 × 540, 30 fps")
    parser.add_argument("--out", type=Path, default=HERE / "output")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--audio", type=Path, help="Use an already rendered 42 s soundtrack")
    parser.add_argument("--archive", action="store_true", help="Only export the standalone source package")
    opt = parser.parse_args()
    opt.out.mkdir(exist_ok=True, parents=True)
    if opt.archive:
        archive(opt.out / "Sigilwright-Launch-Source.zip")
        return
    with TemporaryDirectory(prefix="sigil-launch-") as folder:
        work = Path(folder)
        wave = opt.audio or work / "score.wav"
        if not opt.audio:
            subprocess.run([sys.executable, str(HERE / "score.py"), str(wave)], check=True)
        with ProcessPoolExecutor(max_workers=opt.workers) as pool:
            shots = [pool.submit(video, a, b, "", work, opt.preview) for a, b in zip(CUTS, CUTS[1:])]
            titles = {lang: pool.submit(video, 38, 42, lang, work, opt.preview) for lang in LANGUAGES}
            shots = [job.result() for job in shots]
            for lang, job in titles.items():
                label = "Preview" if opt.preview else "Launch"
                target = opt.out / f"Sigilwright-{label}-{lang.upper()}.mp4"
                combine([*shots, job.result()], wave, target)
                print(target, flush=True)


if __name__ == "__main__":
    main()
