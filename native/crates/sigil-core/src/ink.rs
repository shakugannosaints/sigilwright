//! Physical painted paths and the common parameterization used by faces/paint.
use crate::{
    document::ShapeDef,
    geometry::{Curve, Point, ShapeGeometry, shape_geometry},
    math::{dist, dot, sub},
};
use serde::{Deserialize, Serialize};
use std::f64::consts::TAU;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct InkPath {
    pub curve: Curve,
    pub length: f64,
    pub offset: f64,
    pub shape: ShapeDef,
    pub total: f64,
}

pub fn shape_paths(shape: &ShapeDef) -> Result<Vec<InkPath>, String> {
    if shape.guide || shape.prim == "sub" {
        return Ok(Vec::new());
    }
    Ok(paths_for_geometry(shape, &shape_geometry(shape)?, false))
}
pub fn paths_for_geometry(shape: &ShapeDef, geom: &ShapeGeometry, nested: bool) -> Vec<InkPath> {
    if shape.guide || nested || shape.prim == "sub" {
        return Vec::new();
    }
    let mut offset = 0.0;
    let mut paths = Vec::new();
    for source in &geom.curves {
        let mut curve = source.clone();
        if let Curve::Ray { o, d } = curve {
            let aa = dot(d, d);
            let b = dot(o, d);
            let c = dot(o, o) - 1.0;
            let disc = b * b - aa * c;
            if aa.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater) || disc < 0.0 {
                continue;
            }
            let lo = crate::math::js_max(0.0, (-b - crate::math::sqrt(disc)) / aa);
            let hi = (-b + crate::math::sqrt(disc)) / aa;
            if hi.partial_cmp(&lo) != Some(std::cmp::Ordering::Greater) {
                continue;
            }
            curve = Curve::Segment {
                a: Point {
                    x: o.x + d.x * lo,
                    y: o.y + d.y * lo,
                },
                b: Point {
                    x: o.x + d.x * hi,
                    y: o.y + d.y * hi,
                },
            };
        }
        let length = match curve {
            Curve::Circle { r, .. } => TAU * r.abs(),
            Curve::Segment { a, b } => dist(a, b),
            Curve::Ray { .. } => unreachable!(),
        };
        if length.partial_cmp(&1e-10) != Some(std::cmp::Ordering::Greater) {
            continue;
        }
        paths.push(InkPath {
            curve,
            length,
            offset,
            shape: shape.clone(),
            total: 0.0,
        });
        offset += length;
    }
    for p in &mut paths {
        p.total = offset;
    }
    paths
}
pub fn path_point(path: &InkPath, t: f64) -> Point {
    curve_point(&path.curve, t)
}
pub fn curve_point(curve: &Curve, t: f64) -> Point {
    match *curve {
        Curve::Circle { c, r } => Point {
            x: c.x + r * crate::math::cos(t * TAU),
            y: c.y + r * crate::math::sin(t * TAU),
        },
        Curve::Segment { a, b } => Point {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
        },
        Curve::Ray { o, .. } => o,
    }
}
pub fn path_parameter(path: &InkPath, p: Point) -> f64 {
    match path.curve {
        Curve::Circle { c, .. } => {
            ((crate::math::atan2(p.y - c.y, p.x - c.x) / TAU) % 1.0 + 1.0) % 1.0
        }
        Curve::Segment { a, b } => {
            let d = sub(b, a);
            (dot(sub(p, a), d) / dot(d, d)).clamp(0.0, 1.0)
        }
        Curve::Ray { .. } => 0.0,
    }
}
