"""Search a 9-triangle Sri Yantra (4 up, 5 down, one vertical axis) with many triple concurrences.
Each triangle: base y B, apex y A, half-width W (axis x = 0). Construction: each new triangle's base
passes through an existing crossing, its left edge through two existing crossings (mirror gives the right)."""
import itertools, json, math, random, sys
from pathlib import Path

TOL = 1e-6
POINT_SPACING = 4e-3  # Keep separate witnesses distinct at the game's 0.001 relation tolerance.

def edges(t):
    B, A, W = t
    return [((-W, B), (W, B)), ((-W, B), (0, A)), ((W, B), (0, A))]

def seg_x(p, q, r, s):
    d = (q[0]-p[0])*(s[1]-r[1]) - (q[1]-p[1])*(s[0]-r[0])
    if abs(d) < 1e-12: return None
    u = ((r[0]-p[0])*(s[1]-r[1]) - (r[1]-p[1])*(s[0]-r[0])) / d
    v = ((r[0]-p[0])*(q[1]-p[1]) - (r[1]-p[1])*(q[0]-p[0])) / d
    if -1e-9 <= u <= 1+1e-9 and -1e-9 <= v <= 1+1e-9:
        return (p[0]+u*(q[0]-p[0]), p[1]+u*(q[1]-p[1]))
    return None

def on_seg(pt, e, tol=TOL):
    (x1,y1),(x2,y2) = e
    dx, dy = x2-x1, y2-y1
    L2 = dx*dx+dy*dy
    s = ((pt[0]-x1)*dx+(pt[1]-y1)*dy)/L2
    if s < -1e-6 or s > 1+1e-6: return False
    px, py = x1+s*dx, y1+s*dy
    return math.hypot(pt[0]-px, pt[1]-py) <= tol

def crossings(tris):
    pts = []
    E = [(i, e) for i, t in enumerate(tris) for e in edges(t)]
    for (i, e), (j, f) in itertools.combinations(E, 2):
        if i == j: continue
        p = seg_x(*e, *f)
        if p: pts.append(p)
    return pts

def triples(tris):
    """Three different lines supplied by three different triangles; shared bases
    and coincident sides are one line, irrespective of the number of owners."""
    out = []
    for p in crossings(tris):
        if any(math.hypot(p[0]-q[0], p[1]-q[1]) < POINT_SPACING for q in out): continue
        lines = []
        for i, t in enumerate(tris):
            for e in edges(t):
                if not on_seg(p, e): continue
                a, b = e
                for old, owners in lines:
                    u, v = old
                    dx, dy = v[0]-u[0], v[1]-u[1]
                    if all(abs((q[0]-u[0])*dy-(q[1]-u[1])*dx) <= 1e-7*math.hypot(dx,dy) for q in e):
                        owners.add(i); break
                else: lines.append((e, {i}))
        if len(lines) < 3: continue
        assigned = {}
        def assign(line, seen):
            for owner in lines[line][1]:
                if owner in seen: continue
                seen.add(owner)
                if owner not in assigned or assign(assigned[owner], seen):
                    assigned[owner] = line; return True
            return False
        for line in range(len(lines)):
            if assign(line, set()) and len(assigned) >= 3:
                out.append(p); break
    return out

def fit_tri(base_pt, p1, p2, up):
    """Base through base_pt (y = B); left edge the line through p1, p2 (both x <= 0)."""
    B = base_pt[1]
    if abs(p2[0]-p1[0]) < 1e-9: return None
    if abs(p1[1]-B) < 1e-6 and abs(p2[1]-B) < 1e-6: return None
    k = (p2[1]-p1[1])/(p2[0]-p1[0])
    A = p1[1] - k*p1[0]           # line at x = 0
    if abs(k) < 1e-6: return None
    W = (A - B)/k                  # at y = B: x = -W  → B = A + k(-W)
    if W <= 0.05 or W > 1: return None
    # Keep reference constructions above the initial drawing precision (0.12).
    if max(abs(A - B), W) < 0.14: return None
    if up and A <= B: return None
    if not up and A >= B: return None
    # inside the unit circle
    if math.hypot(W, B) > 0.999 or abs(A) > 1.0001: return None
    return (B, A, W)

def search(seed, tries=4000):
    rnd = random.Random(seed)
    best = None
    for _ in range(tries):
        # Two outer triangles with vertices on the unit circle.
        b1 = rnd.uniform(0.2, 0.55); b2 = -rnd.uniform(0.2, 0.55)
        tris = [(b1, -0.998, 0.998*math.sqrt(1-b1*b1)), (b2, 0.998, 0.998*math.sqrt(1-b2*b2))]  # down, up
        ups = [False, True]
        plan = [False, True, False, True, False, True, False]  # remaining: 3 more up, 4 more down
        rnd.shuffle(plan)
        ok = True
        for up in plan:
            C = [p for p in crossings(tris) if p[0] <= 1e-9]
            for t in tris:
                B, A, W = t
                C += [(-W, B), (0.0, A), (0.0, B)]
            C += [(0.0, y) for y in (-0.998, 0.998)]
            cand = []
            for _ in range(500):
                if len(C) < 3: break
                bp, q1, q2 = rnd.sample(C, 3)
                t = fit_tri(bp, q1, q2, up)
                if t: cand.append(t)
            cand = list(dict.fromkeys(t for t in cand if all(max(abs(t[0]-o[0]), abs(t[1]-o[1]), abs(t[2]-o[2])) > 0.03 for o in tris)))
            if not cand: ok = False; break
            scored = [(len(triples(tris + [t])), rnd.random(), t) for t in cand]
            scored.sort(reverse=True)
            tris.append(scored[0][2]); ups.append(up)
        if not ok: continue
        n = len(triples(tris))
        if not best or n > best[0]:
            best = (n, tris, ups)
    return best

if __name__ == '__main__':
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    result = search(seed, int(sys.argv[2]) if len(sys.argv) > 2 else 600)
    if result is None: raise SystemExit('No valid nine-triangle construction found.')
    n, tris, ups = result
    data = {'n': n, 'tris': tris, 'ups': ups}
    if len(sys.argv) > 3:
        Path(sys.argv[3]).write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
        print(n)
    else: print(json.dumps(data, indent=2))
