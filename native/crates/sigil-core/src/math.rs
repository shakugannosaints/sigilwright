//! Ward-space vector math. Operations and degeneracy cutoffs follow vec.ts.
use crate::geometry::Point;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;
pub use std::f64::consts::TAU;
#[path = "v8_trig.rs"]
mod v8_trig;
pub use v8_trig::{atan, atan2, cos, sin};
#[path = "v8_elementary.rs"]
mod v8_elementary;
pub use v8_elementary::{exp, log1p};
pub fn acos(x: f64) -> f64 {
    libm::acos(x)
}
pub fn asin(x: f64) -> f64 {
    libm::asin(x)
}
pub fn expm1(x: f64) -> f64 {
    libm::expm1(x)
}
pub fn sqrt(x: f64) -> f64 {
    x.sqrt()
}

/// V8 logarithm shared with the layered-number implementation.
pub fn ln(x: f64) -> f64 {
    crate::number::js_ln(x)
}

pub const EPS: f64 = 1e-3;
pub fn v(x: f64, y: f64) -> Point {
    Point { x, y }
}
pub fn add(a: Point, b: Point) -> Point {
    v(a.x + b.x, a.y + b.y)
}
pub fn sub(a: Point, b: Point) -> Point {
    v(a.x - b.x, a.y - b.y)
}
pub fn scale(a: Point, s: f64) -> Point {
    v(a.x * s, a.y * s)
}
pub fn dot(a: Point, b: Point) -> f64 {
    a.x * b.x + a.y * b.y
}
pub fn cross(a: Point, b: Point) -> f64 {
    a.x * b.y - a.y * b.x
}
pub fn len(a: Point) -> f64 {
    hypot2(a.x, a.y)
}
pub fn dist(a: Point, b: Point) -> f64 {
    hypot2(a.x - b.x, a.y - b.y)
}
/// The baseline V8 Math.hypot(x,y) fast path uses scaled sqrt arithmetic.
/// Matching its operation order preserves equality decisions at zero tolerance.
/// Source: https://chromium.googlesource.com/v8/v8/+/refs/heads/main/src/builtins/math.tq
pub fn hypot2(x: f64, y: f64) -> f64 {
    let (a, b) = (x.abs(), y.abs());
    if a == f64::INFINITY || b == f64::INFINITY {
        return f64::INFINITY;
    }
    let max = js_max(a, b);
    if max.is_nan() {
        return f64::NAN;
    }
    if max == 0.0 {
        return 0.0;
    }
    sqrt((a / max) * (a / max) + (b / max) * (b / max)) * max
}
pub fn lerp(a: Point, b: Point, t: f64) -> Point {
    v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
}
pub fn polar(r: f64, angle: f64) -> Point {
    v(r * crate::math::cos(angle), r * crate::math::sin(angle))
}
pub fn angle_of(a: Point) -> f64 {
    crate::math::atan2(a.y, a.x)
}
pub fn norm(a: Point) -> Point {
    let length = len(a);
    if length < 1e-12 {
        v(0.0, 0.0)
    } else {
        v(a.x / length, a.y / length)
    }
}
pub fn rotate(p: Point, angle: f64, about: Point) -> Point {
    let (c, s) = (crate::math::cos(angle), crate::math::sin(angle));
    let (dx, dy) = (p.x - about.x, p.y - about.y);
    v(about.x + dx * c - dy * s, about.y + dx * s + dy * c)
}
pub fn reflect(p: Point, axis: f64) -> Point {
    let (c, s) = (crate::math::cos(2.0 * axis), crate::math::sin(2.0 * axis));
    v(p.x * c + p.y * s, p.x * s - p.y * c)
}
pub fn near(a: f64, b: f64, tol: f64) -> bool {
    (a - b).abs() <= tol
}
pub fn near_v(a: Point, b: Point, tol: f64) -> bool {
    dist(a, b) <= tol
}
pub fn mod_angle(a: f64, period: f64) -> f64 {
    let m = a % period;
    if m < 0.0 { m + period } else { m }
}
pub fn angle_near(a: f64, b: f64, period: f64, tol: f64) -> bool {
    let d = mod_angle(a - b, period);
    d <= tol || period - d <= tol
}
/// Math.min/max propagate NaN and preserve JS signed-zero ordering.
pub fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a == 0.0 && b == 0.0 {
        if a.is_sign_negative() || b.is_sign_negative() {
            -0.0
        } else {
            0.0
        }
    } else if a < b {
        a
    } else {
        b
    }
}
pub fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a == 0.0 && b == 0.0 {
        if a.is_sign_negative() && b.is_sign_negative() {
            -0.0
        } else {
            0.0
        }
    } else if a > b {
        a
    } else {
        b
    }
}
pub fn clamp(x: f64, lo: f64, hi: f64) -> f64 {
    js_min(hi, js_max(lo, x))
}
pub fn js_round(value: f64) -> f64 {
    if !value.is_finite() || value == 0.0 {
        return value;
    }
    let floor = value.floor();
    let rounded = if value - floor < 0.5 {
        floor
    } else {
        floor + 1.0
    };
    if rounded == 0.0 && value < 0.0 {
        -0.0
    } else {
        rounded
    }
}
pub fn round(x: f64, digits: i32) -> f64 {
    let f = 10.0_f64.powi(digits);
    js_round(x * f) / f
}
pub fn deg(radians: f64) -> f64 {
    radians * 180.0 / PI
}
pub fn rad(degrees: f64) -> f64 {
    degrees * PI / 180.0
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct ClosestPoint {
    pub point: Point,
    pub t: f64,
}
pub fn closest_on_segment(p: Point, a: Point, b: Point) -> ClosestPoint {
    let ab = sub(b, a);
    let l2 = dot(ab, ab);
    if l2 < 1e-14 {
        return ClosestPoint { point: a, t: 0.0 };
    }
    let t = clamp(dot(sub(p, a), ab) / l2, 0.0, 1.0);
    ClosestPoint {
        point: add(a, scale(ab, t)),
        t,
    }
}
pub fn closest_on_ray(p: Point, o: Point, d: Point) -> ClosestPoint {
    let t = js_max(0.0, dot(sub(p, o), d));
    ClosestPoint {
        point: add(o, scale(d, t)),
        t,
    }
}
pub fn closest_on_circle(p: Point, c: Point, r: f64) -> Point {
    let d = sub(p, c);
    let length = len(d);
    if length < 1e-12 {
        v(c.x + r, c.y)
    } else {
        add(c, scale(d, r / length))
    }
}
pub fn in_convex_polygon(p: Point, vertices: &[Point], tol: f64) -> bool {
    let mut sign = 0;
    for i in 0..vertices.len() {
        let (a, b) = (vertices[i], vertices[(i + 1) % vertices.len()]);
        let e = sub(b, a);
        let length = len(e);
        if length < 1e-12 {
            continue;
        }
        let c = cross(e, sub(p, a)) / length;
        if c.abs() <= tol {
            continue;
        }
        let s = if c > 0.0 { 1 } else { -1 };
        if sign == 0 {
            sign = s;
        } else if s != sign {
            return false;
        }
    }
    true
}
/// Even-odd containment from primitives/curves.ts (arbitrary simple polygon).
pub fn in_polygon(p: Point, polygon: &[Point]) -> bool {
    let mut inside = false;
    for i in 0..polygon.len() {
        let (a, b) = (polygon[i], polygon[(i + polygon.len() - 1) % polygon.len()]);
        if (a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x {
            inside = !inside;
        }
    }
    inside
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn js_rounding_and_signed_zero_are_preserved() {
        assert_eq!(js_round(-1.5), -1.0);
        assert_eq!(js_round(1.5), 2.0);
        assert!(js_round(-0.5).is_sign_negative());
        assert!(clamp(f64::NAN, 0.0, 1.0).is_nan());
        assert!(js_min(-0.0, 0.0).is_sign_negative());
        assert!(!js_max(-0.0, 0.0).is_sign_negative());
    }
    #[test]
    fn convex_test_keeps_source_empty_and_collinear_semantics() {
        assert!(in_convex_polygon(v(100.0, 100.0), &[], EPS));
        assert_eq!(
            closest_on_segment(v(1.0, 0.0), v(0.0, 0.0), v(1e-8, 0.0)).t,
            0.0
        );
    }
    #[test]
    fn baseline_hypot_rounding_preserves_exact_axis_decisions() {
        assert_eq!(
            hypot2(1.0500000000000003, 0.6062177826491069),
            1.2124355652982144
        );
        assert_eq!(
            hypot2(1.0499999999999998, -0.6062177826491071),
            1.2124355652982142
        );
        assert_eq!(hypot2(f64::NAN, f64::INFINITY), f64::INFINITY);
        assert!(!hypot2(-0.0, 0.0).is_sign_negative());
    }
}
