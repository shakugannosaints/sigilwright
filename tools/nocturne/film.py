"""Nocturne | 法阵工学 · 夜蛾. Render in 16:9, 24 fps, with an offline GL context."""

from argparse import ArgumentParser
from io import BytesIO
from pathlib import Path
import subprocess
import time

from flight import Flight, Cetus, Silk
from hall import Hall
import imageio_ffmpeg
import moderngl as gl
from PIL import Image, ImageFont, ImageDraw
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "shots/nocturne"
FPS = 24
FULL = """#version 430
out vec2 uv;
void main(){
    uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(uv*2.-1.,0.,1.);
}
"""


def lettering():
    """Typeset the Chinese name, English wordmark and launch line independently."""
    sheet = Image.new("L", (4096, 1600))
    pen = ImageDraw.Draw(sheet)

    def set_type(s, y, face, size, weight, space, offset=0):
        font = TTFont(ROOT / f"src/ui/styles/fonts/{face}.subset.woff2")
        data = BytesIO()
        font.flavor = None
        font.save(data)
        data.seek(0)
        f = ImageFont.truetype(data, size)
        f.set_variation_by_axes([weight])
        w = sum(f.getlength(ch) for ch in s) + (len(s) - 1) * space
        x = (sheet.width - w) * 0.5 + offset
        for ch in s:
            pen.text((x, y), ch, 255, font=f, anchor="lm")
            x += f.getlength(ch) + space

    set_type("法阵工学", 385, "NotoSerifSC", 476, 560, 86)
    set_type("SIGILWRIGHT", 838, "Cormorant", 202, 550, 67)
    set_type("STEAM", 1184, "Cormorant", 150, 650, 27, -394)
    set_type("现已发售", 1178, "NotoSerifSC", 119, 590, 32, 389)
    pen.polygon([(2048, 1150), (2066, 1179), (2048, 1208), (2030, 1179)], fill=200)
    return sheet


def tex(ctx, img):
    obj = ctx.texture(img.size, len(img.getbands()), img.tobytes(), alignment=1)
    obj.repeat_x = obj.repeat_y = False
    obj.build_mipmaps()
    obj.filter = (gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR)
    return obj


def shader(name):
    return (HERE / name).read_text(encoding="utf8")


class Film:
    def __init__(self, size, footage=OUT):
        self.footage = footage
        self.ctx = c = gl.create_standalone_context(require=430)
        self.size = size
        self.sky = tex(c, Image.open(HERE / "sky.png").convert("RGB"))
        self.type = tex(c, lettering())
        self.flight = Flight(c, tex)
        self.hall = Hall(c, self.sky)
        self.cetus = Cetus(c)
        self.silk = Silk(c)
        self.buffer = c.texture(size, 4, dtype="f2")
        self.buffer.repeat_x = self.buffer.repeat_y = False
        self.frame = c.framebuffer([self.buffer], c.depth_renderbuffer(size))
        self.black = c.texture((1, 1), 3, b"\0\0\0")
        self.game = self.black
        self.key = None
        self.accum = c.texture(size, 4, dtype="f2")
        self.accum.repeat_x = self.accum.repeat_y = False
        self.shutter = c.framebuffer([self.accum])
        self.scene = c.texture(size, 4, dtype="f2")
        self.scene.repeat_x = self.scene.repeat_y = False
        self.cut = c.framebuffer([self.scene])
        self.output = c.simple_framebuffer(size, components=4)
        self.passes = {}
        for name in ["firmament", "finish", "passage", "accumulate"]:
            prog = c.program(vertex_shader=FULL, fragment_shader=shader(name + ".glsl"))
            self.passes[name] = (prog, c.vertex_array(prog, []))

    def fullscreen(self, name, t, textures, weight=1.0):
        prog, vao = self.passes[name]
        if "T" in prog:
            prog["T"] = t
        if "weight" in prog:
            prog["weight"] = weight
        if "res" in prog:
            prog["res"] = self.size
        if "jitter" in prog:
            prog["jitter"] = self.jitter
        for i, (key, img) in enumerate(textures.items()):
            img.use(i)
            prog[key] = i
        vao.render(vertices=3)

    def load_game(self, t):
        for game, start, count, lead in [
            ("studio", 12, 144, 0.64),
            ("blueprint", 24, 144, 0.52),
            ("stars", 36, 96, 0.82),
        ]:
            if start - lead <= t < start + count / FPS:
                frame = max(0, int((t - start) * FPS + 1.0e-5))
                path = self.footage / game / f"{frame:04d}.jpg"
                if self.key != path:
                    if self.game is not self.black:
                        self.game.release()
                    with Image.open(path) as capture:
                        self.game = tex(self.ctx, capture)
                    self.key = path
                return self.game
        return self.black

    def draw(self, t):
        self.frame.use()
        self.frame.clear(0, 0, 0, 1)
        if 18 <= t < 24 or 45 <= t < 48:
            self.hall.draw(t - 45 if t >= 45 else t - 18, t >= 45)
        else:
            self.fullscreen("firmament", t, {"clouds": self.sky})
        self.cetus.draw(t)
        self.frame.color_mask = (False, False, False, False)
        self.frame.clear(depth=1.0)
        self.frame.color_mask = (True, True, True, True)
        self.frame.use()
        self.silk.draw(t, self.size[1])
        self.flight.draw(t)

    def expose(self, t, weight, game):
        pure = 12 <= t < 17.42 or 24 <= t < 29.27 or 36 <= t < 39.52
        if not pure:
            # Bridge the cut with the incoming scene, already in motion.
            shot = t
            for begin, beat in [(17.42, 18.0), (29.27, 30.0), (39.52, 40.0)]:
                if begin <= t < beat + 1.45:
                    rem = (beat + 1.45 - t) / (beat + 1.45 - begin)
                    shot = t + (beat - begin) * rem * rem
            self.draw(shot)
        source = self.buffer
        if game is not self.black:
            self.cut.use()
            self.fullscreen("passage", t, {"scene": self.buffer, "play": game})
            source = self.scene
        self.shutter.use()
        self.ctx.enable(gl.BLEND)
        self.ctx.blend_func = gl.ONE, gl.ONE
        self.fullscreen("accumulate", t, {"sampleFrame": source}, weight)
        self.ctx.disable(gl.BLEND)

    def frame_at(self, t, samples=1):
        game = self.load_game(t)
        self.shutter.use()
        self.shutter.clear(0.0, 0.0, 0.0, 0.0)
        if 12 <= t <= 17 or 24 <= t <= 29 or 36 <= t <= 39:
            samples = 1
        for i in range(samples):
            self.jitter = (
                ((i + 0.5) / samples - 0.5) / self.size[0],
                (((i * 5) % samples + 0.5) / samples - 0.5) / self.size[1],
            )
            self.expose(t + (i + 0.5) / samples * 0.48 / FPS, 1.0 / samples, game)
        self.output.use()
        self.accum.build_mipmaps(max_level=6)
        self.fullscreen("finish", t, {"source": self.accum, "letters": self.type})
        return self.output.read(components=3, alignment=1)


