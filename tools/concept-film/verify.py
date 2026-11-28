"""Decode the delivery, check the hold and sample-accurate registration, and compare artwork."""

import argparse
import json
from math import ceil
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave

import imageio_ffmpeg
import numpy as np
from scipy import signal

from choreography import MACRO_BEATS, tangent_position
from drawing import H, W, PORTS, RAYS, RINGS, TRIANGLES, WIND
from render import Film
from score import compose
from timeline import ALIGN, BEAT, FPS, FRAMES, HOLD, LANDINGS, LENGTH, RATE, STILLS, WIND_ATTACK
from wind_sequence import WARD, printed_sectors


def probe(movie):
    exe = shutil.which("ffprobe")
    if not exe:
        raise SystemExit("Install FFprobe on PATH for metadata verification.")
    info = json.loads(
        subprocess.check_output(
            [exe, "-v", "error", "-show_streams", "-show_format", "-of", "json", str(movie)]
        )
    )
    video, audio = info["streams"]
    assert (
        video["codec_name"],
        video["width"],
        video["height"],
        video["avg_frame_rate"],
        video["pix_fmt"],
        video["color_space"],
        video["color_primaries"],
        video["color_transfer"],
    ) == ("h264", 1920, 1080, "60/1", "yuv420p", "bt709", "bt709", "bt709")
    assert int(video["nb_frames"]) == FRAMES
    assert (audio["codec_name"], audio["channels"], int(audio["sample_rate"])) == ("aac", 2, RATE)
    assert all(abs(float(s["duration"]) - LENGTH) < 0.001 for s in [video, audio, info["format"]])
    return {
        "video": video["codec_name"],
        "width": video["width"],
        "height": video["height"],
        "fps": video["avg_frame_rate"],
        "color": "Rec.709 SDR",
        "frames": int(video["nb_frames"]),
        "duration": LENGTH,
        "audio": audio["codec_name"],
        "channels": audio["channels"],
        "sample_rate": RATE,
    }


def check_print_order():
    # Inspect each actual receiving aperture on the frames either side of its contact.
    contacts = []
    for rank, contact in enumerate(LANDINGS):
        landing_frame = int(np.ceil(contact * BEAT * FPS))
        for frame, count in [(landing_frame - 1, rank), (landing_frame, rank + 1)]:
            mask = printed_sectors(frame / FPS / BEAT)
            visible = [i for i, (x, y, _) in enumerate(PORTS) if mask.contains(x * WARD, y * WARD)]
            assert visible == list(range(8 - count, 8)), (frame, visible)
        contacts.append(landing_frame)
    return contacts


def check_pixels(movie):
    w, h = 384, 216
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ff,
        "-v",
        "error",
        "-xerror",
        "-i",
        str(movie),
        "-map",
        "0:v",
        "-an",
        "-vf",
        f"scale={w}:{h}:flags=lanczos",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "pipe:1",
    ]
    lock = round(ALIGN * BEAT * FPS)
    anchors = {
        round(t * FPS)
        for t in (
            *STILLS.values(),
            0.55,
            2.9,
            6.2,
            7.6,
            8.65,
            9.45,
            10.1,
            12.45,
            14.5,
            16.2,
            17.5,
            23.65,
            24.75,
            25.8,
            28,
            30.12,
            31.875,
            32.65,
            33.2,
            36.25,
            37.48,
            37.5,
            42.5,
            42.74,
            44,
        )
    }
    artist = Film(w, h)
    errors = {}
    lock_steps = {}
    yy, xx = np.ogrid[:h, :w]
    strikes = {}
    for i in range(len(PORTS)):
        start = (40 + i + WIND_ATTACK) * BEAT
        strikes[int(start * FPS) - 1] = (i, 0)
        strikes[round((start + 0.11 * BEAT) * FPS)] = (i, 1)
    eye_gold = np.zeros((len(PORTS), 2))
    cut_frames = {ceil(b * BEAT * FPS) - offset for b in MACRO_BEATS[:-1] for offset in (0, 1)}
    tangent_pixels = {}
    last_hold_error = 0.0
    darkest = 255.0
    prev = hold_pixels = None
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as decoder:
        frames = 0
        while data := decoder.stdout.read(w * h * 3):
            assert len(data) == w * h * 3
            frame = np.frombuffer(data, np.uint8).reshape(h, w, 3).astype(np.float32)
            darkest = min(darkest, float(frame.mean()))
            if frames in anchors:
                source = artist.at(frames / FPS)[:, :, [2, 1, 0]].astype(np.float32)
                errors[frames] = round(float(np.abs(frame - source).mean()), 2)
            if frames in strikes:
                i, after = strikes[frames]
                x, y, r = PORTS[i]
                dx = xx + 0.5 - (510 + x * 246) * w / W
                dy = yy + 0.5 - (450 + y * 246) * h / H
                inside = dx * dx + dy * dy < (0.75 * r * 246 * w / W) ** 2
                eye_gold[i, after] = (frame[:, :, 0] - frame[:, :, 2])[inside].mean()
            if frames in cut_frames:
                x, y = tangent_position(frames / FPS / BEAT)
                near = (xx + 0.5 - x * w / W) ** 2 + (yy + 0.5 - y * h / H) ** 2 < (11 * w / W) ** 2
                rr, gg, bb = frame[near].T
                tangent_pixels[frames] = int(np.count_nonzero((rr > 170) & (gg > 135) & (bb < 130)))
            if frames == lock - FPS:
                before_registration = frame
            if lock - 3 <= frames <= lock + 3:
                lock_steps[frames] = float(np.abs(frame - prev).mean())
            if frames == lock:
                approaching_change = float(np.abs(frame - before_registration).mean())
            if frames == round(HOLD * FPS):
                hold_pixels = frame
            if hold_pixels is not None:
                last_hold_error = max(last_hold_error, float(np.abs(frame - hold_pixels).mean()))
            prev = frame
            frames += 1
        if decoder.wait():
            raise RuntimeError("Video decode failed")
    assert frames == FRAMES and darkest > 16, (frames, darkest)
    assert max(errors.values()) < 10, errors
    note_contrast = (eye_gold[:, 1] - eye_gold[:, 0]).round(1)
    assert min(note_contrast) > 35, note_contrast
    assert (
        len(tangent_pixels) == len(cut_frames) and min(tangent_pixels.values()) >= 2
    ), tangent_pixels
    # The plate must travel visibly into place and finish without a single-frame cut.
    assert approaching_change > 8 and max(lock_steps.values()) < 2.0, (
        approaching_change,
        lock_steps,
    )
    assert last_hold_error < 1.5, last_hold_error
    return {
        "decoded_frames": frames,
        "phone_width": w,
        "anchor_rgb_errors": errors,
        "wind_note_gold_contrast": note_contrast.tolist(),
        "matched_tangent_gold_pixels": tangent_pixels,
        "lock_frame_zero_based": lock,
        "lock_frame_change": round(lock_steps[lock], 3),
        "lock_neighborhood_max_change": round(max(lock_steps.values()), 3),
        "last_second_approach_change": round(approaching_change, 2),
        "last_two_seconds_max_rgb_error": round(last_hold_error, 3),
    }


