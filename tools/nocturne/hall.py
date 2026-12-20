"""The flying nave and the well of arches. All stonework is built here in metres."""

from math import sin, cos, pi, atan2, sqrt
from pathlib import Path

import moderngl as gl
import numpy as np


def rotation(yaw=0.0, roll=0.0, pitch=0.0):
    a, b = cos(yaw), sin(yaw)
    c, d = cos(roll), sin(roll)
    e, f = cos(pitch), sin(pitch)
    return (
        np.array([[a, 0, b], [0, 1, 0], [-b, 0, a]])
        @ np.array([[c, -d, 0], [d, c, 0], [0, 0, 1]])
        @ np.array([[1, 0, 0], [0, e, -f], [0, f, e]])
    )


def transform(pos, yaw=0.0, scale=1.0, roll=0.0, pitch=0.0, lift=0.0):
    return (*np.column_stack([rotation(yaw, roll, pitch) * scale, pos]).flatten(), lift)


def angles(n, start=0.0, end=2 * pi):
    return np.linspace(start, end, n + 1)


class Stone:
    """An indexed surface swept along a path, or revolved around the spindle."""

    def __init__(self):
        self.vertices = []
        self.indices = []
        self.count = 0

    def grid(self, x, y, z, ink):
        v = np.stack(np.broadcast_arrays(x, y, z, ink), axis=-1)
        h, w, _ = v.shape
        a = np.arange(w * h).reshape(h, w)[:-1, :-1].reshape(-1, 1)
        self.indices.append(a + np.array([0, 1, w, w, 1, w + 1]) + self.count)
        self.vertices.append(v.reshape(-1, 4))
        self.count += w * h

    def lathe(self, x, z, profile, facets=12, offset=0.0):
        y, r, tint = np.array(profile).T
        a = angles(facets, offset, offset + 2 * pi)[:, None]
        self.grid(x + r * np.cos(a), y, z + r * np.sin(a), tint)

    def box(self, x, y, z, w, h, d, tint=1.0):
        # closed square-section shaft
        sx = np.array([-1, 1, 1, -1, -1])[:, None]
        sz = np.array([-1, -1, 1, 1, -1])[:, None]
        a = np.array([0.0, 1.0, 1.0, 0.0])
        self.grid(x + sx * w * a / 2, y + np.array([-1, -1, 1, 1]) * h / 2, z + sz * d * a / 2, tint)

    def arc(self, x, y, z, radius, first, last, profile, n=24):
        a = angles(n, first, last)[:, None]
        r, d, tint = np.array(profile).T
        self.grid(x + (radius + r) * np.cos(a), y + (radius + r) * np.sin(a), z + d, tint)

    def bead(self, x, y, z, r, w, tint=1.0, n=24):
        b = angles(6)
        self.arc(x, y, z, r, 0.0, 2 * pi, list(zip(w * np.cos(b), w * np.sin(b), [tint] * 7)), n)

    def lancet(self, x, y, z, radius, height, w, gilded=False, n=18):
        offset = 0.5 * (height**2 / radius - radius)
        R = radius + offset
        angle = atan2(height, offset)
        profile = (
            [
                (0, 0.46, 0.7),
                (0, -0.46, 0.7),
                (0.07, -0.54, 1.4),
                (0.18, -0.54, 1.1),
                (0.26, -0.34, 0.52),
                (0.34, -0.34, 0.64),
                (0.45, -0.58, 2.2 if gilded else 1.35),
                (0.56, -0.58, 1.2),
                (0.7, -0.41, 0.6),
                (0.82, -0.41, 0.85),
                (0.82, -0.49, 0.85),
                (0.95, -0.49, 1.2),
                (1, -0.38, 1.0),
                (1, 0.46, 1.0),
                (0, 0.46, 0.7),
            ]
            if w > 0.14
            else [(0, 0.6, 1), (0, -0.6, 1), (0.5, -0.92, 1.3), (1, -0.6, 1), (1, 0.6, 1), (0, 0.6, 1)]
        )
        profile = [(w * r, w * d, tint) for r, d, tint in profile]
        for side in [-1, 1]:
            phi = 0 if side == 1 else pi
            self.arc(x - side * offset, y, z, R, phi, phi + angle * side, profile, n)

    def rose(self, x, y, z, r, petals):
        self.bead(x, y, z, r, r * 0.065, 1.0, 48)
        self.bead(x, y, z, r * 0.91, r * 0.018, 2.0, 48)
        self.bead(x, y, z, r * 0.23, r * 0.042, 1.25)
        for a in angles(petals)[:-1]:
            rad = r * 0.88 * sin(pi / petals) / (1 + sin(pi / petals))
            self.bead(
                x + cos(a) * (r * 0.88 - rad), y + sin(a) * (r * 0.88 - rad), z, rad, r * 0.035, 1.0, 12
            )
            b = a + pi / petals
            self.arc(
                x,
                y,
                z,
                r * 0.46,
                b - 0.034,
                b + 0.034,
                [
                    (-r * 0.23, 0.03, 0.8),
                    (-r * 0.23, -0.03, 1),
                    (r * 0.27, -0.03, 1.1),
                    (r * 0.27, 0.03, 1),
                    (-r * 0.23, 0.03, 0.8),
                ],
                1,
            )


