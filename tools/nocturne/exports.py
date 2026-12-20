"""Encode a UHD upload file and a 1080p viewing copy from the same mezzanine."""

from pathlib import Path
from subprocess import run

from imageio_ffmpeg import get_ffmpeg_exe

OUT = Path(__file__).resolve().parents[2] / "shots/nocturne"
master = OUT / "Nocturne-4K.mov"
options = [
    "-c:a",
    "aac",
    "-b:a",
    "320k",
    "-movflags",
    "+faststart+write_colr",
    "-bsf:v",
    "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1",
    "-g",
    "48",
    "-pix_fmt",
    "yuv420p",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
    "-color_range",
    "tv",
]
uhd = [
    "-c:v",
    "h264_nvenc",
    "-preset",
    "p7",
    "-rc",
    "vbr",
    "-cq",
    "15",
    "-b:v",
    "0",
    "-maxrate",
    "115M",
    "-bufsize",
    "230M",
    "-multipass",
    "fullres",
    "-rc-lookahead",
    "30",
    "-bf",
    "3",
    "-b_ref_mode",
    "middle",
    "-spatial-aq",
    "1",
    "-temporal-aq",
    "1",
]
hd = [
    "-vf",
    "scale=1920:1080:flags=lanczos",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "17",
    "-maxrate",
    "14M",
    "-bufsize",
    "28M",
]
if __name__ == "__main__":
    run(
        [
            get_ffmpeg_exe(),
            "-hide_banner",
            "-nostdin",
            "-loglevel",
            "warning",
            "-stats",
            "-y",
            "-i",
            str(master),
            *uhd,
            *options,
            str(OUT / "Nocturne-4K.mp4"),
            *hd,
            *options,
            str(OUT / "Nocturne-1080p.mp4"),
        ],
        check=True,
    )
