"""Score the locked gameplay cut with the two supplied Suno recordings."""

import argparse
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from score import FFMPEG, RATE, integrated, master, write_wav
from timeline import FRAMES

SAMPLES = FRAMES * RATE // 60


def stereo(path, filters=None):
    cmd = [FFMPEG, "-nostdin", "-v", "error", "-i", str(path), "-map", "0:a:0"]
    if filters:
        cmd.extend(["-af", filters])
    cmd.extend(["-ar", str(RATE), "-ac", "2", "-f", "f32le", "-"])
    return np.frombuffer(subprocess.check_output(cmd), "<f4").reshape(-1, 2)


def mux_score(picture, target, pcm):
    """Attach a 48 kHz stereo mix without re-encoding the locked video."""
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        wav = Path(temp) / "mix.wav"
        candidate = Path(temp) / target.name
        write_wav(wav, pcm)
        subprocess.run(
            [
                FFMPEG,
                "-nostdin",
                "-v",
                "error",
                "-i",
                str(picture),
                "-i",
                str(wav),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-map_metadata",
                "0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                "-movflags",
                "+faststart",
                str(candidate),
            ],
            check=True,
        )
        candidate.replace(target)


def three_note_motif(path):
    # Keep the initial pluck. The recorded 26.63 s accent fits the seat with a
    # 0.936% pitch-preserving tempo adjustment and four milliseconds of placement.
    return stereo(path, f"atempo=1.00936,adelay=192S:all=1,atrim=end_sample={SAMPLES}").copy()


def one_shape_six_lines(path):
    raw = stereo(path)
    lead = round(0.0829 * RATE)
    source = raw[lead:]
    cut, skip, overlap = round(24.8 * RATE), round(0.8 * RATE), round(0.055 * RATE)
    # Join two repetitions just before the socket entry. Original attacks at
    # 27.283 and 30.483 are now at 26.400 and 29.600. Keep both attacks intact.
    music = np.zeros((SAMPLES, 2), np.float32)
    music[:cut] = source[:cut]
    incoming = source[cut + skip :]
    music[cut : cut + len(incoming)] = incoming
    blend = np.sin(np.linspace(0, np.pi / 2, overlap))[:, None] ** 2
    music[cut - overlap : cut] = (1 - blend) * source[cut - overlap : cut] + blend * source[
        cut + skip - overlap : cut + skip
    ]
    # Lengthen only the already-ringing title chord, after its attack.
    tail = round(29.86 * RATE)
    original = tail + lead + skip
    rate = (len(raw) - original) / (SAMPLES - tail + round(0.045 * RATE))
    decay = stereo(path, f"atrim=start_sample={original},atempo={rate},apad,atrim=end_sample={SAMPLES-tail}")
    music[tail : tail + overlap] = (1 - blend) * music[tail : tail + overlap] + blend * decay[:overlap]
    music[tail + overlap :] = decay[overlap:]
    return music


def render_cuts(music_dir, picture, effects, output):
    fx = stereo(effects)
    if len(fx) != SAMPLES:
        raise ValueError("The effects stem must be aligned to the 32-second edit")
    output.mkdir(parents=True, exist_ok=True)
    t = np.arange(SAMPLES) / RATE
    for title, arrange, title_gain in [
        ("Three-Note Motif", three_note_motif, 0),
        ("One Shape, Six Lines", one_shape_six_lines, -4.7),
    ]:
        music = arrange(music_dir / (title + ".wav"))
        # Make room ahead of the on-frame Foley hit. The second song has another
        # bass chord at the title; set its level independently of the socket.
        times = [0, 0.65, 1.6, 25.83, 26.03, 26.29, 26.399, 26.417, 26.53, 28.96, 29.58, 30.40, 31.55]
        db = [-1.35, -1.35, 0, 0, -2.4, -9, -10.5, -0.7, 0, 0, title_gain, title_gain, title_gain * 0.35]
        music *= (10 ** (np.interp(t, times, db) / 20))[:, None]
        music[:384] *= np.sin(np.linspace(0, np.pi / 2, 384))[:, None] ** 2
        # Match programme levels before the identical effects and master processing.
        music *= 10 ** ((-15.45 - integrated(music)) / 20)
        music_pcm, fx_pcm = master(music, fx.copy())
        mux_score(picture, output / (title + ".mp4"), music_pcm + fx_pcm)
        print(title, flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("music_dir", type=Path, help="directory containing the two original WAV recordings")
    cli.add_argument("picture", type=Path, help="locked 32-second gameplay MP4")
    cli.add_argument("effects", type=Path, help="isolated 32-second effects WAV")
    cli.add_argument("output", type=Path, help="destination for the two scored MP4 files")
    args = cli.parse_args()
    render_cuts(args.music_dir, args.picture, args.effects, args.output)