def pier():
    s = Stone()
    s.lathe(
        0,
        0,
        [
            (-34, 1.4, 0.47),
            (-10, 0.84, 0.75),
            (-4, 0.84, 0.82),
            (-3.8, 1.05, 0.9),
            (-3.56, 1.05, 0.65),
            (-3.45, 0.92, 1.15),
            (-3.40, 0.86, 1),
            (-3.30, 0.83, 0.65),
            (-3.26, 0.82, 0.7),
            (-3.19, 0.88, 1.35),
            (-3.12, 0.88, 0.96),
            (-3.06, 0.70, 0.50),
            (2.59, 0.70, 0.72),
            (2.68, 0.77, 0.96),
            (2.82, 0.77, 0.8),
            (2.98, 0.92, 1.0),
            (3.10, 0.92, 0.68),
            (3.10, 0.68, 0.42),
            (9.88, 0.68, 0.64),
            (10, 0.85, 0.92),
            (10.1, 0.85, 1.0),
            (10.1, 0.51, 0.54),
            (12.9, 0.51, 0.67),
            (13.10, 0.64, 1.0),
            (13.16, 0.64, 1.1),
            (13.20, 0.54, 0.89),
            (17.96, 0.09, 0.95),
            (18.06, 0.12, 2.05),
            (19.22, 0.0, 1.0),
        ],
    )
    for h in (-9, -6, 0.3, 1, 3.22, 6.7, 9.66):
        r = 0.96 if h < 3.3 else 0.86
        s.lathe(
            0,
            0,
            [
                (h - 0.24, r - 0.2, 0.55),
                (h - 0.06, r, 0.75),
                (h - 0.04, r + 0.04, 1.2),
                (h, r + 0.04, 1.35),
                (h + 0.03, r, 1.2),
                (h + 0.10, r, 0.74),
                (h + 0.17, r - 0.12, 0.64),
            ],
            8,
            pi / 8,
        )
    for j, a in enumerate(angles(12)[:-1]):
        r = 0.68 if j % 3 == 0 else 0.62
        x, z = cos(a) * r, sin(a) * r
        s.lathe(
            x,
            z,
            [
                (-12, 0.16, 0.65),
                (-3.29, 0.15, 1.1),
                (-3.23, 0.22, 1.25),
                (-3.05, 0.15, 0.74),
                (0.48, 0.15, 1),
                (0.59, 0.20, 0.86),
                (0.65, 0.20, 1.3),
                (0.68, 0.17, 0.91),
                (9.96, 0.14, 1.0),
                (10.14, 0.2, 0.73),
                (10.19, 0.18, 1.32),
                (11.54, 0.14, 0.95),
                (11.64, 0.23, 1.22),
                (11.68, 0.23, 0.72),
                (13.5 + 0.75 * (j % 2), 0.0, 1.1),
            ],
            6,
        )
    return s


