//! Physical segments/arcs and canonical merged intervals from ley/geometry.ts.
use super::{LeyLine, StrokeKind, check, distinct};
use crate::geometry::Point;
use serde::{Deserialize, Serialize};
use std::{
    f64::consts::{PI, TAU},
    sync::atomic::AtomicBool,
};
pub const LEY_RADIUS: f64 = 0.052;
pub const LEY_GEOMETRY_TOL: f64 = 0.003;
pub const LEY_ARC_LIMIT: f64 = 160.0 * PI / 180.0;
const EPS: f64 = 1e-8;
pub fn distance(a: Point, b: Point) -> f64 {
    (a.x - b.x).hypot(a.y - b.y)
}
pub fn polar(c: Point, r: f64, a: f64) -> Point {
    Point::new(c.x + r * crate::math::cos(a), c.y + r * crate::math::sin(a))
}
pub fn turn(a: f64) -> f64 {
    (a % TAU + TAU) % TAU
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct ArcGeometry {
    pub center: Point,
    pub radius: f64,
    pub start: f64,
    pub sweep: f64,
}
pub fn arc_geometry(line: &LeyLine) -> Option<ArcGeometry> {
    if line.kind != Some(StrokeKind::Arc) {
        return None;
    }
    let b = line.bulge.unwrap_or(0.0);
    let length = distance(line.a, line.b);
    if !b.is_finite()
        || b.abs() < EPS
        || b.abs() > (LEY_ARC_LIMIT / 4.0).tan() + EPS
        || length < EPS
    {
        return None;
    }
    let offset = length * (1.0 - b * b) / (4.0 * b);
    let center = Point::new(
        (line.a.x + line.b.x) / 2.0 - (line.b.y - line.a.y) / length * offset,
        (line.a.y + line.b.y) / 2.0 + (line.b.x - line.a.x) / length * offset,
    );
    Some(ArcGeometry {
        center,
        radius: length * (1.0 + b * b) / (4.0 * b.abs()),
        start: crate::math::atan2(line.a.y - center.y, line.a.x - center.x),
        sweep: 4.0 * crate::math::atan(b),
    })
}
pub fn make_arc(
    id: impl Into<String>,
    center: Point,
    radius: f64,
    start: f64,
    sweep: f64,
) -> LeyLine {
    LeyLine {
        id: id.into(),
        kind: Some(StrokeKind::Arc),
        a: polar(center, radius, start),
        b: polar(center, radius, start + sweep),
        bulge: Some((sweep / 4.0).tan()),
    }
}
pub fn line_cross(a: &LeyLine, b: &LeyLine) -> Option<Point> {
    let d1x = a.b.x - a.a.x;
    let d1y = a.b.y - a.a.y;
    let d2x = b.b.x - b.a.x;
    let d2y = b.b.y - b.a.y;
    let den = d1x * d2y - d1y * d2x;
    if den.abs() < 1e-12 {
        return None;
    }
    let s = ((b.a.x - a.a.x) * d2y - (b.a.y - a.a.y) * d2x) / den;
    Some(Point::new(a.a.x + s * d1x, a.a.y + s * d1y))
}
pub fn chord(line: &LeyLine) -> Option<[Point; 2]> {
    let dx = line.b.x - line.a.x;
    let dy = line.b.y - line.a.y;
    let a = dx * dx + dy * dy;
    if a < 1e-12 {
        return None;
    }
    let b = 2.0 * (line.a.x * dx + line.a.y * dy);
    let c = line.a.x * line.a.x + line.a.y * line.a.y - 1.0;
    let d = b * b - 4.0 * a * c;
    if d <= 0.0 {
        return None;
    }
    let s = crate::math::sqrt(d);
    let t1 = (-b - s) / (2.0 * a);
    let t2 = (-b + s) / (2.0 * a);
    Some([
        Point::new(line.a.x + t1 * dx, line.a.y + t1 * dy),
        Point::new(line.a.x + t2 * dx, line.a.y + t2 * dy),
    ])
}
pub fn stroke_points(line: &LeyLine, steps: usize) -> Vec<Point> {
    match line.kind {
        None => chord(line).map(Vec::from).unwrap_or_default(),
        Some(StrokeKind::Segment) => vec![line.a, line.b],
        Some(StrokeKind::Arc) => arc_geometry(line)
            .map(|a| {
                (0..=steps)
                    .map(|i| {
                        polar(
                            a.center,
                            a.radius,
                            a.start + a.sweep * i as f64 / steps as f64,
                        )
                    })
                    .collect()
            })
            .unwrap_or_default(),
    }
}
pub fn on_arc(arc: ArcGeometry, p: Point, tol: f64, margin: f64) -> bool {
    if (distance(p, arc.center) - arc.radius).abs() > tol {
        return false;
    }
    let d = turn(
        arc.sweep.signum()
            * (crate::math::atan2(p.y - arc.center.y, p.x - arc.center.x) - arc.start),
    );
    let near_start = if d > TAU - tol / arc.radius { 0.0 } else { d };
    near_start * arc.radius >= margin - tol
        && (arc.sweep.abs() - near_start) * arc.radius >= margin - tol
}
pub fn valid_stroke(line: &LeyLine, limit: f64) -> bool {
    if !line.a.x.is_finite()
        || !line.a.y.is_finite()
        || !line.b.x.is_finite()
        || !line.b.y.is_finite()
        || distance(line.a, line.b) < EPS
    {
        return false;
    }
    let arc = arc_geometry(line);
    if line.kind == Some(StrokeKind::Arc) && arc.is_none() {
        return false;
    }
    if line.kind.is_none() {
        return chord(line).is_some();
    }
    let mut candidates = vec![line.a, line.b];
    if let Some(arc) = arc {
        for i in 0..4 {
            let p = polar(arc.center, arc.radius, i as f64 * PI / 2.0);
            if on_arc(arc, p, EPS, 0.0) {
                candidates.push(p);
            }
        }
        if distance(arc.center, Point::default()) > EPS {
            let p = polar(
                arc.center,
                arc.radius,
                crate::math::atan2(arc.center.y, arc.center.x),
            );
            if on_arc(arc, p, EPS, 0.0) {
                candidates.push(p);
            }
        }
    }
    candidates.iter().all(|p| p.x.hypot(p.y) <= limit)
}
pub fn on_stroke(line: &LeyLine, p: Point, tol: f64, margin: f64) -> bool {
    if line.kind == Some(StrokeKind::Arc) {
        return arc_geometry(line).is_some_and(|arc| on_arc(arc, p, tol, margin));
    }
    let dx = line.b.x - line.a.x;
    let dy = line.b.y - line.a.y;
    let length = dx.hypot(dy);
    if length < EPS {
        return false;
    }
    let t = ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / length;
    ((p.x - line.a.x) * dy - (p.y - line.a.y) * dx).abs() / length <= tol
        && (line.kind.is_none() || (t >= margin - tol && t <= length - margin + tol))
}
pub fn project_stroke(line: &LeyLine, p: Point) -> Option<Point> {
    if let Some(arc) = arc_geometry(line) {
        let q = polar(
            arc.center,
            arc.radius,
            crate::math::atan2(p.y - arc.center.y, p.x - arc.center.x),
        );
        return Some(if on_arc(arc, q, EPS, 0.0) {
            q
        } else if distance(p, line.a) < distance(p, line.b) {
            line.a
        } else {
            line.b
        });
    }
    if line.kind == Some(StrokeKind::Arc) {
        return None;
    }
    let dx = line.b.x - line.a.x;
    let dy = line.b.y - line.a.y;
    let l2 = dx * dx + dy * dy;
    if l2 < EPS * EPS {
        return None;
    }
    let mut t = ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / l2;
    if line.kind.is_some() {
        t = t.clamp(0.0, 1.0);
    }
    Some(Point::new(line.a.x + t * dx, line.a.y + t * dy))
}
pub fn stroke_intersections(a: &LeyLine, b: &LeyLine) -> Vec<Point> {
    let ca = arc_geometry(a);
    let cb = arc_geometry(b);
    let mut result = Vec::new();
    match (ca, cb) {
        (None, None) => {
            if let Some(p) = line_cross(a, b) {
                result.push(p);
            }
        }
        (Some(ca), Some(cb)) => {
            let d = distance(ca.center, cb.center);
            if d < EPS || d > ca.radius + cb.radius + EPS || d < (ca.radius - cb.radius).abs() - EPS
            {
                return result;
            }
            let x = (ca.radius * ca.radius - cb.radius * cb.radius + d * d) / (2.0 * d);
            let h = crate::math::sqrt((ca.radius * ca.radius - x * x).max(0.0));
            let u = Point::new(
                (cb.center.x - ca.center.x) / d,
                (cb.center.y - ca.center.y) / d,
            );
            let p = Point::new(ca.center.x + x * u.x, ca.center.y + x * u.y);
            result.push(Point::new(p.x - h * u.y, p.y + h * u.x));
            if h > EPS {
                result.push(Point::new(p.x + h * u.y, p.y - h * u.x));
            }
        }
        (ca, cb) => {
            let c = ca.or(cb).unwrap();
            let line = if ca.is_some() { b } else { a };
            let dx = line.b.x - line.a.x;
            let dy = line.b.y - line.a.y;
            let length = dx.hypot(dy);
            if length < EPS {
                return result;
            }
            let u = Point::new(dx / length, dy / length);
            let t = (c.center.x - line.a.x) * u.x + (c.center.y - line.a.y) * u.y;
            let q = Point::new(line.a.x + t * u.x, line.a.y + t * u.y);
            let dist = distance(c.center, q);
            let h2 = c.radius * c.radius - dist * dist;
            if h2 < -EPS {
                return result;
            }
            let h = crate::math::sqrt(h2.max(0.0));
            result.push(Point::new(q.x + h * u.x, q.y + h * u.y));
            if h > EPS {
                result.push(Point::new(q.x - h * u.x, q.y - h * u.y));
            }
        }
    }
    result.retain(|&p| on_stroke(a, p, EPS, 0.0) && on_stroke(b, p, EPS, 0.0));
    result
}
pub fn tangent_stroke(id: impl Into<String>, from: Point, to: Point, side: f64) -> Option<LeyLine> {
    let d = distance(from, to);
    if d <= LEY_RADIUS {
        return None;
    }
    let sign = if side == 0.0 { 1.0 } else { side.signum() };
    let angle =
        crate::math::atan2(to.y - from.y, to.x - from.x) + sign * crate::math::asin(LEY_RADIUS / d);
    let length = crate::math::sqrt(d * d - LEY_RADIUS * LEY_RADIUS);
    let line = LeyLine {
        id: id.into(),
        kind: Some(StrokeKind::Segment),
        a: polar(from, LEY_RADIUS * 1.4, angle + PI),
        b: polar(from, length + LEY_RADIUS, angle),
        bulge: None,
    };
    valid_stroke(&line, 1.001).then_some(line)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LeyTrack {
    pub kind: StrokeKind,
    pub ids: Vec<String>,
    pub origin: Point,
    pub direction: Point,
    pub radius: f64,
    pub lo: f64,
    pub hi: f64,
}
pub fn physical_tracks(lines: &[LeyLine], cancel: &AtomicBool) -> Result<Vec<LeyTrack>, String> {
    let mut groups: Vec<Vec<LeyTrack>> = Vec::new();
    for line in lines {
        check(cancel)?;
        if line.kind.is_none() || !valid_stroke(line, 1.001) {
            continue;
        }
        let track = if let Some(arc) = arc_geometry(line) {
            let lo = turn(if arc.sweep > 0.0 {
                arc.start
            } else {
                arc.start + arc.sweep
            });
            LeyTrack {
                kind: StrokeKind::Arc,
                ids: vec![line.id.clone()],
                origin: arc.center,
                direction: Point::default(),
                radius: arc.radius,
                lo,
                hi: lo + arc.sweep.abs(),
            }
        } else {
            let len = distance(line.a, line.b);
            let sign = if line.b.x > line.a.x
                || ((line.b.x - line.a.x).abs() < EPS && line.b.y > line.a.y)
            {
                1.0
            } else {
                -1.0
            };
            let direction = Point::new(
                sign * (line.b.x - line.a.x) / len,
                sign * (line.b.y - line.a.y) / len,
            );
            let ta = line.a.x * direction.x + line.a.y * direction.y;
            let tb = line.b.x * direction.x + line.b.y * direction.y;
            LeyTrack {
                kind: StrokeKind::Segment,
                ids: vec![line.id.clone()],
                origin: Point::new(line.a.x - ta * direction.x, line.a.y - ta * direction.y),
                direction,
                radius: 0.0,
                lo: ta.min(tb),
                hi: ta.max(tb),
            }
        };
        if let Some(group) = groups.iter_mut().find(|g| {
            g[0].kind == track.kind
                && distance(g[0].origin, track.origin) < 1e-7
                && if track.kind == StrokeKind::Arc {
                    (g[0].radius - track.radius).abs() < 1e-7
                } else {
                    distance(g[0].direction, track.direction) < 1e-7
                }
        }) {
            group.push(track);
        } else {
            groups.push(vec![track]);
        }
    }
    let mut all = Vec::new();
    for group in groups {
        let mut intervals = Vec::new();
        for t in group {
            if t.kind == StrokeKind::Arc && t.hi > TAU {
                intervals.push(LeyTrack {
                    hi: TAU,
                    ..t.clone()
                });
                intervals.push(LeyTrack {
                    lo: 0.0,
                    hi: t.hi - TAU,
                    ..t
                });
            } else {
                intervals.push(t);
            }
        }
        intervals.sort_by(|a, b| a.lo.total_cmp(&b.lo));
        let mut joined: Vec<LeyTrack> = Vec::new();
        for t in intervals {
            if let Some(last) = joined.last_mut().filter(|last| t.lo <= last.hi + 1e-7) {
                last.hi = last.hi.max(t.hi);
                last.ids = distinct(last.ids.iter().chain(&t.ids).cloned());
            } else {
                joined.push(t);
            }
        }
        if joined.len() > 1
            && joined[0].kind == StrokeKind::Arc
            && joined[0].lo < EPS
            && joined.last().unwrap().hi >= TAU - EPS
        {
            let first = joined.remove(0);
            let last = joined.last_mut().unwrap();
            last.hi = TAU + first.hi;
            last.ids = distinct(last.ids.iter().chain(&first.ids).cloned());
        }
        all.extend(joined);
    }
    Ok(all)
}
pub fn on_track(track: &LeyTrack, p: Point, margin: f64) -> bool {
    let tol = LEY_GEOMETRY_TOL;
    if track.kind == StrokeKind::Segment {
        let v = Point::new(p.x - track.origin.x, p.y - track.origin.y);
        let d = v.x * track.direction.x + v.y * track.direction.y;
        return (v.x * track.direction.y - v.y * track.direction.x).abs() <= tol
            && d >= track.lo + margin - tol
            && d <= track.hi - margin + tol;
    }
    if (distance(track.origin, p) - track.radius).abs() > tol {
        return false;
    }
    if track.hi - track.lo >= TAU - EPS {
        return true;
    }
    let mut angle = turn(crate::math::atan2(
        p.y - track.origin.y,
        p.x - track.origin.x,
    ));
    if angle < track.lo - tol / track.radius {
        angle += TAU;
    }
    (angle - track.lo) * track.radius >= margin - tol
        && (track.hi - angle) * track.radius >= margin - tol
}
pub fn track_direction(track: &LeyTrack, p: Point) -> Point {
    if track.kind == StrokeKind::Segment {
        track.direction
    } else {
        Point::new(
            -(p.y - track.origin.y) / track.radius,
            (p.x - track.origin.x) / track.radius,
        )
    }
}
