//! f64 primitive facts ported from src/content/primitives/*.ts.
//! Polylines are a display projection; economic rules must use analytic facts.
use crate::document::{Binding, Params, ShapeDef, SigilDoc};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    f64::consts::{PI, TAU},
    sync::atomic::{AtomicBool, Ordering},
};

pub const MAX_DEPTH: u8 = 32;
pub const MAX_SCENE_SHAPES: usize = 100_000;
pub const MAX_SCENE_POINTS: usize = 1_000_000;
pub const CIRCLE_SEGMENTS: usize = 128;
pub const RAY_DRAW_LENGTH: f64 = 3.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
    fn add(self, b: Self) -> Self {
        Self::new(self.x + b.x, self.y + b.y)
    }
    fn sub(self, b: Self) -> Self {
        Self::new(self.x - b.x, self.y - b.y)
    }
    fn scale(self, s: f64) -> Self {
        Self::new(self.x * s, self.y * s)
    }
    fn length(self) -> f64 {
        crate::math::hypot2(self.x, self.y)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "t")]
pub enum Curve {
    #[serde(rename = "circle")]
    Circle { c: Point, r: f64 },
    #[serde(rename = "seg")]
    Segment { a: Point, b: Point },
    #[serde(rename = "ray")]
    Ray { o: Point, d: Point },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ArcInfo {
    pub c: Point,
    pub r: f64,
    pub p0: Point,
    pub p1: Point,
    pub t0: Point,
    pub t1: Point,
    pub path: Vec<Point>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PetalInfo {
    pub half: f64,
    pub k: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CurveInfo {
    pub kind: String,
    pub c: Point,
    #[serde(rename = "R", alias = "r")]
    pub r: f64,
    pub rot: f64,
    pub n: usize,
    pub path: Vec<Point>,
    #[serde(default)]
    pub petal: Option<PetalInfo>,
    #[serde(default)]
    pub cusps: Option<Vec<Point>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct StarInfo {
    pub n: usize,
    pub k: usize,
    pub inner: Vec<Point>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SnapPoint {
    pub p: Point,
    pub kind: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ShapeGeometry {
    pub family: String,
    pub curves: Vec<Curve>,
    pub vertices: Vec<Point>,
    #[serde(alias = "anchorPoints")]
    pub anchor_points: Vec<Point>,
    pub center: Option<Point>,
    pub radius: Option<f64>,
    pub sides: Option<usize>,
    pub size: f64,
    pub extent: f64,
    pub star_inner: Option<Vec<Point>>,
    #[serde(default)]
    pub star: Option<StarInfo>,
    #[serde(default)]
    pub arc: Option<ArcInfo>,
    #[serde(default)]
    pub curve: Option<CurveInfo>,
    #[serde(default)]
    pub snaps: Vec<SnapPoint>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Polyline {
    pub points: Vec<Point>,
    pub closed: bool,
    /// Nested ids are escaped path segments; the first segment selects the host.
    pub shape_id: String,
    pub depth: u8,
}

#[derive(Clone, Copy)]
struct Transform {
    a: f64,
    b: f64,
    c: f64,
    d: f64,
    x: f64,
    y: f64,
}

impl Transform {
    const IDENTITY: Self = Self {
        a: 1.0,
        b: 0.0,
        c: 0.0,
        d: 1.0,
        x: 0.0,
        y: 0.0,
    };
    fn point(self, p: Point) -> Point {
        Point::new(
            self.a * p.x + self.c * p.y + self.x,
            self.b * p.x + self.d * p.y + self.y,
        )
    }
    fn then(self, next: Self) -> Self {
        let origin = self.point(Point::new(next.x, next.y));
        Self {
            a: self.a * next.a + self.c * next.b,
            b: self.b * next.a + self.d * next.b,
            c: self.a * next.c + self.c * next.d,
            d: self.b * next.c + self.d * next.d,
            x: origin.x,
            y: origin.y,
        }
    }
    fn nested(p: &Params) -> Result<Self, String> {
        let r = param(p, "r")?;
        let angle = param(p, "rot")?;
        let winding = if p.get("w") == Some(&-1.0) { -1.0 } else { 1.0 };
        Ok(Self {
            a: r * crate::math::cos(angle),
            b: r * crate::math::sin(angle),
            c: -r * crate::math::sin(angle) * winding,
            d: r * crate::math::cos(angle) * winding,
            x: param(p, "cx")?,
            y: param(p, "cy")?,
        })
    }
}

fn param(p: &Params, key: &str) -> Result<f64, String> {
    p.get(key)
        .copied()
        .filter(|n| n.is_finite())
        .ok_or_else(|| format!("missing or invalid parameter {key}"))
}
fn polar(r: f64, a: f64) -> Point {
    Point::new(r * crate::math::cos(a), r * crate::math::sin(a))
}
fn center(p: &Params) -> Result<Point, String> {
    Ok(Point::new(param(p, "cx")?, param(p, "cy")?))
}
fn positive(p: &Params, key: &str) -> Result<f64, String> {
    let value = param(p, key)?;
    if value > 0.0 {
        Ok(value)
    } else {
        Err(format!("{key} must be positive"))
    }
}
fn integer(p: &Params, key: &str, low: usize, high: usize) -> Result<usize, String> {
    let value = param(p, key)?;
    if value.fract() == 0.0 && value >= low as f64 && value <= high as f64 {
        Ok(value as usize)
    } else {
        Err(format!("{key} must be an integer in {low}..={high}"))
    }
}
fn cancelled(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("cancelled".into())
    } else {
        Ok(())
    }
}
pub fn regular_vertices(c: Point, r: f64, rot: f64, n: usize) -> Vec<Point> {
    (0..n)
        .map(|i| c.add(polar(r, rot + TAU * i as f64 / n as f64)))
        .collect()
}
fn segments(points: &[Point], closed: bool) -> Vec<Curve> {
    let mut curves: Vec<_> = points
        .windows(2)
        .map(|p| Curve::Segment { a: p[0], b: p[1] })
        .collect();
    if closed && points.len() > 2 {
        curves.push(Curve::Segment {
            a: *points.last().unwrap(),
            b: points[0],
        });
    }
    curves
}
fn max_extent(points: &[Point]) -> f64 {
    points.iter().map(|p| p.length()).fold(0.0, f64::max)
}

#[allow(
    clippy::too_many_arguments,
    reason = "Mirrors the source geometry record in the primitive ports"
)]
fn geometry(
    family: &str,
    curves: Vec<Curve>,
    vertices: Vec<Point>,
    center: Option<Point>,
    radius: Option<f64>,
    sides: Option<usize>,
    size: f64,
    extent: f64,
) -> ShapeGeometry {
    ShapeGeometry {
        family: family.into(),
        curves,
        anchor_points: vertices.clone(),
        vertices,
        center,
        radius,
        sides,
        size,
        extent,
        star_inner: None,
        star: None,
        arc: None,
        curve: None,
        snaps: Vec::new(),
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ArcDetails {
    pub a: Point,
    pub b: Point,
    pub c: Point,
    pub r: f64,
    pub h: f64,
    pub bulge: Point,
    pub sweep: f64,
    pub path: Vec<Point>,
    pub t0: Point,
    pub t1: Point,
    pub mid: Point,
    pub normal: Point,
    pub flat: bool,
}

/// The source's chord-based arc evaluation avoids cancellation on shallow arcs.
pub fn arc_info(p: &Params) -> Result<ArcDetails, String> {
    let a = Point::new(param(p, "x1")?, param(p, "y1")?);
    let b = Point::new(param(p, "x2")?, param(p, "y2")?);
    let length = b.sub(a).length();
    let h = param(p, "h")?;
    let half = length / 2.0;
    let u = if length > 0.0 {
        b.sub(a).scale(1.0 / length)
    } else {
        Point::new(1.0, 0.0)
    };
    let normal = Point::new(-u.y, u.x);
    let mid = Point::new(a.x + (b.x - a.x) * 0.5, a.y + (b.y - a.y) * 0.5);
    let bulge = mid.add(normal.scale(h));
    if length == 0.0 || h.abs() <= length * 1e-12 {
        return Ok(ArcDetails {
            a,
            b,
            c: mid,
            r: half,
            h,
            bulge,
            sweep: 0.0,
            path: vec![a, b],
            t0: u,
            t1: u,
            mid,
            normal,
            flat: true,
        });
    }
    let radius = (half * half + h * h) / (2.0 * h.abs());
    let r = if radius > 0.0 && radius.is_finite() {
        radius
    } else {
        (half * (half / h.abs()) + h.abs()) / 2.0
    };
    let k = h - h.signum() * r;
    let c = mid.add(normal.scale(k));
    let ccw = (crate::math::atan2(b.y - c.y, b.x - c.x) - crate::math::atan2(a.y - c.y, a.x - c.x))
        .rem_euclid(TAU);
    let sweep = if h.abs() < length * 1e-6 || length < h.abs() * 1e-6 {
        -4.0 * crate::math::atan2(h, half)
    } else if h < 0.0 {
        ccw
    } else {
        ccw - TAU
    };
    let steps = 8_usize.max((sweep.abs() / (PI / 36.0)).ceil() as usize);
    let mut path = Vec::with_capacity(steps + 1);
    for i in 0..=steps {
        let theta = sweep * i as f64 / steps as f64;
        let x = -half * crate::math::cos(theta) + k * crate::math::sin(theta);
        let y = 2.0 * k * crate::math::sin(theta / 2.0).powi(2) - half * crate::math::sin(theta);
        path.push(mid.add(u.scale(x).add(normal.scale(y))));
    }
    path[0] = a;
    path[steps] = b;
    let travel = sweep.signum();
    let tangent = |x| u.scale(travel * k / r).add(normal.scale(travel * x / r));
    Ok(ArcDetails {
        a,
        b,
        c,
        r,
        h,
        bulge,
        sweep,
        path,
        t0: tangent(-half),
        t1: tangent(half),
        mid,
        normal,
        flat: false,
    })
}

pub fn arc_path(p: &Params) -> Result<(Vec<Point>, f64, f64, bool), String> {
    let a = arc_info(p)?;
    Ok((a.path, a.sweep, a.r, a.flat))
}

/// Source primitive outline facts. Unsupported inputs return errors atomically.
pub fn shape_geometry(shape: &ShapeDef) -> Result<ShapeGeometry, String> {
    let p = &shape.p;
    let mut result = match shape.prim.as_str() {
        "circle" | "sub" => {
            let c = center(p)?;
            let r = positive(p, "r")?;
            if shape.prim == "sub" {
                param(p, "rot")?;
                let did = param(p, "did")?;
                if did < 0.0 || did.fract() != 0.0 || did > 9_007_199_254_740_991.0 {
                    return Err("invalid sub-sigil design id".into());
                }
            }
            let mut g = geometry(
                "circle",
                vec![Curve::Circle { c, r }],
                vec![],
                Some(c),
                Some(r),
                None,
                r,
                c.length() + r,
            );
            g.anchor_points.push(c);
            g
        }
        "tri" | "square" | "pent" | "hex" | "star" => {
            let c = center(p)?;
            let r = positive(p, "R")?;
            let rot = param(p, "rot")?;
            let n = match shape.prim.as_str() {
                "tri" => 3,
                "square" => 4,
                "pent" => 5,
                "hex" => 6,
                _ => integer(p, "n", 5, 8)?,
            };
            let vs = regular_vertices(c, r, rot, n);
            let extent = max_extent(&vs);
            if shape.prim == "star" {
                let k = integer(p, "k", 2, 3)?;
                if ![(5, 2), (7, 2), (7, 3), (8, 3)].contains(&(n, k)) {
                    return Err(format!(
                        "unsupported star pair {{{n}/{k}}}; compound stars must be expanded"
                    ));
                }
                let curves = (0..n)
                    .map(|i| Curve::Segment {
                        a: vs[i],
                        b: vs[(i + k) % n],
                    })
                    .collect();
                let inner_r = r * crate::math::cos(PI * k as f64 / n as f64)
                    / crate::math::cos(PI / n as f64);
                let mut g = geometry("star", curves, vs, Some(c), Some(r), Some(n), r, extent);
                g.star_inner = Some(regular_vertices(
                    c,
                    inner_r,
                    rot + ((k + 1) % 2) as f64 * PI / n as f64,
                    n,
                ));
                g.star = Some(StarInfo {
                    n,
                    k,
                    inner: g.star_inner.clone().unwrap(),
                });
                g
            } else {
                geometry(
                    "polygon",
                    segments(&vs, true),
                    vs,
                    Some(c),
                    Some(r),
                    Some(n),
                    r,
                    extent,
                )
            }
        }
        "segment" => {
            let a = Point::new(param(p, "x1")?, param(p, "y1")?);
            let b = Point::new(param(p, "x2")?, param(p, "y2")?);
            geometry(
                "segment",
                vec![Curve::Segment { a, b }],
                vec![a, b],
                Some(a.add(b).scale(0.5)),
                None,
                None,
                b.sub(a).length(),
                a.length().max(b.length()),
            )
        }
        "ray" => {
            let o = Point::new(param(p, "x")?, param(p, "y")?);
            geometry(
                "ray",
                vec![Curve::Ray {
                    o,
                    d: polar(1.0, param(p, "a")?),
                }],
                vec![o],
                Some(o),
                None,
                None,
                1.0,
                o.length(),
            )
        }
        "itri" => {
            let a = Point::new(param(p, "ax")?, param(p, "ay")?);
            let h = positive(p, "h")?;
            let w = positive(p, "w")?;
            let d = polar(1.0, param(p, "rot")?);
            let mid = a.add(d.scale(h));
            let normal = Point::new(-d.y, d.x).scale(w);
            let vs = vec![a, mid.add(normal), mid.sub(normal)];
            let centroid = vs
                .iter()
                .copied()
                .fold(Point::default(), Point::add)
                .scale(1.0 / 3.0);
            // Preserve the TS circumcircle degeneracy threshold exactly.
            let [b, c] = [vs[1], vs[2]];
            let determinant = 2.0 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
            let radius = if determinant.abs() < 1e-12 {
                0.0
            } else {
                let square = |q: Point| q.x * q.x + q.y * q.y;
                Point::new(
                    (square(a) * (b.y - c.y) + square(b) * (c.y - a.y) + square(c) * (a.y - b.y))
                        / determinant,
                    (square(a) * (c.x - b.x) + square(b) * (a.x - c.x) + square(c) * (b.x - a.x))
                        / determinant,
                )
                .sub(a)
                .length()
            };
            let extent = max_extent(&vs);
            geometry(
                "polygon",
                segments(&vs, true),
                vs,
                Some(centroid),
                Some(radius),
                Some(3),
                h.max(w),
                extent,
            )
        }
        "arc" => {
            let a = arc_info(p)?;
            let ends = vec![a.a, a.b];
            let length = ends[1].sub(ends[0]).length();
            let mut g = geometry(
                "arc",
                segments(&a.path, false),
                ends,
                None,
                None,
                None,
                if a.flat { length } else { a.r.min(length) },
                max_extent(&a.path),
            );
            g.snaps = vec![
                SnapPoint {
                    p: a.a,
                    kind: "vertex".into(),
                },
                SnapPoint {
                    p: a.b,
                    kind: "vertex".into(),
                },
                SnapPoint {
                    p: a.bulge,
                    kind: "mid".into(),
                },
            ];
            if !a.flat {
                g.snaps.push(SnapPoint {
                    p: a.c,
                    kind: "center".into(),
                });
                g.arc = Some(ArcInfo {
                    c: a.c,
                    r: a.r,
                    p0: a.a,
                    p1: a.b,
                    t0: a.t0,
                    t1: a.t1,
                    path: a.path,
                });
            }
            g
        }
        "rose" | "cycloid" | "spiral" => {
            let c = center(p)?;
            let r = positive(p, "R")?;
            let rot = param(p, "rot")?;
            let n = if shape.prim == "spiral" {
                integer(p, "q", 2, 12)?
            } else {
                let n = integer(p, "n", 3, 12)?;
                if ![3, 4, 5, 6, 8, 10, 12].contains(&n) {
                    return Err("unsupported curve count".into());
                }
                n
            };
            let mut path = Vec::new();
            let (vertices, size, extent, sides) = if shape.prim == "rose" {
                let k = if n % 2 == 1 { n as f64 } else { n as f64 / 2.0 };
                let half = PI / (2.0 * k);
                let steps = 2 * ((24.0_f64.max(120.0 / n as f64) / 2.0).ceil() as usize);
                for petal in 0..n {
                    let axis = rot + TAU * petal as f64 / n as f64;
                    for i in 0..=steps {
                        if petal > 0 && i == 0 {
                            continue;
                        }
                        let delta = -half + 2.0 * half * i as f64 / steps as f64;
                        path.push(if i == 0 || i == steps {
                            c
                        } else {
                            c.add(polar(r * crate::math::cos(k * delta), axis + delta))
                        });
                    }
                }
                let tips = regular_vertices(c, r, rot, n);
                let extent = max_extent(&tips);
                (tips, r * crate::math::sin(PI / (2.0 * k)), extent, Some(n))
            } else if shape.prim == "cycloid" {
                let small_r = r / n as f64;
                let steps = 96.max(24 * n);
                for i in 0..=steps {
                    let t = TAU * i as f64 / steps as f64;
                    let x = (r - small_r) * crate::math::cos(t)
                        + small_r * crate::math::cos(((r - small_r) / small_r) * t);
                    let y = (r - small_r) * crate::math::sin(t)
                        - small_r * crate::math::sin(((r - small_r) / small_r) * t);
                    path.push(Point::new(
                        c.x + x * crate::math::cos(rot) - y * crate::math::sin(rot),
                        c.y + x * crate::math::sin(rot) + y * crate::math::cos(rot),
                    ));
                }
                let tips = regular_vertices(c, r, rot, n);
                let extent = max_extent(&tips);
                (tips, r, extent, Some(n))
            } else {
                let theta = n as f64 * PI / 2.0;
                let winding = p.get("w").copied().unwrap_or(1.0);
                if winding != 1.0 && winding != -1.0 {
                    return Err("spiral w must be 1 or -1".into());
                }
                let phi = (1.0 + crate::math::sqrt(5.0)) / 2.0;
                let steps = 24 * n;
                for i in 0..=steps {
                    let th = theta * i as f64 / steps as f64;
                    let rho = r * phi.powf(-(theta - th) / (PI / 2.0));
                    path.push(c.add(polar(rho, rot + winding * th)));
                }
                (
                    vec![*path.last().unwrap(), path[0]],
                    r,
                    max_extent(&path),
                    None,
                )
            };
            let mut g = geometry(
                "curve",
                segments(&path, false),
                vertices,
                Some(c),
                Some(r),
                sides,
                size,
                extent,
            );
            if shape.prim == "spiral" {
                g.anchor_points.truncate(1);
            }
            let petal = if shape.prim == "rose" {
                let k = if n % 2 == 1 { n as f64 } else { n as f64 / 2.0 };
                Some(PetalInfo {
                    half: PI / (2.0 * k),
                    k,
                })
            } else {
                None
            };
            g.curve = Some(CurveInfo {
                kind: shape.prim.clone(),
                c,
                r,
                rot,
                n,
                path,
                petal,
                cusps: if shape.prim == "cycloid" {
                    Some(g.vertices.clone())
                } else {
                    None
                },
            });
            g
        }
        prim => return Err(format!("unsupported primitive: {prim}")),
    };
    if result.snaps.is_empty() {
        let mut snaps = Vec::new();
        if let Some(c) = result.center
            && !matches!(shape.prim.as_str(), "segment" | "ray")
        {
            snaps.push(SnapPoint {
                p: c,
                kind: "center".into(),
            });
        }
        snaps.extend(result.vertices.iter().map(|p| SnapPoint {
            p: *p,
            kind: "vertex".into(),
        }));
        if matches!(result.family.as_str(), "polygon" | "star" | "segment") {
            for c in &result.curves {
                if let Curve::Segment { a, b } = c {
                    snaps.push(SnapPoint {
                        p: Point::new((a.x + b.x) / 2.0, (a.y + b.y) / 2.0),
                        kind: "mid".into(),
                    });
                }
            }
        }
        if let Some(inner) = &result.star_inner {
            snaps.extend(inner.iter().map(|p| SnapPoint {
                p: *p,
                kind: "intersection".into(),
            }));
        }
        result.snaps = snaps;
    }
    if !result.extent.is_finite()
        || !result.size.is_finite()
        || result.radius.is_some_and(|r| !r.is_finite())
        || result.center.is_some_and(|p| !finite(p))
        || result.curves.iter().any(|c| match c {
            Curve::Segment { a, b } => !finite(*a) || !finite(*b),
            Curve::Circle { c, r } => !finite(*c) || !r.is_finite(),
            Curve::Ray { o, d } => !finite(*o) || !finite(*d),
        })
    {
        return Err(format!("numeric overflow in primitive {}", shape.prim));
    }
    Ok(result)
}

fn finite(p: Point) -> bool {
    p.x.is_finite() && p.y.is_finite()
}

/// Re-evaluate bound shapes in authored order, matching resolveDoc in the web core.
/// Missing sources and retired constructs retain their last parameters and lose
/// their binding in this returned copy. The input document remains intact.
pub fn resolve_document(doc: &SigilDoc, cancel: &AtomicBool) -> Result<SigilDoc, String> {
    cancelled(cancel)?;
    doc.validate()?;
    let mut result = SigilDoc {
        next_seq: doc.next_seq,
        extra: doc.extra.clone(),
        shapes: Vec::with_capacity(doc.shapes.len()),
    };
    let mut by_id: BTreeMap<String, usize> = BTreeMap::new();
    for s in &doc.shapes {
        cancelled(cancel)?;
        let mut next = s.clone();
        if let Some(bind) = &s.bind {
            if let Some(index) = by_id.get(&bind.source) {
                match derive(&result.shapes[*index], bind, &s.prim)? {
                    Some((prim, mut p)) => {
                        normalize_derived(&prim, &mut p);
                        next.prim = prim;
                        next.p = p;
                    }
                    None => next.bind = None,
                }
            } else {
                next.bind = None;
            }
        }
        by_id.insert(next.id.clone(), result.shapes.len());
        result.shapes.push(next);
    }
    result.validate()?;
    Ok(result)
}

// resolveDoc normalizes each newly-derived result using the target primitive.
// Authored source parameters remain untouched, as in the browser implementation.
fn normalize_derived(prim: &str, p: &mut Params) {
    match prim {
        "itri" => {
            for key in ["h", "w"] {
                if let Some(value) = p.get_mut(key) {
                    *value = value.max(0.01);
                }
            }
        }
        "star" => {
            let pairs = [(5.0, 2.0), (7.0, 2.0), (7.0, 3.0), (8.0, 3.0)];
            let n = crate::math::js_round(p.get("n").copied().unwrap_or(f64::NAN));
            let k = crate::math::js_round(p.get("k").copied().unwrap_or(f64::NAN));
            let (n, k) = if pairs.contains(&(n, k)) {
                (n, k)
            } else {
                pairs
                    .iter()
                    .find(|(a, _)| *a == n)
                    .copied()
                    .unwrap_or((5.0, 2.0))
            };
            p.insert("n".into(), n);
            p.insert("k".into(), k);
        }
        "rose" | "cycloid" => {
            let n = crate::math::js_round(p.get("n").copied().unwrap_or(f64::NAN));
            let n = if [3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 12.0].contains(&n) {
                n
            } else if prim == "rose" {
                6.0
            } else {
                3.0
            };
            p.insert("n".into(), n);
        }
        "spiral" => {
            if let Some(q) = p.get_mut("q") {
                *q = crate::math::js_round(*q).clamp(2.0, 12.0);
            }
            p.insert(
                "w".into(),
                if p.get("w") == Some(&-1.0) { -1.0 } else { 1.0 },
            );
        }
        _ => {}
    }
}

fn params(items: &[(&str, f64)]) -> Params {
    items.iter().map(|(k, v)| (k.to_string(), *v)).collect()
}
fn triangle_circle(p: &Params, inner: bool) -> Result<Params, String> {
    let h = positive(p, "h")?;
    let w = positive(p, "w")?;
    let r = if inner {
        h * w / (w + crate::math::hypot2(h, w))
    } else {
        (h * h + w * w) / (2.0 * h)
    };
    let offset = if inner { h - r } else { r };
    Ok(params(&[
        (
            "cx",
            param(p, "ax")? + crate::math::cos(param(p, "rot")?) * offset,
        ),
        (
            "cy",
            param(p, "ay")? + crate::math::sin(param(p, "rot")?) * offset,
        ),
        ("r", r),
    ]))
}
fn derive(
    src: &ShapeDef,
    bind: &Binding,
    target: &str,
) -> Result<Option<(String, Params)>, String> {
    let p = &src.p;
    let a = &bind.args;
    let mut prim = "circle".to_owned();
    let out = match bind.construct.as_str() {
        "circumcircle" | "incircle" if src.prim == "itri" => {
            triangle_circle(p, bind.construct == "incircle")?
        }
        "circumcircle" | "incircle" => {
            let factor = if bind.construct == "circumcircle" {
                1.0
            } else if src.prim == "star" {
                crate::math::cos(PI * param(p, "k")? / param(p, "n")?)
            } else {
                crate::math::cos(
                    PI / match src.prim.as_str() {
                        "tri" => 3.0,
                        "square" => 4.0,
                        _ => 6.0,
                    },
                )
            };
            params(&[
                ("cx", param(p, "cx")?),
                ("cy", param(p, "cy")?),
                ("r", param(p, "R")? * factor),
            ])
        }
        "ring" => params(&[
            ("cx", param(p, "cx")?),
            ("cy", param(p, "cy")?),
            (
                "r",
                param(p, if src.prim == "circle" { "r" } else { "R" })? * param(a, "f")?,
            ),
        ]),
        "inscribe" => {
            prim = target.into();
            params(&[
                ("cx", param(p, "cx")?),
                ("cy", param(p, "cy")?),
                ("R", param(p, "r")?),
                ("rot", param(a, "rot")?),
            ])
        }
        "orbit" => {
            let c = center(p)?.add(polar(
                param(p, "r")?,
                param(a, "phase")? + TAU * param(a, "i")? / positive(a, "n")?,
            ));
            params(&[("cx", c.x), ("cy", c.y), ("r", param(p, "r")?)])
        }
        "rotate" | "mirror" => {
            prim = src.prim.clone();
            transform_params(src, bind)?
        }
        _ => return Ok(None),
    };
    Ok(Some((prim, out)))
}

fn transform_params(src: &ShapeDef, bind: &Binding) -> Result<Params, String> {
    let reflected = bind.construct == "mirror";
    let angle = param(&bind.args, if reflected { "axis" } else { "angle" })?;
    let pivot = Point::new(
        bind.args.get("px").copied().unwrap_or(0.0),
        bind.args.get("py").copied().unwrap_or(0.0),
    );
    let map = |v: Point| {
        if reflected {
            Point::new(
                v.x * crate::math::cos(2.0 * angle) + v.y * crate::math::sin(2.0 * angle),
                v.x * crate::math::sin(2.0 * angle) - v.y * crate::math::cos(2.0 * angle),
            )
        } else {
            let q = v.sub(pivot);
            pivot.add(Point::new(
                q.x * crate::math::cos(angle) - q.y * crate::math::sin(angle),
                q.x * crate::math::sin(angle) + q.y * crate::math::cos(angle),
            ))
        }
    };
    let map_angle = |value: f64| {
        if reflected {
            2.0 * angle - value
        } else {
            value + angle
        }
    };
    let p = &src.p;
    let mut out = p.clone();
    match src.prim.as_str() {
        "segment" | "arc" => {
            let a = map(Point::new(param(p, "x1")?, param(p, "y1")?));
            let b = map(Point::new(param(p, "x2")?, param(p, "y2")?));
            out = params(&[("x1", a.x), ("y1", a.y), ("x2", b.x), ("y2", b.y)]);
            if src.prim == "arc" {
                out.insert(
                    "h".into(),
                    param(p, "h")? * if reflected { -1.0 } else { 1.0 },
                );
            }
        }
        "ray" => {
            let o = map(Point::new(param(p, "x")?, param(p, "y")?));
            out = params(&[("x", o.x), ("y", o.y), ("a", map_angle(param(p, "a")?))]);
        }
        "itri" => {
            let a = map(Point::new(param(p, "ax")?, param(p, "ay")?));
            out.insert("ax".into(), a.x);
            out.insert("ay".into(), a.y);
            // TS uses transformed apex-to-base direction, preserving atan2 wrapping.
            let mid = Point::new(param(p, "ax")?, param(p, "ay")?)
                .add(polar(param(p, "h")?, param(p, "rot")?));
            let delta = map(mid).sub(a);
            out.insert("rot".into(), crate::math::atan2(delta.y, delta.x));
        }
        "circle" | "sub" | "tri" | "square" | "hex" | "pent" | "star" | "rose" | "cycloid"
        | "spiral" => {
            let c = map(center(p)?);
            out.insert("cx".into(), c.x);
            out.insert("cy".into(), c.y);
            if src.prim != "circle" {
                out.insert("rot".into(), map_angle(param(p, "rot")?));
            }
            if src.prim == "sub" {
                let winding = if p.get("w") == Some(&-1.0) { -1.0 } else { 1.0 }
                    * if reflected { -1.0 } else { 1.0 };
                if winding == -1.0 {
                    out.insert("w".into(), -1.0);
                } else {
                    out.remove("w");
                }
            }
            if src.prim == "spiral" {
                let winding = p.get("w").copied().unwrap_or(1.0);
                let next = winding * if reflected { -1.0 } else { 1.0 };
                let theta = param(p, "q")? * PI / 2.0;
                out.insert("w".into(), next);
                out.insert(
                    "rot".into(),
                    map_angle(param(p, "rot")? + winding * theta) - next * theta,
                );
            }
        }
        _ => return Err(format!("unsupported primitive: {}", src.prim)),
    }
    Ok(out)
}

/// Symmetry transform: rotate by angle, or reflect across the angle/2 axis.
pub fn transform_shape_params(src: &ShapeDef, angle: f64, mirror: bool) -> Result<Params, String> {
    let bind = Binding {
        construct: if mirror {
            "mirror".into()
        } else {
            "rotate".into()
        },
        source: src.id.clone(),
        args: if mirror {
            params(&[("axis", angle / 2.0)])
        } else {
            params(&[("angle", angle), ("px", 0.0), ("py", 0.0)])
        },
        extra: BTreeMap::new(),
    };
    transform_params(src, &bind)
}

/// Escape a document id into the first segment of a display path.
pub fn shape_path_root(id: &str) -> String {
    id.replace('~', "~0").replace('/', "~1")
}

/// Recover the document shape selected by a path, including nested contents.
pub fn root_shape_id(path: &str) -> String {
    path.split('/')
        .next()
        .unwrap_or("")
        .replace("~1", "/")
        .replace("~0", "~")
}

struct SceneBuilder<'a> {
    library: &'a BTreeMap<String, SigilDoc>,
    cancel: &'a AtomicBool,
    max_depth: u8,
    shapes: usize,
    points: usize,
    scene: Vec<Polyline>,
}

impl SceneBuilder<'_> {
    fn push(
        &mut self,
        points: Vec<Point>,
        closed: bool,
        id: &str,
        depth: u8,
        xf: Transform,
    ) -> Result<(), String> {
        cancelled(self.cancel)?;
        self.points += points.len();
        if self.points > MAX_SCENE_POINTS {
            return Err("scene point budget exceeded".into());
        }
        let points: Vec<_> = points.into_iter().map(|p| xf.point(p)).collect();
        if points.iter().any(|p| !finite(*p)) {
            return Err("numeric overflow in nested transform".into());
        }
        self.scene.push(Polyline {
            points,
            closed,
            shape_id: id.into(),
            depth,
        });
        Ok(())
    }
    fn draw(&mut self, g: ShapeGeometry, id: &str, depth: u8, xf: Transform) -> Result<(), String> {
        let mut path: Vec<Point> = Vec::new();
        let flush = |this: &mut Self, path: &mut Vec<Point>| {
            if path.is_empty() {
                return Ok(());
            }
            let closed = path.len() > 2 && path[0] == *path.last().unwrap();
            if closed {
                path.pop();
            }
            this.push(std::mem::take(path), closed, id, depth, xf)
        };
        for curve in g.curves {
            cancelled(self.cancel)?;
            match curve {
                Curve::Segment { a, b } => {
                    if path.last().is_some_and(|last| {
                        (last.x - a.x).abs() < 1e-9 && (last.y - a.y).abs() < 1e-9
                    }) {
                        path.push(b);
                    } else {
                        flush(self, &mut path)?;
                        path.extend([a, b]);
                    }
                }
                Curve::Circle { c, r } => {
                    flush(self, &mut path)?;
                    self.push(
                        regular_vertices(c, r, 0.0, CIRCLE_SEGMENTS),
                        true,
                        id,
                        depth,
                        xf,
                    )?;
                }
                Curve::Ray { o, d } => {
                    flush(self, &mut path)?;
                    self.push(
                        vec![o, o.add(d.scale(RAY_DRAW_LENGTH))],
                        false,
                        id,
                        depth,
                        xf,
                    )?;
                }
            }
        }
        flush(self, &mut path)
    }
    fn visit(
        &mut self,
        doc: &SigilDoc,
        prefix: &str,
        depth: u8,
        xf: Transform,
        ancestors: &mut Vec<String>,
    ) -> Result<(), String> {
        let doc = resolve_document(doc, self.cancel)?;
        for shape in &doc.shapes {
            cancelled(self.cancel)?;
            if depth > 0 && shape.guide {
                continue;
            }
            self.shapes += 1;
            if self.shapes > MAX_SCENE_SHAPES {
                return Err("scene shape budget exceeded".into());
            }
            let id = if prefix.is_empty() {
                shape_path_root(&shape.id)
            } else {
                format!("{prefix}/{}", shape_path_root(&shape.id))
            };
            self.draw(
                shape_geometry(shape).map_err(|e| format!("shape {}: {e}", shape.id))?,
                &id,
                depth,
                xf,
            )?;
        }
        // The web drawing paints every local outline before its referenced
        // bodies. Keeping that order matters for alpha and selection overlays.
        for shape in &doc.shapes {
            cancelled(self.cancel)?;
            if shape.prim != "sub" || shape.guide || depth >= self.max_depth {
                continue;
            }
            let id = if prefix.is_empty() {
                shape_path_root(&shape.id)
            } else {
                format!("{prefix}/{}", shape_path_root(&shape.id))
            };
            let did = param(&shape.p, "did")?;
            if did < 0.0 || did.fract() != 0.0 || did > 9_007_199_254_740_991.0 {
                return Err("invalid sub-sigil design id".into());
            }
            let key = format!("d{did:.0}");
            // Match the web drawing cutoff: a body is drawn once per ancestry.
            // Its reference ring remains visible when its body is unresolved.
            if ancestors.contains(&key) {
                continue;
            }
            if let Some(child) = self.library.get(&key) {
                ancestors.push(key);
                self.visit(
                    child,
                    &id,
                    depth + 1,
                    xf.then(Transform::nested(&shape.p)?),
                    ancestors,
                )?;
                ancestors.pop();
            }
        }
        Ok(())
    }
}

/// Build display paths with at most `depth` reference edges (0 draws the root).
/// Cancellation and work-limit errors return no partial scene. The source
/// document and referenced library remain unchanged on every outcome.
pub fn build_scene(
    doc: &SigilDoc,
    library: &BTreeMap<String, SigilDoc>,
    depth: u8,
    cancel: &AtomicBool,
) -> Result<Vec<Polyline>, String> {
    if depth > MAX_DEPTH {
        return Err(format!("drawing depth exceeds {MAX_DEPTH}"));
    }
    let mut builder = SceneBuilder {
        library,
        cancel,
        max_depth: depth,
        shapes: 0,
        points: 0,
        scene: Vec::new(),
    };
    builder.visit(doc, "", 0, Transform::IDENTITY, &mut Vec::new())?;
    Ok(builder.scene)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn shape(prim: &str, p: &[(&str, f64)]) -> ShapeDef {
        ShapeDef::new(1, prim, params(p))
    }
    fn doc(s: ShapeDef) -> SigilDoc {
        SigilDoc {
            shapes: vec![s],
            next_seq: 2,
            ..Default::default()
        }
    }
    #[test]
    fn shallow_arcs_preserve_chord_and_sagitta() {
        for h in [1e-10, -1e-10, 0.5, -0.5, 1e8] {
            let (path, _, _, _) = arc_path(&params(&[
                ("x1", -0.5),
                ("y1", 0.0),
                ("x2", 0.5),
                ("y2", 0.0),
                ("h", h),
            ]))
            .unwrap();
            assert_eq!(path[0], Point::new(-0.5, 0.0));
            assert_eq!(*path.last().unwrap(), Point::new(0.5, 0.0));
            let midpoint = path[path.len() / 2];
            assert!((midpoint.y - h).abs() < 1e-7 * h.abs().max(1.0));
        }
    }
    #[test]
    fn every_current_primitive_is_finite_and_unknown_is_explicit() {
        for prim in [
            "circle", "sub", "tri", "square", "pent", "hex", "star", "rose", "cycloid", "spiral",
            "itri", "segment", "ray", "arc",
        ] {
            let mut p = params(&[
                ("cx", 0.1),
                ("cy", -0.1),
                ("r", 0.4),
                ("R", 0.5),
                ("rot", 0.3),
                ("n", 5.0),
                ("k", 2.0),
                ("q", 6.0),
                ("ax", 0.0),
                ("ay", 0.0),
                ("h", 0.4),
                ("w", 0.2),
                ("x1", -0.2),
                ("y1", 0.0),
                ("x2", 0.2),
                ("y2", 0.1),
                ("x", 0.0),
                ("y", 0.0),
                ("a", 0.2),
                ("did", 4.0),
            ]);
            if prim == "spiral" {
                p.insert("w".into(), 1.0);
            }
            let s = ShapeDef::new(1, prim, p);
            assert!(shape_geometry(&s).is_ok(), "{prim}");
        }
        assert!(
            shape_geometry(&shape("missing", &[]))
                .unwrap_err()
                .contains("unsupported")
        );
    }
    #[test]
    fn nested_reflection_cycle_and_depth_are_bounded() {
        let sub = shape(
            "sub",
            &[
                ("cx", 0.1),
                ("cy", 0.2),
                ("r", 0.5),
                ("rot", PI / 2.0),
                ("w", -1.0),
                ("did", 1.0),
            ],
        );
        let mut child = doc(shape(
            "segment",
            &[("x1", 0.0), ("y1", 0.0), ("x2", 0.2), ("y2", 0.4)],
        ));
        let mut cycle = sub.clone();
        cycle.id = "s2".into();
        cycle.seq = 2;
        child.shapes.push(cycle);
        child.next_seq = 3;
        let library = BTreeMap::from([("d1".into(), child)]);
        let root = doc(sub);
        let cancel = AtomicBool::new(false);
        assert_eq!(build_scene(&root, &library, 0, &cancel).unwrap().len(), 1);
        let scene = build_scene(&root, &library, 10, &cancel).unwrap();
        assert_eq!(scene.len(), 3);
        let end = scene[1].points[1];
        assert!((end.x - 0.3).abs() < 1e-12 && (end.y - 0.3).abs() < 1e-12);
        assert_eq!(scene[1].shape_id, "s1/s1");
        cancel.store(true, Ordering::Relaxed);
        assert_eq!(
            build_scene(&root, &library, 10, &cancel).unwrap_err(),
            "cancelled"
        );
    }
    #[test]
    fn missing_ref_keeps_ring_and_invalid_parameters_do_not_partially_render() {
        let root = doc(shape(
            "sub",
            &[
                ("cx", 0.0),
                ("cy", 0.0),
                ("r", 0.4),
                ("rot", 0.0),
                ("did", 9.0),
            ],
        ));
        let cancel = AtomicBool::new(false);
        assert_eq!(
            build_scene(&root, &BTreeMap::new(), 4, &cancel)
                .unwrap()
                .len(),
            1
        );
        assert!(
            shape_geometry(&shape(
                "rose",
                &[
                    ("cx", 0.0),
                    ("cy", 0.0),
                    ("R", 1.0),
                    ("rot", 0.0),
                    ("n", 1e100)
                ]
            ))
            .is_err()
        );
    }
    #[test]
    fn binding_resolves_from_current_source_and_preserves_metadata() {
        let source = shape("tri", &[("cx", 0.2), ("cy", 0.3), ("R", 0.6), ("rot", 0.0)]);
        let mut bound = ShapeDef::new(2, "circle", Params::new());
        bound.bind = Some(Binding {
            construct: "incircle".into(),
            source: "s1".into(),
            args: Params::new(),
            extra: BTreeMap::new(),
        });
        bound
            .extra
            .insert("future".into(), serde_json::json!({"value":3}));
        let input = SigilDoc {
            shapes: vec![source, bound],
            next_seq: 3,
            ..Default::default()
        };
        let output = resolve_document(&input, &AtomicBool::new(false)).unwrap();
        assert!((output.shapes[1].p["r"] - 0.3).abs() < 1e-12);
        assert_eq!(input.shapes[1].p.len(), 0);
        assert_eq!(
            output.shapes[1].extra["future"],
            input.shapes[1].extra["future"]
        );
    }
    #[test]
    fn guide_in_reference_is_filtered_but_root_guide_is_drawn() {
        let mut guide = shape("circle", &[("cx", 0.0), ("cy", 0.0), ("r", 0.5)]);
        guide.guide = true;
        let cancel = AtomicBool::new(false);
        assert_eq!(
            build_scene(&doc(guide.clone()), &BTreeMap::new(), 4, &cancel)
                .unwrap()
                .len(),
            1
        );
        let root = doc(shape(
            "sub",
            &[
                ("cx", 0.0),
                ("cy", 0.0),
                ("r", 0.4),
                ("rot", 0.0),
                ("did", 1.0),
            ],
        ));
        assert_eq!(
            build_scene(
                &root,
                &BTreeMap::from([("d1".into(), doc(guide))]),
                4,
                &cancel
            )
            .unwrap()
            .len(),
            1
        );
    }

    #[test]
    fn local_paths_precede_nested_paths_in_authored_order() {
        let mut root = doc(shape(
            "sub",
            &[
                ("cx", 0.0),
                ("cy", 0.0),
                ("r", 0.4),
                ("rot", 0.0),
                ("did", 1.0),
            ],
        ));
        root.shapes[0].id = "host/~1".into();
        let mut sibling = shape("circle", &[("cx", 0.0), ("cy", 0.0), ("r", 0.6)]);
        sibling.id = "s2".into();
        sibling.seq = 2;
        root.shapes.push(sibling);
        root.next_seq = 3;
        let child = doc(shape(
            "segment",
            &[("x1", -0.2), ("y1", 0.0), ("x2", 0.2), ("y2", 0.0)],
        ));
        let library = BTreeMap::from([("d1".into(), child)]);
        let scene = build_scene(&root, &library, 4, &AtomicBool::new(false)).unwrap();
        assert_eq!(
            scene
                .iter()
                .map(|s| s.shape_id.as_str())
                .collect::<Vec<_>>(),
            ["host~1~01", "s2", "host~1~01/s1"]
        );
        assert_eq!(root_shape_id(&scene[2].shape_id), "host/~1");
        assert_eq!(shape_path_root("host/~1"), "host~1~01");
    }

    #[test]
    fn repeated_references_keep_separate_instances_and_requested_depth() {
        let sub = |seq, did| {
            ShapeDef::new(
                seq,
                "sub",
                params(&[
                    ("cx", 0.0),
                    ("cy", 0.0),
                    ("r", 0.5),
                    ("rot", 0.0),
                    ("did", did),
                ]),
            )
        };
        let root = SigilDoc {
            shapes: vec![sub(1, 1.0), sub(2, 1.0)],
            next_seq: 3,
            ..Default::default()
        };
        let library = BTreeMap::from([
            ("d1".into(), doc(sub(1, 2.0))),
            (
                "d2".into(),
                doc(shape("circle", &[("cx", 0.0), ("cy", 0.0), ("r", 0.3)])),
            ),
        ]);
        let cancel = AtomicBool::new(false);
        let shallow = build_scene(&root, &library, 1, &cancel).unwrap();
        assert_eq!(shallow.len(), 4);
        assert!(shallow.iter().all(|p| p.depth <= 1));
        let deep = build_scene(&root, &library, 2, &cancel).unwrap();
        assert_eq!(deep.len(), 6);
        assert_eq!(deep.iter().filter(|p| p.depth == 2).count(), 2);
        assert_ne!(deep[3].shape_id, deep[5].shape_id);
        let before = root.clone();
        cancel.store(true, Ordering::Relaxed);
        assert!(build_scene(&root, &library, 2, &cancel).is_err());
        assert_eq!(root, before);
    }

    #[test]
    fn hostile_scene_is_rejected_by_point_budget_without_partial_output() {
        let count = MAX_SCENE_POINTS / CIRCLE_SEGMENTS + 1;
        let root = SigilDoc {
            shapes: (1..=count)
                .map(|seq| {
                    ShapeDef::new(
                        seq as u64,
                        "circle",
                        params(&[("cx", 0.0), ("cy", 0.0), ("r", 0.5)]),
                    )
                })
                .collect(),
            next_seq: count as u64 + 1,
            ..Default::default()
        };
        assert_eq!(
            build_scene(&root, &BTreeMap::new(), 0, &AtomicBool::new(false)).unwrap_err(),
            "scene point budget exceeded"
        );
    }

    #[test]
    fn derived_numeric_overflow_is_an_error() {
        let triangle = shape(
            "itri",
            &[
                ("ax", 0.0),
                ("ay", 0.0),
                ("rot", 0.0),
                ("h", 1e308),
                ("w", 1e308),
            ],
        );
        assert!(shape_geometry(&triangle).unwrap_err().contains("overflow"));
        let root = doc(shape("circle", &[("cx", 0.0), ("cy", 0.0), ("r", 0.4)]));
        assert!(
            build_scene(
                &root,
                &BTreeMap::new(),
                MAX_DEPTH + 1,
                &AtomicBool::new(false)
            )
            .is_err()
        );
    }
}