def arcade():
    s = Stone()
    s.lancet(0, 0.6, 0, 3.39, 4.42, 0.54, True)
    s.lancet(0, 0.55, -0.03, 3.22, 4.30, 0.084)
    for x in (-1.68, 1.68):
        s.lancet(x, 0.63, 0, 1.58, 2.37, 0.18)
        s.lancet(x, 0.63, 0, 1.45, 2.17, 0.076)
        s.rose(x, 1.77, 0, 0.44, 6)
        for d in (-0.77, 0.77):
            s.lancet(x + d, 0.56, 0.02, 0.74, 1.18, 0.079)
        s.lathe(x, 0.02, [(-3.3, 0.18, 1.0), (-3.0, 0.092, 1.0), (0.63, 0.092, 1.0)], 8)
        s.box(x, 2.42, 0, 0.06, 0.7, 0.13)
    s.rose(0, 3.55, -0.04, 0.87, 9)
    for h in (-8.32, -3.52, 5.64):
        s.box(0, h, 0, 8, 0.39, 1.0, 0.84)
        s.box(0, h - 0.22, 0, 8, 0.08, 1.3, 1.12)
        s.box(0, h + 0.25, 0, 8, 0.13, 1.44, 1.1)
    s.lancet(0, -7.41, 0, 3.55, 3.2, 0.35)
    for i in range(5):
        x = (i - 2) * 1.36
        s.lancet(x, 8.21, 0, 0.59, 1.47, 0.125, n=9)
        s.rose(x, 8.86, 0, 0.246, 5)
        s.box(x, 9.4, 0, 0.05, 0.76, 0.13)
        for p in [-0.69, 0.0]:
            s.lathe(
                x + p,
                0,
                [
                    (5.91, 0.135, 0.8),
                    (6.1, 0.08, 1.0),
                    (8.1, 0.08, 1.0),
                    (8.22, 0.117, 1.2),
                    (8.63, 0.037, 0.7),
                ],
                6,
            )
    for x in [-3.4, 0.0, 3.4]:
        s.lathe(
            x,
            0,
            [
                (-8.5, 0.27, 0.76),
                (-3.65, 0.27, 0.89),
                (-3.12, 0.21, 1.04),
                (0.5, 0.21, 1.0),
                (0.63, 0.3, 1.4),
                (0.69, 0.16, 0.7),
                (1.14, 0.0, 1.2),
            ],
            8,
        )
    return s


def gate():
    s = Stone()
    s.lancet(0.0, 0.34, 0, 3.25, 4.37, 0.66, True, 30)
    s.lancet(0.0, 0.36, 0, 2.95, 4.04, 0.15)
    for h, w, d in [(0.18, 0.11, 0.45), (0.44, 0.13, 0.28), (1.32, 0.095, 0.22)]:
        s.box(0, 5.32 + h, 0, 8.10, w, d)
    for j in range(-5, 6):
        x = j * 0.6
        y = 0.34 + sqrt(4.56**2 - (abs(x) + 1.31) ** 2)
        s.lathe(
            x,
            0,
            [
                (y + 0.09, 0.094, 1),
                (5.51, 0.08, 1.1),
                (5.73, 0.18, 0.8),
                (5.89, 0.15, 1.0),
                (6.1, 0.08, 1.0),
                (6.74, 0.1, 1.1),
                (7.1 + 0.2 * (j % 2), 0.0, 1.0),
            ],
            6,
        )
        if j != 5:
            s.lancet(x + 0.3, 6.0, 0, 0.25, 0.49, 0.065, n=6)
    for side in [-1, 1]:
        s.rose(2.51 * side, 4.56, -0.015, 0.792, 7)
        s.rose(1.17 * side, 5.04, -0.015, 0.316, 6)
    return s


def slab():
    s = Stone()
    s.box(0, -0.17, 0, 4 / 3, 0.34, 4 / 3, 0.74)
    s.box(0, -0.013, 0, 1.31, 0.056, 1.31, 0.93)
    return s


def nave():
    posts, windows, ribs, tiles = [], [], [], []
    rng = np.random.default_rng(271)
    for i in range(13):
        z = i * 8.0
        if i in (0, 1, 3, 5, 6, 7, 9, 10, 12):
            ribs.append(transform((0, 0, z)))
        for side in (-1, 1):
            posts.append(transform((side * 4, 0, z)))
            if i < 12:
                windows.append(transform((side * 4, 0, z + 4), side * pi / 2))
            posts.append(transform((side * 12, 0, z)))
            ribs.append(transform((side * 8, 0, z)))
            if i % 2 == 0:
                posts.append(transform((side * 24, -6, z + 3), scale=2))
                windows.append(transform((side * 24, -6, z + 11), side * pi / 2, 2))
        if i == 12:
            break
        for j in range(6):
            for k in range(-3, 3):
                x, zz = (k + 0.5) * 4 / 3, z + (j + 0.5) * 4 / 3
                release = 4.13 + rng.uniform(-0.61, 0.91) if zz > 52 else 0.0
                tiles.append(transform((x, -3.3, zz), lift=release))
    return posts, windows, ribs, tiles


