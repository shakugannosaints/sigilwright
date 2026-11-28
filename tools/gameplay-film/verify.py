"""Verify delivery streams, native gameplay outcomes and the four-way synchronized edit."""

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np

from edit import Edit
from render import Plate
from timeline import FRAMES, SHOTS, SKINS


def frame_at(path, index):
    video = cv2.VideoCapture(str(path), cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, 2])
    try:
        video.set(cv2.CAP_PROP_POS_FRAMES, index)
        ok, frame = video.read()
        if not ok:
            raise IOError(f"Missing frame {index} in {path.name}")
        return frame
    finally:
        video.release()


def distance(lhs, rhs):
    a, b = (cv2.resize(f, (390, 220), interpolation=cv2.INTER_AREA).astype(float) for f in (lhs, rhs))
    return float(np.abs(a - b).mean())


def verify(plates, master, opening=None):
    names = sorted({name for shot in SHOTS for name in shot.plates})
    data = {}
    for name in names:
        film = Plate(plates, name)
        try:
            assert film.video.get(cv2.CAP_PROP_FRAME_HEIGHT) == 1728
            assert film.video.get(cv2.CAP_PROP_FRAME_WIDTH) == 3072
            assert film.video.get(cv2.CAP_PROP_FPS) == film.meta["fps"] == 60
            data[name] = film.meta
        finally:
            film.video.release()
    for shot in SHOTS:
        for name in shot.plates:
            assert shot.source_out <= len(data[name]["pointer"]) / 60
    assert data["draw"]["evidence"]["work"] == "初火"
    flow = data["wire"]["evidence"]
    buy = data["upgrade"]["evidence"]
    assert flow["before"] == 0 < flow["flow"] and flow["first"] < flow["last"]
    assert buy["rateAfter"] > buy["rateBefore"] and buy["walletAfter"] < buy["walletBefore"]
    assert data["symmetry"]["evidence"]["symmetry"] == "×6"
    network = data["network"]["evidence"]
    assert network["nodes"] == 6 and network["links"] == 5 and network["rate"] > 0
    ley = data["ley"]["evidence"]
    stars = data["stars"]["evidence"]
    assert ley["active"] == ley["edges"] == 3 and stars["after"] - stars["before"] == 4
    paint = data["paint"]["evidence"]
    nest = data["nest"]["evidence"]
    assert paint["after"] - paint["before"] == 18 and len(paint["colors"]) == 3
    assert (nest["child"], nest["before"], nest["after"]) == ("六瓣星轮", 1, 7)
    child = data["rosette"]["document"]
    assert len(child["shapes"]) == 27 and len(child["areaPaint"]["fills"]) == paint["after"]
    # The asynchronous tile rebuild must never leave an empty hub at the cut.
    nested = data["nest"]
    drop = next(e["frame"] for e in nested["events"] if e["action"] == "up")
    raw = plates / "nest.mp4"
    stable = frame_at(raw, drop + 50)
    for i in (drop, drop + 1, drop + 2, drop + 4):
        first = frame_at(raw, i)
        for anchor in ("origin", "from"):
            x, y = np.rint(np.array(nested["anchors"][anchor]) * nested["density"]).astype(int)
            patch = np.s_[y - 82 : y + 82, x - 82 : x + 82]
            assert distance(first[patch], stable[patch]) < 15, (anchor, i)
    template = data["facet-default"]
    for skin in SKINS:
        m = data["facet-" + skin]
        assert (m["evidence"]["work"], m["evidence"]["faces"]) == ("六瓣星轮", 55)
        assert [e["frame"] for e in m["events"]] == [e["frame"] for e in template["events"]]

        # Each skin is registered to its own viewport instead of requiring identical UI layouts.
        def normalized(record):
            a = record["anchors"]
            return (np.asarray(record["pointer"])[:, :2] - a["origin"]) / np.linalg.norm(
                np.subtract(a["rim"], a["origin"])
            )

        assert np.max(abs(normalized(m) - normalized(template))) < 0.003

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    streams = {}
    for path, seconds in [(master, FRAMES // 60)] + ([(opening, 15)] if opening else []):
        packet = json.loads(
            subprocess.check_output(
                ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)]
            )
        )
        video, audio = packet["streams"]
        assert (
            video["codec_name"],
            video["width"],
            video["height"],
            video["r_frame_rate"],
            int(video["nb_frames"]),
        ) == ("h264", 1920, 1080, "60/1", 60 * seconds)
        assert (
            video["color_space"],
            video["color_transfer"],
            video["color_primaries"],
            video["color_range"],
        ) == ("bt709", "bt709", "bt709", "tv")
        assert (audio["codec_name"], audio["channel_layout"], audio["sample_rate"]) == (
            "aac",
            "stereo",
            "48000",
        )
        assert (
            abs(float(audio["duration"]) - seconds) < 0.025
            and abs(float(video["duration"]) - seconds) < 0.001
        )
        subprocess.run(
            [ffmpeg, "-nostdin", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"],
            check=True,
        )
        streams[path.name] = {"seconds": seconds, "frames": 60 * seconds}

    def audio_packets(path):
        return subprocess.check_output(
            [
                ffmpeg,
                "-v",
                "error",
                "-i",
                str(path),
                "-map",
                "0:a",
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

    elapsed = 0
    quarters = []
    edit = Edit(1920)
    for shot in SHOTS:
        if shot.name == "quartet":
            u = 0.50
            t = shot.source_time(u)
            src = [frame_at(plates / (n + ".mp4"), int(t * 60)) for n in shot.plates]
            reference = edit.compose(shot, src, [data[n] for n in shot.plates], u, t, None)
            actual = frame_at(master, elapsed + shot.frames // 2)
            for row, col in [(0, 0), (0, 1), (1, 0), (1, 1)]:
                rect = np.s_[row * 540 : (row + 1) * 540, col * 960 : (col + 1) * 960]
                error = distance(actual[rect], reference[rect])
                assert error < 3
                quarters.append(round(error, 3))
        elapsed += shot.frames
    assert distance(frame_at(master, 1834), frame_at(master, 1917)) < 0.45
    if opening:
        for frame in (0, 71, 236, 362, 518, 771, 897):
            assert distance(frame_at(master, frame), frame_at(opening, frame)) < 2.5
    return {
        "streams": streams,
        "raw_plates": len(names),
        "first_circuit": flow,
        "purchase": buy,
        "ley": ley,
        "stars": stars,
        "paint": paint,
        "subarrays": nest,
        "quadrant_pixel_error": quarters,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("master", type=Path)
    cli.add_argument("--plates", type=Path, default=Path(__file__).resolve().parent / "plates")
    cli.add_argument("--opening", type=Path)
    args = cli.parse_args()
    print(json.dumps(verify(args.plates, args.master, args.opening), ensure_ascii=False, indent=2))
