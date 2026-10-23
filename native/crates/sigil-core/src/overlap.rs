//! Open-area physical core overlap. Contact alone leaves polygon/disk area free;
//! spoke arms retain their original finite-segment contact policy.
use crate::{
    contour::GeometryWork,
    features::Core,
    geometry::Point,
    math::{hypot2, js_max, js_min},
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::atomic::AtomicBool};
pub const OVERLAP_FREE: usize = 7;
pub const OVERLAP_RETAIN: f64 = 0.9;
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlapCore {
    pub core_ids: Vec<String>,
    pub shape_ids: Vec<String>,
    pub elements: Vec<String>,
    pub count: usize,
    pub efficiency: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoreOverlap {
    pub cores: Vec<OverlapCore>,
    pub taxed: usize,
}
type Segment = [Point; 2];
struct Footprint<'a> {
    core: &'a Core,
    row: OverlapCore,
    points: Vec<Point>,
    arms: Vec<Segment>,
    bounds: [f64; 4],
    magnitude: f64,
    witness: Point,
    winding: f64,
}
fn cross(a: Point, b: Point, p: Point) -> f64 {
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
}
fn distance(a: Point, b: Point) -> f64 {
    hypot2(a.x - b.x, a.y - b.y)
}
fn epsilon(a: &Footprint<'_>, b: &Footprint<'_>) -> f64 {
    f64::EPSILON * 32.0 * js_max(a.magnitude, b.magnitude)
}
fn append_unique(values: &mut Vec<String>, more: impl IntoIterator<Item = String>) {
    for v in more {
        if !values.contains(&v) {
            values.push(v);
        }
    }
}
fn bounds(points: &[Point]) -> [f64; 4] {
    let mut out = [
        f64::INFINITY,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::NEG_INFINITY,
    ];
    for p in points {
        out[0] = js_min(out[0], p.x);
        out[1] = js_min(out[1], p.y);
        out[2] = js_max(out[2], p.x);
        out[3] = js_max(out[3], p.y);
    }
    out
}
fn footprints<'a>(
    cores: &'a [Core],
    work: &mut GeometryWork<'_>,
) -> Result<Vec<Footprint<'a>>, String> {
    let mut fs = Vec::<Footprint<'a>>::new();
    let mut groups = BTreeMap::<String, usize>::new();
    for core in cores {
        work.step()?;
        if core.rule == "core.interstice" {
            continue;
        }
        let key = if core.kind == "sub" {
            format!(
                "sub:{}",
                core.shape_ids.first().map_or("undefined", String::as_str)
            )
        } else if let Some(id) = &core.geometry_id {
            format!("boundary:{id}")
        } else {
            core.id.clone()
        };
        if let Some(&index) = groups.get(&key) {
            let old = &mut fs[index];
            old.row.core_ids.push(core.id.clone());
            append_unique(&mut old.row.shape_ids, core.shape_ids.clone());
            append_unique(&mut old.row.elements, [core.element.clone()]);
            continue;
        }
        let points = if core.kind == "sub" {
            vec![]
        } else {
            core.vertices.clone()
        };
        let arms = if core.kind == "spokes" {
            points.iter().map(|p| [core.center, *p]).collect::<Vec<_>>()
        } else {
            vec![]
        };
        let vs = if arms.is_empty() {
            points.clone()
        } else {
            std::iter::once(core.center)
                .chain(points.iter().copied())
                .collect()
        };
        let b = if core.kind == "sub" {
            [
                core.center.x - core.circum_r,
                core.center.y - core.circum_r,
                core.center.x + core.circum_r,
                core.center.y + core.circum_r,
            ]
        } else {
            bounds(&vs)
        };
        if !b.iter().all(|n| n.is_finite())
            || if core.kind == "sub" {
                core.circum_r.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater)
            } else {
                arms.is_empty() && points.len() < 3
            }
        {
            continue;
        }
        let witness = if core.kind == "sub" || !arms.is_empty() {
            core.center
        } else {
            Point {
                x: points.iter().map(|p| p.x).sum::<f64>() / points.len() as f64,
                y: points.iter().map(|p| p.y).sum::<f64>() / points.len() as f64,
            }
        };
        let mut area = 0.0;
        for (i, p) in points.iter().enumerate() {
            work.step()?;
            area += cross(witness, *p, points[(i + 1) % points.len()]);
        }
        if arms.is_empty() && core.kind != "sub" && area == 0.0 {
            continue;
        }
        groups.insert(key, fs.len());
        fs.push(Footprint {
            core,
            row: OverlapCore {
                core_ids: vec![core.id.clone()],
                shape_ids: core.shape_ids.clone(),
                elements: vec![core.element.clone()],
                count: 0,
                efficiency: 1.0,
            },
            points,
            arms,
            bounds: b,
            magnitude: b.iter().map(|n| n.abs()).fold(f64::from_bits(1), js_max),
            witness,
            winding: if area < 0.0 { -1.0 } else { 1.0 },
        });
    }
    Ok(fs)
}
fn boxes(a: [f64; 4], b: [f64; 4], e: f64) -> bool {
    a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e
}
fn inside(
    p: Point,
    f: &Footprint<'_>,
    e: f64,
    strict: bool,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    if f.core.kind == "sub" {
        return Ok(distance(p, f.core.center) < f.core.circum_r - if strict { e } else { -e });
    }
    for (i, a) in f.points.iter().enumerate() {
        work.step()?;
        let b = f.points[(i + 1) % f.points.len()];
        let length = distance(*a, b);
        if length != 0.0 && f.winding * cross(*a, b, p) / length <= if strict { e } else { -e } {
            return Ok(false);
        }
        // The JS every(predicate > threshold) also rejects NaN projections.
        if length != 0.0 && (f.winding * cross(*a, b, p) / length).is_nan() {
            return Ok(false);
        }
    }
    Ok(true)
}
fn segment_distance(p: Point, a: Point, b: Point) -> f64 {
    let x = b.x - a.x;
    let y = b.y - a.y;
    let size = x * x + y * y;
    let t = if size != 0.0 && !size.is_nan() {
        js_max(0.0, js_min(1.0, ((p.x - a.x) * x + (p.y - a.y) * y) / size))
    } else {
        0.0
    };
    hypot2(p.x - a.x - t * x, p.y - a.y - t * y)
}
fn segment_interior(
    [a, b]: Segment,
    f: &Footprint<'_>,
    e: f64,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    if f.core.kind == "sub" {
        return Ok(segment_distance(f.core.center, a, b) < f.core.circum_r - e);
    }
    let mut lo = 0.0;
    let mut hi = 1.0;
    for (i, p) in f.points.iter().enumerate() {
        work.step()?;
        let q = f.points[(i + 1) % f.points.len()];
        let length = distance(*p, q);
        if length == 0.0 || length.is_nan() {
            continue;
        }
        let start = f.winding * cross(*p, q, a) / length;
        let end = f.winding * cross(*p, q, b) / length;
        let slope = end - start;
        if slope.abs() <= e {
            if start <= e {
                return Ok(false);
            }
            continue;
        }
        let t = (e - start) / slope;
        if slope > 0.0 {
            lo = js_max(lo, t);
        } else {
            hi = js_min(hi, t);
        }
        if hi <= lo {
            return Ok(false);
        }
    }
    Ok(hi > lo)
}
fn segments_meet([a, b]: Segment, [c, d]: Segment, e: f64) -> bool {
    if !boxes(bounds(&[a, b]), bounds(&[c, d]), e) {
        return false;
    }
    let sign = |n: f64, length: f64| {
        if n.abs() <= e * length {
            0.0
        } else {
            n.signum()
        }
    };
    sign(cross(a, b, c), distance(a, b)) * sign(cross(a, b, d), distance(a, b)) <= 0.0
        && sign(cross(c, d, a), distance(c, d)) * sign(cross(c, d, b), distance(c, d)) <= 0.0
}
fn polygon_disk(
    p: &Footprint<'_>,
    disk: &Footprint<'_>,
    e: f64,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    if inside(disk.core.center, p, e, false, work)? {
        return Ok(true);
    }
    for (i, a) in p.points.iter().enumerate() {
        work.step()?;
        if segment_distance(disk.core.center, *a, p.points[(i + 1) % p.points.len()])
            < disk.core.circum_r - e
        {
            return Ok(true);
        }
    }
    Ok(false)
}
fn polygon_area(
    a: &Footprint<'_>,
    b: &Footprint<'_>,
    e: f64,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    if inside(a.witness, b, e, true, work)? || inside(b.witness, a, e, true, work)? {
        return Ok(true);
    }
    for f in [a, b] {
        for (i, p) in f.points.iter().enumerate() {
            work.step()?;
            let q = f.points[(i + 1) % f.points.len()];
            let length = distance(*p, q);
            if length == 0.0 || length.is_nan() {
                continue;
            }
            let mut ra = [f64::INFINITY, f64::NEG_INFINITY];
            let mut rb = ra;
            for v in &a.points {
                work.step()?;
                let t = cross(*p, q, *v) / length;
                ra[0] = js_min(ra[0], t);
                ra[1] = js_max(ra[1], t);
            }
            for v in &b.points {
                work.step()?;
                let t = cross(*p, q, *v) / length;
                rb[0] = js_min(rb[0], t);
                rb[1] = js_max(rb[1], t);
            }
            if js_min(ra[1], rb[1]) - js_max(ra[0], rb[0]) <= e {
                return Ok(false);
            }
        }
    }
    Ok(true)
}
fn overlaps(
    a: &Footprint<'_>,
    b: &Footprint<'_>,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    work.step()?;
    let e = epsilon(a, b);
    if !boxes(a.bounds, b.bounds, e) {
        return Ok(false);
    }
    if !a.arms.is_empty() && !b.arms.is_empty() {
        for x in &a.arms {
            for y in &b.arms {
                work.step()?;
                if segments_meet(*x, *y, e) {
                    return Ok(true);
                }
            }
        }
        return Ok(false);
    }
    if !a.arms.is_empty() || !b.arms.is_empty() {
        let (wind, face) = if !a.arms.is_empty() { (a, b) } else { (b, a) };
        for arm in &wind.arms {
            if segment_interior(*arm, face, e, work)? {
                return Ok(true);
            }
        }
        return Ok(false);
    }
    if a.core.kind == "sub" && b.core.kind == "sub" {
        return Ok(distance(a.core.center, b.core.center) < a.core.circum_r + b.core.circum_r - e);
    }
    if a.core.kind == "sub" || b.core.kind == "sub" {
        return if a.core.kind == "sub" {
            polygon_disk(b, a, e, work)
        } else {
            polygon_disk(a, b, e, work)
        };
    }
    polygon_area(a, b, e, work)
}
pub fn core_overlap(cores: &[Core], cancel: &AtomicBool) -> Result<CoreOverlap, String> {
    let mut work = GeometryWork::new(Some(cancel), 100_000_000);
    work.step()?;
    let mut fs = footprints(cores, &mut work)?;
    let mut sorted = (0..fs.len()).collect::<Vec<_>>();
    sorted.sort_by(|a, b| fs[*a].bounds[0].total_cmp(&fs[*b].bounds[0]));
    for (i, a) in sorted.iter().enumerate() {
        for b in &sorted[i + 1..] {
            work.step()?;
            if fs[*b].bounds[0] > fs[*a].bounds[2] + epsilon(&fs[*a], &fs[*b]) {
                break;
            }
            if overlaps(&fs[*a], &fs[*b], &mut work)? {
                fs[*a].row.count += 1;
                fs[*b].row.count += 1;
            }
        }
    }
    for f in &mut fs {
        f.row.efficiency = OVERLAP_RETAIN.powf(f.row.count.saturating_sub(OVERLAP_FREE) as f64);
    }
    Ok(CoreOverlap {
        taxed: fs.iter().filter(|f| f.row.count > OVERLAP_FREE).count(),
        cores: fs.into_iter().map(|f| f.row).collect(),
    })
}
pub fn overlap_highlights(
    cores: &[Core],
    ids: &[String],
    cancel: &AtomicBool,
) -> Result<Vec<String>, String> {
    let mut work = GeometryWork::new(Some(cancel), 100_000_000);
    work.step()?;
    let fs = footprints(cores, &mut work)?;
    let selected = fs
        .iter()
        .enumerate()
        .filter(|(_, f)| f.row.core_ids.iter().any(|id| ids.contains(id)))
        .map(|(i, _)| i)
        .collect::<Vec<_>>();
    let mut result = Vec::new();
    for (i, f) in fs.iter().enumerate() {
        for s in &selected {
            if i == *s || overlaps(&fs[*s], f, &mut work)? {
                append_unique(&mut result, f.row.shape_ids.clone());
                break;
            }
        }
    }
    Ok(result)
}
