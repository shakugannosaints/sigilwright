"""Verify delivery streams, native gameplay outcomes and the four-way synchronized edit."""

import argparse
import json
import re
import subprocess
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np

from edit import Edit
from render import Plate
from timeline import FRAMES, OVERLAPS, SHOTS, SKINS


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
    # Keep one output pixel per sample when checking the desktop master and its crops.
    assert lhs.shape == rhs.shape
    return float(np.mean(cv2.mean(cv2.absdiff(lhs, rhs))[:3]))


def verify_wire(plates, meta):
    """Check the actual port and copper stroke on every post-release exposure, including the tail."""
    scale = meta["density"]
    sx, sy = np.rint(np.array(meta["anchors"]["source"]) * scale).astype(int)
    x, y = np.rint(np.array(meta["anchors"]["edges"][0])[6:-6:3] * scale).astype(int).T
    band = np.arange(-3 * scale, 3 * scale + 1)[:, None]
    sides = np.array([-7, -6, 6, 7])[:, None] * scale
    radius = 8 * scale
    drop = meta["cues"]["connect"]
    video = cv2.VideoCapture(str(plates / "circuit.mp4"), cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, 2])
    try:
        video.set(cv2.CAP_PROP_POS_FRAMES, drop)
        for i in range(drop, len(meta["pointer"])):
            ok, frame = video.read()
            assert ok, f"Missing blueprint frame {i}"
            port = frame[sy - radius : sy + radius + 1, sx - radius : sx + radius + 1].astype(np.int16)
            b, g, r = port.transpose(2, 0, 1)
            cy, cx = np.nonzero((b > 100) & (g > 125) & (b - r > 40) & (g - r > 40))
            assert len(cx) > 8 * scale**2, f"Output port missing in blueprint frame {i}"
            offset = max(abs(cx.mean() - radius), abs(cy.mean() - radius))
            assert offset < 2 * scale, f"Output port moved in blueprint frame {i}"
            # The copper stroke stays brighter in red than the dark grid on either side.
            red = frame[:, :, 2]
            stroke = red[y + band, x].max(axis=0)
            background = np.median(red[y + sides, x], axis=0)
            assert np.mean(stroke - background > 24) >= 0.9, f"Wire left its route in blueprint frame {i}"
    finally:
        video.release()
    return len(meta["pointer"]) - drop


def verify_wordmark(plates, meta, master):
    # Compare the final ink against the native heading, including any glyph overhang.
    raw = frame_at(plates / "title.mp4", int(SHOTS[-1].source_in * meta["fps"]))
    x, y, w, h = meta["anchors"]["title"]
    left, top, right, bottom = np.rint(np.array([x, y, x + w, y + h]) * meta["density"]).astype(int)
    gray = cv2.cvtColor(raw[top:bottom, left:right], cv2.COLOR_BGR2GRAY)
    source = (gray > 125).astype(np.uint8)
    x, y, w, h = cv2.boundingRect(source)
    assert 0 < x and x + w < source.shape[1], "Native title ink was clipped horizontally"
    strip_top = 560
    end_card = frame_at(master, FRAMES - 1)[strip_top:800]
    actual = cv2.cvtColor(end_card, cv2.COLOR_BGR2GRAY) > 125
    ax, ay, aw, ah = cv2.boundingRect(actual.astype(np.uint8))
    assert abs(ax + aw / 2 - 960) < 3 and abs(strip_top + ay + ah / 2 - 665) < 3
    expected = cv2.resize(source[y : y + h, x : x + w], (aw, ah), interpolation=cv2.INTER_NEAREST).astype(bool)
    letters = actual[ay : ay + ah, ax : ax + aw]
    overlap = (expected & letters).sum() / (expected | letters).sum()
    assert overlap > 0.92, f"End card differs from the game wordmark ({overlap:.3f})"


