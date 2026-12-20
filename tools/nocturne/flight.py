"""A jointed luna moth, its silk, and the flight paths through the scenes."""

from math import cos, sin, pi, tau, exp
from pathlib import Path
import moderngl as gl
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def ease(a, b, t):
    k = max(0, min(1, (t - a) / (b - a)))
    return k * k * (3 - 2 * k)


def grid(nx, ny, k):
    u, v = np.mgrid[0 : 1 : complex(nx + 1), 0 : 1 : complex(ny + 1)]
    vertices = np.stack([u, v, np.full_like(u, k)], axis=-1).reshape(-1, 3)
    i = np.arange((nx + 1) * (ny + 1)).reshape(nx + 1, ny + 1)[:-1, :-1].reshape(-1, 1)
    return vertices, (i + np.array([0, ny + 1, 1, 1, ny + 1, ny + 2])).reshape(-1)


def lead(t):
    # x, y, half span, exposure, roll, pitch, yaw, beat phase, amplitude, dihedral
    if t >= 60:
        return 0.375, 0.042, 0.423, 1.0, 0.132, -0.04, 0.042, 1.54, 0.056, 0.027
    if t < 6:
        open_wing = ease(1.95, 3.2, t)
        dive = ease(3.4, 5.98, t)
        distance = 3.03 * exp(-0.255 * t) * (1 - 0.678 * open_wing) + 0.028
        scale = distance * (1.0 - 0.90 * dive)
        roll = -0.46 + 0.144 * min(t, 3.2) + 0.26 * sin((t - 3.2) * 2.2) * dive
        pitch = -0.11 * (1 - open_wing) - 0.68 * dive
        phase = 1.4 * t + 4.4 * max(0, t - 2.96) ** 1.56
        amp = 0.06 + 0.81 * ease(3.14, 3.8, t)
        # Start with the crescent-shaped eyespot filling the camera gate.
        u, v = 0.603, 0.168
        x = -(u * cos(roll) - v * sin(roll)) * scale * (1 - open_wing) - 0.142 * sin(pi * dive)
        y = -(u * sin(roll) + v * cos(roll)) * scale * (1 - open_wing) - 0.061 * open_wing + 0.126 * dive
        return x, y, scale, 1.03, roll, pitch, 0.0, phase, amp, 0.028
    if 18 <= t < 24:
        a = t - 18
        x = 0.19 * sin(2.17 * a - 0.61) * sin(a * 0.57 + 0.24)
        y = 0.03 - 0.122 * sin(1.79 * a + 0.3) * sin(a * 0.49)
        k = ease(3.72, 5.93, a)
        return (
            x * (1 - k),
            y,
            0.061 + 0.164 * exp(-1.75 * a) + 0.016 * sin(2.12 * a) - 0.030 * k,
            1.0,
            -0.27 * cos(2.17 * a),
            -0.74 + 0.21 * sin(2.8 * a),
            0.39 * sin(2.17 * a),
            a * 13.7,
            0.89,
            0.08,
        )
    if 30 <= t < 36:
        a = t - 30
        return (
            -0.54 + 0.171 * a,
            -0.28 + 0.085 * a - 0.148 * sin(a * 1.6),
            0.031 + 0.035 * exp(-a),
            1.4,
            -0.92 + 0.43 * sin(a * 2.3),
            -0.37,
            0.32,
            a * 12.0,
            0.82,
            0.05,
        )
    if 40 <= t < 42:
        a = t - 40
        k = ease(1.18, 2.17, a)
        return (
            0.0,
            0.017 - 0.08 * k,
            0.186 + 0.06 * a + 0.21 * k,
            0.52 + 0.45 * k,
            0.0,
            -0.13,
            0.0,
            a * 1.3,
            0.018,
            1.28 - 1.27 * k,
        )
    if 45 <= t < 48:
        a = t - 45
        return (
            0.14 * sin(4.0 * a),
            0.084 * cos(4.0 * a),
            0.118 * exp(-a * 0.8) + 0.029,
            1.0,
            a * 2.7,
            -0.64,
            0.18,
            a * 14.5,
            0.87,
            0.12,
        )
    if 51 <= t < 54:
        a = t - 51
        k = ease(1.51, 3.0, a)
        return (
            0.0,
            0.05,
            0.38 + 0.076 * sin(3.0 * a) - 0.366 * k,
            1.0,
            0.16 * sin(4.0 * a),
            -0.12 - 0.71 * k,
            0.04,
            6.28 * a + 0.4,
            0.77 - 0.21 * sin(a * 3.1),
            0.08,
        )
    if 54 <= t < 59.7:
        a = t - 54
        return 0.0, 0.211, 0.048, 0.93, 0.0, 0.04, 0.0, a * 3.3, 0.6 * exp(-a * 0.92) + 0.05, 0.041