def check_sound(movie):
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    audio = np.frombuffer(
        subprocess.check_output(
            [
                ff,
                "-v",
                "error",
                "-xerror",
                "-i",
                str(movie),
                "-vn",
                "-t",
                str(LENGTH),
                "-f",
                "f32le",
                "-ac",
                "2",
                "-ar",
                str(RATE),
                "pipe:1",
            ]
        ),
        "<f4",
    ).reshape(-1, 2)
    assert len(audio) == round(LENGTH * RATE)
    with tempfile.TemporaryDirectory(dir=movie.parent) as tmp:
        original = Path(tmp) / "score.wav"
        compose(original)
        with wave.open(str(original), "rb") as wav:
            reference = (
                np.frombuffer(wav.readframes(wav.getnframes()), "<i2").reshape(-1, 2) / 32768
            )
    a = round(ALIGN * BEAT * RATE)
    half_window = round(RATE / FPS)
    # Search a full video frame on either side of the arrangement's impact.
    needle = reference[a : a + RATE // 3].mean(axis=1)
    haystack = audio[a - half_window : a + len(needle) + half_window].mean(axis=1)
    correlation = signal.correlate(haystack, needle, mode="valid", method="fft")
    lag = int(np.argmax(correlation)) - half_window
    assert abs(lag) < RATE / FPS / 2, lag
    score_correlation = float(
        np.corrcoef(needle, haystack[lag + half_window : lag + half_window + len(needle)])[0, 1]
    )
    assert score_correlation > 0.95, score_correlation
    assert np.mean(np.abs(audio[:, 0] - audio[:, 1])) > 0.003
    meter = subprocess.run(
        [
            ff,
            "-hide_banner",
            "-nostats",
            "-i",
            str(movie),
            "-vn",
            "-af",
            "loudnorm=print_format=json",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        check=True,
    )
    # Only the meter JSON is needed. The preceding FFmpeg log can contain a localized path.
    report = json.loads(meter.stderr[meter.stderr.rindex(b"{") : meter.stderr.rindex(b"}") + 1])
    assert float(report["input_tp"]) <= -0.3
    return {
        "decoded_samples_per_channel": len(audio),
        "alignment_lag_samples": lag,
        "alignment_correlation": round(score_correlation, 5),
        "integrated_lufs": report["input_i"],
        "true_peak_dbtp": report["input_tp"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("movie", type=Path)
    args = parser.parse_args()
    assert (len(WIND), len(PORTS), len(TRIANGLES), len(RINGS), len(RAYS)) == (64, 8, 104, 46, 156)
    print(
        json.dumps(
            {
                "streams": probe(args.movie),
                "ink_contact_frames_zero_based": check_print_order(),
                "picture": check_pixels(args.movie),
                "sound": check_sound(args.movie),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