def well():
    posts, windows, ribs, blocks = [], [], [], []
    for j in range(6):
        z = j * 9.0
        for a in angles(8)[:-1] + j * pi / 8:
            x, y = sin(a), -cos(a)
            # The nave is wound into an octagon. Arches grow in towards the eye.
            ribs.append(transform((x * 9.66, y * 9.66, z), roll=a))
            windows.append(transform((x * 10.7, y * 10.7, z + 4.5), roll=a, pitch=pi / 2))
            b = a + pi / 8
            posts.append(transform((sin(b) * 10.46, -cos(b) * 10.46, z), roll=b, pitch=pi / 2))
    rng = np.random.default_rng(849)
    for _ in range(270):
        a = rng.uniform(0, 2 * pi)
        r = rng.uniform(4.2, 8.2)
        blocks.append(
            transform(
                (r * sin(a), -r * cos(a), rng.uniform(0, 48)), a, rng.uniform(0.08, 0.62), a, a * 2, lift=r
            )
        )
    return posts, windows, ribs, blocks


SKY = """#version 330
out vec2 screen;
void main(){
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    screen = p * 2. - 1.;
    gl_Position = vec4(screen, .999, 1.);
}
"""

MASONRY = """#version 330
in vec4 vert;
in vec4 row0, row1, row2;
in float lift;
uniform vec3 eye;
uniform mat3 view;
uniform float lens, t;
uniform bool well;
out vec3 point;
out float tint;
out vec2 paving;

mat2 turn(float a) {
    return mat2(cos(a), sin(a), -sin(a), cos(a));
}

void main(){
    vec4 p = vec4(vert.xyz, 1.);
    paving = vec2(p.x+row0.w, p.y);
    if (!well && lift > 0.) {
        float dt = max(0., t-lift);
        p.y += .16;
        p.xy = turn(dt*sin(80.*lift)*1.8)*p.xy;
        p.yz = turn(dt*cos(44.*lift)*2.)*p.yz;
        p.y -= .16+4.905*dt*dt;
    }
    point = vec3(dot(p,row0), dot(p,row1), dot(p,row2));
    if (well && lift > 0.) {
        point.xy = turn(t * (.09*lift-.27))*point.xy;
        point.z -= t*lift*.46;
    }
    tint = vert.w;
    vec3 q = view * (point-eye);
    gl_Position = vec4(q.x*lens*.5625, q.y*lens, q.z*1.001-.12, q.z);
}
"""


class Hall:
    def __init__(self, ctx, sky):
        self.ctx = ctx
        self.sky = sky
        shader = Path(__file__).with_suffix(".glsl").read_text(encoding="utf-8")
        self.cloud = ctx.program(vertex_shader=SKY, fragment_shader="#version 330\n#define CLOUD\n" + shader)
        self.ink = ctx.program(vertex_shader=MASONRY, fragment_shader="#version 330\n" + shader)
        self.background = ctx.vertex_array(self.cloud, [])
        self.cloud["sky"] = 0
        self.ink["sky"] = 0
        self.layers = [[], []]
        for mesh, slow, fast in zip([pier(), arcade(), gate(), slab()], nave(), well()):
            vertices = ctx.buffer(np.vstack(mesh.vertices).astype("f4"))
            indices = ctx.buffer(np.vstack(mesh.indices).astype("u4"))
            for layer, instances in zip(self.layers, (slow, fast)):
                content = [
                    (vertices, "4f", "vert"),
                    (ctx.buffer(np.array(instances, "f4")), "4f 4f 4f 1f /i", "row0", "row1", "row2", "lift"),
                ]
                layer.append((ctx.vertex_array(self.ink, content, indices), len(instances)))

    def draw(self, t, fast=False):
        if fast:
            eye = (0.32 * sin(t * 2.3), 0.31 * cos(t * 2.3), -7.0 + 10.0 * t + 2.38 * t * t)
            bank = -0.3 + 0.46 * t + 0.134 * t * t
            lens = 1.15 - 0.24 * sin(pi * t / 3)
            pitch = 0.0
        else:
            eye = (0.72 * sin(1.47 * t - 0.48), -0.63 + 0.75 * cos(1.14 * t), -6.0 + 5.9 * t + 0.33 * t**3)
            bank = -0.18 * cos(t * 1.59) + 0.075 * sin(t * 2.14)
            lens = 1.34 + 0.11 * cos(t * 1.25)
            pitch = 0.025 - 0.036 * cos(t * 1.8)
        view = rotation(roll=bank, pitch=pitch)
        self.sky.use(0)
        for program in (self.cloud, self.ink):
            program["eye"] = eye
            program["view"].write(view.astype("f4"))
            program["lens"] = lens
            program["t"] = t
            program["well"] = fast
        self.background.render(vertices=3)
        self.ctx.enable(gl.DEPTH_TEST)
        for vao, count in self.layers[fast]:
            vao.render(instances=count)
        self.ctx.disable(gl.DEPTH_TEST)