class Flight:
    def __init__(self, c, texture):
        self.c = c
        self.wing = texture(c, Image.open(HERE / "wing.png"))
        vertices, indices = [], []
        for nx, ny, k in [(62, 46, 1), (62, 46, -1), (90, 32, 2), (190, 1, 3), (190, 1, -3)]:
            v, i = grid(nx, ny, k)
            indices.extend(i + len(vertices))
            vertices.extend(v)
        self.prog = c.program(
            vertex_shader=(HERE / "moth.vert").read_text(), fragment_shader=(HERE / "moth.frag").read_text()
        )
        self.instances = c.buffer(reserve=512 * 40)
        self.vao = c.vertex_array(
            self.prog,
            [
                (c.buffer(np.float32(vertices)), "3f", "shape"),
                (self.instances, "4f 4f 2f/i", "pos", "pose", "cycle"),
            ],
            c.buffer(np.int32(indices)),
        )
        self.rand = np.random.default_rng(7901).uniform(size=(246, 6))

    def draw(self, t):
        moth = lead(t)
        fly = []
        if 48 <= t < 54:
            # A spiral of individual insects, not a tiled image.
            for a, b, c, d, e, f in self.rand:
                v = (a + 0.29 * (t - 48)) % 1.0
                theta = t * 1.86 + v * 3.1 + tau * int(b * 7) / 7.0 + c * 0.6
                r = 0.06 + 1.1 * v**1.9
                if t > 51:
                    r += 0.37 * ease(51, 52, t)
                size = (0.004 + 0.093 * v**3) * (0.57 + 0.58 * e)
                fly.append(
                    (
                        r * cos(theta),
                        r * sin(theta),
                        size,
                        0.05 if d < 0.68 else 0.97,
                        theta - pi * 0.64,
                        -0.36 + 0.59 * d,
                        0.67 * e,
                        (8.0 + e * 4) * t + f * tau,
                        0.81,
                        0.15,
                    )
                )
        if moth:
            fly.append(moth)
        if not fly:
            return
        self.c.enable(gl.DEPTH_TEST)
        self.wing.use(0)
        self.prog["atlas"] = 0
        self.prog["T"] = t
        self.instances.write(np.float32(fly))
        self.vao.render(instances=len(fly))
        self.c.disable(gl.DEPTH_TEST)


class Cetus:
    def __init__(self, c):
        self.c = c
        vertices, indices = [], []
        for nx, ny, k in [(288, 192, 1), (105, 40, 2), (105, 40, -2), (90, 44, 3), (90, 44, -3), (40, 32, 4)]:
            v, i = grid(nx, ny, k)
            indices.extend(i + len(vertices))
            vertices.extend(v)
        self.prog = c.program(
            vertex_shader=(HERE / "cetus.vert").read_text(), fragment_shader=(HERE / "cetus.frag").read_text()
        )
        self.model = c.vertex_array(
            self.prog, [(c.buffer(np.float32(vertices)), "3f", "mesh")], c.buffer(np.int32(indices))
        )
        seeds = np.random.default_rng(422).uniform(size=(132000, 3))
        seeds[:, 2] = np.select(
            [seeds[:, 2] < 0.70, seeds[:, 2] < 0.80, seeds[:, 2] < 0.90, seeds[:, 2] < 0.95],
            [1, 2, -2, 3],
            default=-3,
        )
        self.stars = c.vertex_array(self.prog, [(c.buffer(np.float32(seeds)), "3f", "mesh")])

    def draw(self, t):
        if 30 <= t < 36 or 42 <= t < 45:
            self.c.enable(gl.BLEND | gl.DEPTH_TEST | gl.PROGRAM_POINT_SIZE)
            self.c.blend_func = gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA
            self.prog["T"] = t
            self.prog["vapor"] = 0.0
            self.model.render()
            self.c.disable(gl.DEPTH_TEST)
            self.c.blend_func = gl.ONE, gl.ONE
            self.prog["vapor"] = 1.0
            self.stars.render(mode=gl.POINTS)
            self.c.disable(gl.BLEND | gl.PROGRAM_POINT_SIZE)