def encode(movie, samples, master):
    """Keep the clean master independent of the two streaming encodes."""
    name = "Nocturne-4K.mov" if master else "draft.mp4"
    codec = (
        [
            "-c:v",
            "prores_ks",
            "-profile:v",
            "3",
            "-pix_fmt",
            "yuv422p10le",
            "-bsf:v",
            "prores_metadata=color_primaries=bt709:color_trc=bt709:colorspace=bt709",
            "-movflags",
            "+write_colr",
            "-c:a",
            "pcm_s24le",
        ]
        if master
        else [
            "-c:v",
            "h264_nvenc",
            "-cq",
            "16",
            "-b:v",
            "0",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "320k",
        ]
    )
    cmd = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        "%dx%d" % movie.size,
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-i",
        str(OUT / "score.wav"),
        "-vf",
        "vflip,scale=out_color_matrix=bt709:out_range=tv",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_range",
        "tv",
        *codec,
        "-metadata",
        "title=法阵工学 · 夜蛾 | Sigilwright — Nocturne",
        str(OUT / name),
    ]
    start = time.perf_counter()
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as mux:
        for frame in range(60 * FPS):
            t = frame / FPS
            blur = samples
            if 17.42 <= t < 24 or 45 <= t < 54:
                blur = samples * 2
            elif 29.27 <= t < 31 or 34.25 <= t < 36:
                blur = samples * 3
            mux.stdin.write(movie.frame_at(t, blur))
            if frame % FPS == FPS - 1:
                status = movie.ctx.error
                if status != "GL_NO_ERROR":
                    raise RuntimeError(f"GL at {frame}: {status}")
                print(f"{(frame+1)//FPS:2}/60   {time.perf_counter()-start:.1f} s", flush=True)
        mux.stdin.close()
        if mux.wait():
            raise subprocess.CalledProcessError(mux.returncode, cmd)


if __name__ == "__main__":
    args = ArgumentParser(description=__doc__)
    args.add_argument("stills", type=float, nargs="*")
    args.add_argument("--width", type=int, default=1280)
    args.add_argument("--samples", type=int, default=6)
    args.add_argument(
        "--master", action="store_true", help="Use the 4K captures and render a ProRes 422 HQ master"
    )
    args.add_argument("--draft", action="store_true", help="Encode a quick NVENC draft")
    args.add_argument("--cover", action="store_true", help="Render the independent 16:9 key art")
    a = args.parse_args()
    if a.master:
        a.width = 3840
    OUT.mkdir(parents=True, exist_ok=True)
    movie = Film((a.width, a.width * 9 // 16), OUT / "uhd" if a.master else OUT)
    if a.cover:
        data = movie.frame_at(61, a.samples)
        Image.frombytes("RGB", movie.size, data, "raw", "RGB", 0, -1).save(OUT / "Nocturne-cover.png")
    if a.master or a.draft:
        encode(movie, a.samples, a.master)
    for t in a.stills:
        start = time.perf_counter()
        data = movie.frame_at(t, a.samples)
        print(f"{t:06.2f}  {time.perf_counter()-start:.3f} s")
        Image.frombytes("RGB", movie.size, data, "raw", "RGB", 0, -1).save(OUT / f"frame-{t:06.2f}.png")
