"""Check the release and compare its visible counter to the actual game frames."""

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np

from score import SHOTS


def frame_at(path, index):
    video = cv2.VideoCapture(str(path))
    try:
        video.set(cv2.CAP_PROP_POS_FRAMES, index)
        ok, frame = video.read()
        if not ok:
            raise IOError(f"Missing frame {index} in {path.name}")
        return frame
    finally:
        video.release()


def verify(plates, master, opening=None):
    records = {name: json.loads((plates / (name + ".json")).read_text("utf-8")) for name, _ in SHOTS}
    for name, seconds in SHOTS:
        data = records[name]
        with_video = cv2.VideoCapture(str(plates / (name + ".mp4")))
        try:
            assert (
                with_video.get(cv2.CAP_PROP_FRAME_WIDTH) == 3072
                and with_video.get(cv2.CAP_PROP_FRAME_HEIGHT) == 1728
            )
            assert (
                with_video.get(cv2.CAP_PROP_FPS) == 60
                and with_video.get(cv2.CAP_PROP_FRAME_COUNT) == 60 * seconds
            )
        finally:
            with_video.release()
        assert len(data["pointer"]) == 60 * seconds
    flow = records["wire"]["evidence"]
    change = records["upgrade"]["evidence"]
    assert records["draw"]["evidence"]["work"] == "初火"
    assert flow["before"] == 0 and flow["flow"] > 0 and flow["last"] > flow["first"]
    assert change["walletBefore"] >= 15 and change["walletAfter"] < change["walletBefore"]
    assert (
        change["rateBefore"] == flow["flow"]
        and abs(change["rateAfter"] - 1.5 * change["rateBefore"]) < 0.015
    )
    assert (
        records["symmetry"]["evidence"]["symmetry"] == "×6"
        and "14/14" in records["symmetry"]["evidence"]["readout"]
    )
    network = records["network"]["evidence"]
    assert network["nodes"] == 6 and network["links"] == 5 and network["rate"] > 0
    assert len(records["network"]["anchors"]["edges"]) == 5
    results = {}
    for path, seconds in [(master, 36)] + ([(opening, 15)] if opening else []):
        packet = json.loads(
            subprocess.check_output(
                ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]
            )
        )
        video = next(s for s in packet["streams"] if s["codec_type"] == "video")
        audio = next(s for s in packet["streams"] if s["codec_type"] == "audio")
        assert (
            video["codec_name"],
            video["width"],
            video["height"],
            video["r_frame_rate"],
            int(video["nb_frames"]),
        ) == ("h264", 1920, 1080, "60/1", 60 * seconds)
        assert (video["color_space"], video["color_transfer"], video["color_primaries"]) == (
            "bt709",
            "bt709",
            "bt709",
        )
        assert (
            audio["codec_name"] == "aac" and audio["channels"] == 2 and int(audio["sample_rate"]) == 48000
        )
        assert (
            abs(float(video["duration"]) - seconds) < 0.001
            and abs(float(audio["duration"]) - seconds) < 0.025
        )
        subprocess.run(
            [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"],
            check=True,
        )
        results[path.name] = {
            "duration": seconds,
            "frames": int(video["nb_frames"]),
            "audio": audio["channel_layout"],
        }

    def audio_packets(path):
        return subprocess.check_output(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-v",
                "error",
                "-i",
                str(path),
                "-map",
                "0:a:0",
                "-c",
                "copy",
                "-f",
                "hash",
                "-hash",
                "SHA256",
                "-",
            ]
        )

    assert audio_packets(plates / "soundtrack.m4a") == audio_packets(master)
    consistency = []
    for name, offset, t in [
        ("wire", 8.5, 3),
        ("wire", 8.5, 6),
        ("upgrade", 15, 0.60),
        ("upgrade", 15, 3.2),
    ]:
        meta = records[name]
        x, y, w, h = meta["anchors"]["mana"]
        source = frame_at(plates / (name + ".mp4"), round(t * 60))
        # Scale the original HUD rectangle directly into its editorial position.
        # Keep its two text rows in the comparison. The frame and corners can
        # contain a fractional source pixel from the adjacent resource.
        k = w * 2 / 610
        M = np.float32([[k, 0, 2 * x], [0, k, 2 * (y + h / 2) - 69 * k]])
        original = cv2.warpAffine(source, M, (610, 138), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
        final = frame_at(master, round((offset + t) * 60))[13:151, 1270:1880]
        raw = cv2.cvtColor(original, cv2.COLOR_BGR2GRAY)
        delivered = cv2.cvtColor(final, cv2.COLOR_BGR2GRAY)
        ys, xs = np.where(raw[7:-7, 10:-10] < 138)
        assert len(ys) > 500
        difference = float(np.abs(raw[ys + 7, xs + 10].astype(float) - delivered[ys + 7, xs + 10]).mean())
        assert difference < 16, (name, t, difference)
        consistency.append({"second": offset + t, "counter_dark_pixel_mean_error": round(difference, 2)})
    if opening:
        for sec in [1.15, 4.8, 6.4, 9.4, 12.75, 14.95]:
            lhs = frame_at(master, round(sec * 60))
            rhs = frame_at(opening, round(sec * 60))
            assert (
                np.abs(cv2.resize(lhs, (384, 216)).astype(float) - cv2.resize(rhs, (384, 216))).mean() < 2.5
            )
    return {
        "streams": results,
        "first_circuit": flow,
        "first_purchase": change,
        "midgame": network,
        "native_counter_comparisons": consistency,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("master", type=Path)
    cli.add_argument("--plates", type=Path, default=Path(__file__).resolve().parent / "plates")
    cli.add_argument("--opening", type=Path)
    args = cli.parse_args()
    print(json.dumps(verify(args.plates, args.master, args.opening), ensure_ascii=False, indent=2))