class Silk:
    def __init__(self, c):
        self.c = c
        self.lines = c.buffer(reserve=1024 * 16)

        def pair(name):
            source = (HERE / name).read_text()
            return c.program(
                vertex_shader="#version 430\n#define VERT\n" + source,
                fragment_shader="#version 430\n" + source,
            )

        self.p = pair("filament.glsl")
        self.ribbon = c.vertex_array(self.p, [(self.lines, "4f", "coord")])
        self.m = pair("motes.glsl")
        seeds = np.random.default_rng(14).uniform(size=(2143, 4))
        self.dust = c.vertex_array(self.m, [(c.buffer(np.float32(seeds)), "4f", "seed")])

    def draw(self, t, height):
        moth = lead(t)
        self.c.enable(gl.BLEND | gl.PROGRAM_POINT_SIZE)
        self.c.blend_func = gl.ONE, gl.ONE
        self.m["T"] = t
        self.m["height"] = height
        self.m["opacity"] = 0.33 if t >= 54 else 0.27 if 40 <= t < 42 else 0.8
        self.dust.render(mode=gl.POINTS)
        self.c.disable(gl.PROGRAM_POINT_SIZE)
        self.c.blend_func = gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA
        u = np.linspace(0.0, 1.0, 351)
        self.p["T"] = t
        if t >= 60:
            path = np.array([0.388 + 0.58 * u * np.sin(7.0 * u + 0.94), -0.068 - 0.75 * u])
            self.stroke(t, u, path, 0.0018 + 0.008 * u**2, 1.0)
        elif moth and 2.75 < t < 54:
            x, y, span, _, roll, pitch, *_ = moth
            x += 0.27 * span * sin(roll)
            y -= 0.27 * span * cos(roll) * cos(pitch)
            sway = u * np.sin(8 * u + 3.88 * t)
            if t < 6:
                length = ease(2.75, 3.61, t)
                path = np.array([x + (0.38 * sway + 0.17 * u) * length, y - u * 1.02 * length])
            elif t < 24:
                path = np.array(
                    [x - 0.67 * u * u + 0.51 * sway, y - 0.89 * u + 0.053 * u * np.sin(11 * u + 2.45 * t)]
                )
            elif t < 36:
                path = np.array([x - 1.44 * u, y - 0.69 * u + 0.45 * sway])
            elif t < 42:
                path = np.array([x + 0.19 * u * np.sin(12 * u - 4 * t) * ease(41.1, 42, t), y - 0.72 * u])
            else:
                path = np.array(
                    [x + 0.99 * u * np.cos(5.2 * u - 3.55 * t), y + u * np.sin(5.2 * u - 3.55 * t)]
                )
            self.stroke(t, u, path, 0.0015 + 0.008 * u**2, 1.0)
        elif 6 <= t < 10:
            a = t - 6.0
            theta = 6.0 * u + 2.7 * a
            rad = 0.057 + 0.31 * a - 0.84 * u
            path = np.array([rad * np.cos(theta), rad * np.sin(theta) * (0.42 + 0.16 * a)])
            self.stroke(t, u, path, 0.0009 + 0.006 * u * u, ease(9.9, 8.4, t))
        elif 42 <= t < 45:
            path = np.array(
                [1.1 - 2.34 * u, 0.33 * np.sin(t * 3.0 + u * 6.36) + 0.12 * np.sin(3.8 * u - 1.0)]
            )
            self.stroke(t, u, path, 0.0025 + 0.002 * np.sin(8.0 * u + 3.0 * t), 0.78)
        self.c.disable(gl.BLEND)

    def stroke(self, t, u, path, width, opacity):
        tangent = np.gradient(path, axis=1)
        normal = np.array([-tangent[1], tangent[0]]) / np.maximum(1e-8, np.linalg.norm(tangent, axis=0))
        for i in range(-2, 3):
            delta = i * 0.013 * u * np.sin(14.0 * u + 3.0 * t + 0.24 * i)
            side = width if i == 0 else 0.00052 + u * 0.0008
            strip = np.empty((len(u), 2, 4), "f4")
            for j, s in enumerate([-1, 1]):
                strip[:, j, :2] = (path + normal * (delta + s * side)).T
                strip[:, j, 2] = u
                strip[:, j, 3] = s
            self.lines.write(strip)
            self.p["weight"] = opacity * (1 if i == 0 else 0.58)
            self.ribbon.render(mode=gl.TRIANGLE_STRIP, vertices=len(u) * 2)