def verify(plates, master, opening=None, reference_audio=None):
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
    title = data["title"]
    locale = title.get("locale", "zh-CN")
    assert all(m.get("locale", "zh-CN") == locale for m in data.values()), "Mixed camera languages"
    wordmark, work = {"zh-CN": ("法阵工学", "六瓣星轮"), "en-US": ("Sigilwright", "Six-Petal Rosette")}[locale]
    if "locale" in title:
        assert title["evidence"]["wordmark"] == wordmark
        verify_wordmark(plates, title, master)
    for i, shot in enumerate(SHOTS):
        handle = OVERLAPS.get(SHOTS[i + 1].name, 0) / 60 if i + 1 < len(SHOTS) else 0
        for name in shot.plates:
            assert shot.source_out + handle <= len(data[name]["pointer"]) / 60 + 1e-8
    # The opening is all pen work. A single short blueprint receives the finished piece.
    assert SHOTS[0].name == "nib" and data["nib"]["pointer"][0][2] == 1
    start = 0
    drawing_frames = 0
    board_frames = 0
    for shot in SHOTS:
        if shot.name == "circuit":
            assert start == 1176 and board_frames == 0
            board_frames = shot.frames
        if start < 984:
            assert shot.plates[0] in {
                "nib",
                "compass",
                "linkage",
                "frame",
                "petalwork",
                "lacquer",
                "enamel",
            }
            drawing_frames += shot.frames
        start += shot.frames
    assert drawing_frames == 984 and board_frames == 144 and start == 1920
    linkage = data["linkage"]["evidence"]
    assert linkage["afterRadius"] - linkage["beforeRadius"] > 0.25
    assert [b["construct"] for b in linkage["bindings"]] == ["circumcircle", "incircle", "mirror"]
    assert len({b["source"] for b in linkage["bindings"]}) == 1
    base = data["petalwork"]["document"]["shapes"]
    color = data["enamel"]["document"]
    paint = data["lacquer"]["evidence"]
    assert len(base) == 20 and all(s["prim"] == "circle" for s in base[-12:])
    assert all(0.04 < s["p"]["r"] < 0.072 for s in base[-6:])
    assert all(
        s["p"] == t["p"] and s["id"] == t["id"] for s, t in zip(base, color["shapes"], strict=True)
    )
    assert paint["start"] == 0 and paint["faces"] == (paint["strokes"] - 1) * 6 + 1
    fills = color["areaPaint"]["fills"]
    assert len(fills) == paint["faces"] and {f["color"] for f in fills} == {
        "fire",
        "earth",
        "water",
        "wind",
    }
    assert (
        data["enamel"]["evidence"]["paintedShapes"]
        == sum(bool(s.get("paint")) for s in color["shapes"])
        > 0
    )
    child = data["rosette"]["document"]
    assert child["shapes"][:-6] == color["shapes"] and child["areaPaint"] == color["areaPaint"]
    assert all(s["prim"] == "tri" for s in child["shapes"][-6:])
    flow = data["circuit"]["evidence"]
    assert flow["work"] == work and flow["edges"] == 1 and flow["before"] == 0 < flow["after"]
    wire_frames = verify_wire(plates, data["circuit"])
    ley = data["ley"]["evidence"]
    stars = data["stars"]["evidence"]
    assert ley["active"] == ley["edges"] == 3 and stars["after"] - stars["before"] == 4
    nest = data["nest"]["evidence"]
    assert (nest["child"], nest["before"], nest["after"]) == (work, 1, 7)
    # Compare the first displayed post-drop frames against the settled hub and upper child.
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
        assert (m["evidence"]["work"], m["evidence"]["faces"]) == (work, len(fills))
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
                ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]
            )
        )
        video, audio = packet["streams"]
        if path == master:
            assert packet["format"]["tags"]["title"] == wordmark
            if locale == "en-US":
                assert video["tags"]["language"] == "eng"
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
                "ffprobe", "-v", "error", "-select_streams", "a:0", "-show_packets",
                "-show_entries", "packet=pts_time,duration_time,data_hash:packet_side_data=skip_samples,discard_padding",
                "-show_data_hash", "sha256", "-of", "compact", str(path),
            ]
        )

    track = audio_packets(master)
    assert track == audio_packets(plates / "soundtrack.m4a"), "Soundtrack packets or timing changed"
    if reference_audio:
        assert track == audio_packets(reference_audio), "Delivery differs from the approved audio"
    meter = subprocess.run(
        [
            ffmpeg,
            "-hide_banner",
            "-nostats",
            "-i",
            str(master),
            "-vn",
            "-af",
            "ebur128=peak=true:framelog=verbose",
            "-f",
            "null",
            "-",
        ],
        check=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    ).stderr
    peak = float(re.search(r"Peak:\s*([-\d.]+) dBFS", meter).group(1))
    loudness = float(re.search(r"I:\s*([-\d.]+) LUFS", meter).group(1))
    assert peak <= -1.0, f"Decoded AAC true peak {peak} dBTP"
    decoded = np.frombuffer(
        subprocess.check_output([ffmpeg, "-v", "error", "-i", str(master), "-map", "0:a:0",
                                 "-f", "f32le", "-"]), "<f4"
    ).reshape(-1, 2)

    elapsed = 0
    quarters = []
    splice_errors = {}
    arrival = {}
    edit = Edit(1920, color)

    def exposure(shot, u, t):
        frames = [frame_at(plates / (n + ".mp4"), int(t * 60 + 1e-7)) for n in shot.plates]
        return edit.compose(shot, frames, [data[n] for n in shot.plates], u, t).copy()

    for i, shot in enumerate(SHOTS):
        if shot.name in OVERLAPS:
            duration = OVERLAPS[shot.name]
            old = SHOTS[i - 1]
            errors = []
            for offset in (0, duration // 2, duration):
                u = offset / shot.frames
                expected = exposure(shot, u, shot.source_time(u))
                if offset < duration:
                    leaving = exposure(old, 1, old.source_out + offset / 60)
                    edit.splices.join(shot.name, leaving, expected, offset / duration)
                err = distance(frame_at(master, elapsed + offset), expected)
                assert err < 4.0, (shot.name, offset, err)
                errors.append(round(err, 3))
            splice_errors[shot.name] = errors
        if shot.name == "quartet":
            reference = exposure(shot, 0.5, shot.source_time(0.5))
            actual = frame_at(master, elapsed + shot.frames // 2)
            for row, col in [(0, 0), (0, 1), (1, 0), (1, 1)]:
                rect = np.s_[row * 540 : (row + 1) * 540, col * 960 : (col + 1) * 960]
                error = distance(actual[rect], reference[rect])
                assert error < 4.0, (row, col, error)
                quarters.append(round(error, 3))
        if shot.name == "stamp":
            local = shot.event_frame(drop / 60)
            frame = elapsed + local
            assert frame == 1584 and int(shot.source_time(local / shot.frames) * 60 + 1e-7) == drop
            # All six actual image patches must change together on the musical hit.
            before, after = (frame_at(master, k) for k in [frame - 1, frame])
            anchors = nested["anchors"]
            orbit = np.linalg.norm(np.subtract(anchors["from"], anchors["origin"])) * 1920 / 1210
            radius = np.linalg.norm(np.subtract(anchors["to"], anchors["from"])) * 1920 / 1210
            socket_changes = []
            for k in range(6):
                angle = k * np.pi / 3 - np.pi / 2
                x, y = np.rint([960 + orbit * np.cos(angle), 540 + orbit * np.sin(angle)]).astype(int)
                assert radius < x < 1920 - radius and radius < y < 1080 - radius
                inner = round(radius * 0.48)
                area = np.s_[y - inner : y + inner, x - inner : x + inner]
                change = distance(before[area], after[area])
                assert change > 8, (k, change)
                socket_changes.append(round(change, 2))
            # Use the decoded delivery stream, including AAC delay compensation, for the audio check.
            sample = frame * 48000 // 60
            around = decoded[sample - 800 : sample + 800].reshape(2, 800, 2)
            prior_db, hit_db = 10 * np.log10(np.maximum(np.mean(around**2, axis=(1, 2)), 1e-12))
            if not reference_audio:  # The original score accents the stamp by at least 12 dB.
                assert hit_db - prior_db > 12, (prior_db, hit_db)
            arrival = {"frame": frame, "seconds": frame / 60, "six_socket_changes": socket_changes,
                       "prior_frame_dbfs": round(float(prior_db), 2), "hit_frame_dbfs": round(float(hit_db), 2)}
        elapsed += shot.frames
    assert distance(frame_at(master, 1834), frame_at(master, 1917)) < 0.45
    if opening:
        for frame in (0, 71, 236, 362, 518, 771, 897):
            assert distance(frame_at(master, frame), frame_at(opening, frame)) < 2.5
    return {
        "streams": streams,
        "locale": locale,
        "wordmark": wordmark,
        "true_peak_dbtp": peak,
        "integrated_lufs": loudness,
        "raw_plates": len(names),
        "opening_drawing_seconds": drawing_frames / 60,
        "blueprint_seconds": board_frames / 60,
        "linkage": linkage,
        "circuit": {**flow, "verified_wire_frames": wire_frames},
        "ley": ley,
        "stars": stars,
        "paint": paint,
        "subarrays": nest,
        "quadrant_pixel_error": quarters,
        "splice_pixel_error": splice_errors,
        "socket_landing": arrival,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("master", type=Path)
    cli.add_argument("--plates", type=Path, default=Path(__file__).resolve().parent / "plates")
    cli.add_argument("--opening", type=Path)
    cli.add_argument("--reference-audio", type=Path, help="match this approved mix and its timing in place of the original score's accent")
    args = cli.parse_args()
    print(json.dumps(verify(args.plates, args.master, args.opening, args.reference_audio), ensure_ascii=False, indent=2))
