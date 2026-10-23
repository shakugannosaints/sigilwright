//! Actual collinear ink and proved closed paths from `geometry/straight.ts`.
use crate::{
    contour::{GeometryWork, INK_EPS, ShapeSource, cell_key, number_cmp},
    geometry::{Curve, Point, ShapeGeometry},
    intersections::{dist_to_curve, incidence_tolerance},
    math::{cross, dist, dot, len, sub},
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StraightFragment {
    pub id: String,
    pub a: Point,
    pub b: Point,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StraightSpan {
    pub a: Point,
    pub b: Point,
    pub fragments: Vec<StraightFragment>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StraightContact {
    pub a: Point,
    pub b: Point,
    pub ids: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClosedStraightPath {
    pub geom: ShapeGeometry,
    pub ids: Vec<String>,
}

pub fn straight_contacts(p: Point, outlines: &[ShapeSource], tol: f64) -> Vec<StraightContact> {
    let tol = incidence_tolerance(tol);
    let mut contacts: Vec<StraightContact> = Vec::new();
    for outline in outlines {
        for edge in &outline.geom.curves {
            let Curve::Segment { a, b } = *edge else {
                continue;
            };
            if dist(a, b) <= INK_EPS || dist_to_curve(p, edge) > tol {
                continue;
            }
            let old = contacts.iter_mut().find(|line| {
                let delta = sub(line.b, line.a);
                let size = len(delta);
                cross(sub(a, line.a), delta).abs() <= INK_EPS * size
                    && cross(sub(b, line.a), delta).abs() <= INK_EPS * size
            });
            if let Some(old) = old {
                push_unique(&mut old.ids, outline.id.clone());
            } else {
                contacts.push(StraightContact {
                    a,
                    b,
                    ids: vec![outline.id.clone()],
                });
            }
        }
    }
    contacts
}

/// Bipartite matching: supporting lines must have distinct outline suppliers.
pub fn independent_supports(contacts: &[StraightContact], count: usize) -> bool {
    if contacts.len() < count {
        return false;
    }
    fn assign(
        line: usize,
        contacts: &[StraightContact],
        assigned: &mut BTreeMap<String, usize>,
        seen: &mut BTreeSet<String>,
    ) -> bool {
        for id in &contacts[line].ids {
            if !seen.insert(id.clone()) {
                continue;
            }
            let old = assigned.get(id).copied();
            if old.is_none() || assign(old.unwrap(), contacts, assigned, seen) {
                assigned.insert(id.clone(), line);
                return true;
            }
        }
        false
    }
    let mut assigned = BTreeMap::new();
    for line in 0..contacts.len() {
        if assign(line, contacts, &mut assigned, &mut BTreeSet::new()) && assigned.len() >= count {
            return true;
        }
    }
    false
}

pub fn straight_spans(shapes: &[ShapeSource]) -> Vec<StraightSpan> {
    straight_spans_checked(shapes, &mut GeometryWork::new(None, usize::MAX))
        .expect("unbounded geometry work")
}
pub fn straight_spans_checked(
    shapes: &[ShapeSource],
    work: &mut GeometryWork<'_>,
) -> Result<Vec<StraightSpan>, String> {
    struct Group {
        origin: Point,
        dir: Point,
        fragments: Vec<StraightFragment>,
    }
    let mut fragments = Vec::new();
    for s in shapes {
        work.step()?;
        if s.geom.arc.is_some() || s.geom.curve.is_some() || s.nested {
            continue;
        }
        for curve in &s.geom.curves {
            if let Curve::Segment { mut a, mut b } = *curve {
                work.step()?;
                if a.x > b.x || a.x == b.x && a.y > b.y {
                    std::mem::swap(&mut a, &mut b);
                }
                fragments.push(StraightFragment {
                    id: s.id.clone(),
                    a,
                    b,
                });
            }
        }
    }
    fragments.sort_by(|a, b| {
        number_cmp(a.a.x, b.a.x)
            .then(number_cmp(a.a.y, b.a.y))
            .then(number_cmp(a.b.x, b.b.x))
            .then(number_cmp(a.b.y, b.b.y))
            .then_with(|| source_id_compare(&a.id, &b.id))
    });
    let mut groups: Vec<Group> = Vec::new();
    for fragment in fragments {
        work.step()?;
        let delta = sub(fragment.b, fragment.a);
        let length = len(delta);
        if length <= INK_EPS {
            continue;
        }
        let mut found = None;
        for (i, g) in groups.iter().enumerate() {
            work.step()?;
            if cross(sub(fragment.a, g.origin), g.dir).abs() <= INK_EPS
                && cross(sub(fragment.b, g.origin), g.dir).abs() <= INK_EPS
            {
                found = Some(i);
                break;
            }
        }
        if let Some(index) = found {
            groups[index].fragments.push(fragment);
        } else {
            groups.push(Group {
                origin: fragment.a,
                dir: Point {
                    x: delta.x / length,
                    y: delta.y / length,
                },
                fragments: vec![fragment],
            });
        }
    }
    let mut result = Vec::new();
    struct Interval {
        lo: f64,
        hi: f64,
        start: Point,
        end: Point,
        fragment: StraightFragment,
    }
    for group in groups {
        work.step()?;
        let mut intervals: Vec<_> = group
            .fragments
            .into_iter()
            .map(|f| {
                let a = dot(sub(f.a, group.origin), group.dir);
                let b = dot(sub(f.b, group.origin), group.dir);
                Interval {
                    lo: a.min(b),
                    hi: a.max(b),
                    start: if a <= b { f.a } else { f.b },
                    end: if a <= b { f.b } else { f.a },
                    fragment: f,
                }
            })
            .collect();
        intervals.sort_by(|a, b| number_cmp(a.lo, b.lo).then(number_cmp(b.hi, a.hi)));
        let mut span: Option<(f64, StraightSpan)> = None;
        for part in intervals {
            work.step()?;
            if span.as_ref().is_none_or(|(hi, _)| part.lo > *hi + INK_EPS) {
                if let Some((_, old)) = span.take() {
                    result.push(old);
                }
                span = Some((
                    part.hi,
                    StraightSpan {
                        a: part.start,
                        b: part.end,
                        fragments: vec![part.fragment],
                    },
                ));
            } else if let Some((hi, span)) = &mut span {
                if part.hi > *hi {
                    *hi = part.hi;
                    span.b = part.end;
                }
                span.fragments.push(part.fragment);
            }
        }
        if let Some((_, span)) = span {
            result.push(span);
        }
    }
    for span in &mut result {
        if span.a.x > span.b.x + INK_EPS
            || (span.a.x - span.b.x).abs() <= INK_EPS && span.a.y > span.b.y
        {
            std::mem::swap(&mut span.a, &mut span.b);
        }
    }
    let rounded = |v: f64| crate::math::js_round(v / INK_EPS);
    result.sort_by(|a, b| {
        let a = [a.a.x, a.a.y, a.b.x, a.b.y];
        let b = [b.a.x, b.a.y, b.b.x, b.b.y];
        a.into_iter()
            .zip(b)
            .map(|(x, y)| number_cmp(rounded(x), rounded(y)))
            .find(|v| !v.is_eq())
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    Ok(result)
}

/// Source provenance ties use the baseline localeCompare collation. Edge-key
/// default Array.sort below uses UTF-16 ordering separately.
pub fn source_id_compare(a: &str, b: &str) -> std::cmp::Ordering {
    crate::ordering::locale_compare(a, b)
}

pub fn span_sources(span: &StraightSpan, a: Option<Point>, b: Option<Point>) -> Vec<String> {
    let a = a.unwrap_or(span.a);
    let b = b.unwrap_or(span.b);
    let delta = sub(span.b, span.a);
    let length = len(delta);
    let dir = Point {
        x: delta.x / length,
        y: delta.y / length,
    };
    let start = dot(sub(a, span.a), dir);
    let end = dot(sub(b, span.a), dir);
    let lo = start.min(end);
    let hi = start.max(end);
    let mut ids = Vec::new();
    for f in &span.fragments {
        let x = dot(sub(f.a, span.a), dir);
        let y = dot(sub(f.b, span.a), dir);
        if x.max(y).min(hi) - x.min(y).max(lo) > INK_EPS {
            push_unique(&mut ids, f.id.clone());
        }
    }
    ids
}
pub fn span_arms(span: &StraightSpan, at: Point, tol: f64) -> Vec<Point> {
    let delta = sub(span.b, span.a);
    let size = len(delta);
    let dir = Point {
        x: delta.x / size,
        y: delta.y / size,
    };
    let v = sub(at, span.a);
    let t = dot(v, dir);
    if t < -tol || t > size + tol || cross(v, dir).abs() > tol {
        return Vec::new();
    }
    [span.a, span.b]
        .into_iter()
        .filter(|p| dist(at, *p) > tol)
        .collect()
}
pub(crate) fn push_unique<T: PartialEq>(values: &mut Vec<T>, value: T) {
    if !values.contains(&value) {
        values.push(value);
    }
}

pub fn closed_straight_paths(spans: &[StraightSpan]) -> Vec<ClosedStraightPath> {
    closed_straight_paths_checked(spans, &mut GeometryWork::new(None, usize::MAX))
        .expect("unbounded geometry work")
}

pub fn closed_straight_paths_checked(
    spans: &[StraightSpan],
    work: &mut GeometryWork<'_>,
) -> Result<Vec<ClosedStraightPath>, String> {
    let mut points = Vec::new();
    let mut cells: BTreeMap<(u64, u64), Vec<usize>> = BTreeMap::new();
    let find = |p: Point,
                points: &Vec<Point>,
                cells: &BTreeMap<(u64, u64), Vec<usize>>|
     -> Option<usize> {
        let x = (p.x / INK_EPS).floor();
        let y = (p.y / INK_EPS).floor();
        for dx in -1..=1 {
            for dy in -1..=1 {
                if let Some(bucket) = cells.get(&cell_key(x + f64::from(dx), y + f64::from(dy))) {
                    for &i in bucket {
                        if dist(points[i], p) <= INK_EPS {
                            return Some(i);
                        }
                    }
                }
            }
        }
        None
    };
    for span in spans {
        for f in &span.fragments {
            for p in [f.a, f.b] {
                work.step()?;
                if find(p, &points, &cells).is_none() {
                    let i = points.len();
                    points.push(p);
                    cells
                        .entry(cell_key((p.x / INK_EPS).floor(), (p.y / INK_EPS).floor()))
                        .or_default()
                        .push(i);
                }
            }
        }
    }
    // Vec preserves JavaScript Map insertion order, including overwritten edges.
    let mut adjacent: Vec<Vec<(usize, Vec<String>)>> = vec![Vec::new(); points.len()];
    for span in spans {
        let delta = sub(span.b, span.a);
        let size = len(delta);
        let dir = Point {
            x: delta.x / size,
            y: delta.y / size,
        };
        let mut on = Vec::new();
        for (i, &p) in points.iter().enumerate() {
            work.step()?;
            let v = sub(p, span.a);
            let t = dot(v, dir);
            if t >= -INK_EPS && t <= size + INK_EPS && cross(v, dir).abs() <= INK_EPS {
                on.push(i);
            }
        }
        for i in 0..on.len() {
            for j in i + 1..on.len() {
                work.step()?;
                let a = on[i];
                let b = on[j];
                let ids = span_sources(span, Some(points[a]), Some(points[b]));
                set_edge(&mut adjacent[a], b, ids.clone());
                set_edge(&mut adjacent[b], a, ids);
            }
        }
    }
    let mut result = Vec::new();
    let mut seen = BTreeSet::new();
    let add =
        |vertices: &[usize], result: &mut Vec<ClosedStraightPath>, seen: &mut BTreeSet<String>| {
            let edges: Vec<_> = vertices
                .iter()
                .enumerate()
                .map(|(i, &a)| (a, vertices[(i + 1) % vertices.len()]))
                .collect();
            let mut keys: Vec<_> = edges
                .iter()
                .map(|&(a, b)| format!("{}:{}", a.min(b), a.max(b)))
                .collect();
            keys.sort_by(|a, b| crate::ordering::utf16_compare(a, b));
            if !seen.insert(keys.join(",")) {
                return;
            }
            let vs: Vec<_> = vertices.iter().map(|&i| points[i]).collect();
            let center = Point {
                x: vs.iter().map(|v| v.x).sum::<f64>() / vs.len() as f64,
                y: vs.iter().map(|v| v.y).sum::<f64>() / vs.len() as f64,
            };
            let radius = vs
                .iter()
                .map(|&v| dist(v, center))
                .fold(f64::NEG_INFINITY, f64::max);
            let curves = edges
                .iter()
                .map(|&(a, b)| Curve::Segment {
                    a: points[a],
                    b: points[b],
                })
                .collect();
            let mut ids = Vec::new();
            for &(a, b) in &edges {
                for id in &adjacent[a].iter().find(|(i, _)| *i == b).unwrap().1 {
                    push_unique(&mut ids, id.clone());
                }
            }
            let geom = ShapeGeometry {
                family: "polygon".into(),
                curves,
                vertices: vs.clone(),
                anchor_points: vs.clone(),
                center: Some(center),
                radius: Some(radius),
                sides: None,
                size: radius,
                extent: vs.iter().map(|&p| len(p)).fold(f64::NEG_INFINITY, f64::max),
                star_inner: None,
                arc: None,
                curve: None,
                star: None,
                snaps: Vec::new(),
            };
            result.push(ClosedStraightPath { geom, ids });
        };
    for a in 0..points.len() {
        for &(b, _) in &adjacent[a] {
            if b <= a {
                continue;
            }
            for &(c, _) in &adjacent[b] {
                work.step()?;
                if c > b
                    && has_edge(&adjacent[c], a)
                    && cross(sub(points[b], points[a]), sub(points[c], points[a])).abs() > 1e-12
                {
                    add(&[a, b, c], &mut result, &mut seen);
                }
            }
        }
    }
    for a in 0..points.len() {
        for &(b, _) in &adjacent[a] {
            let u = sub(points[b], points[a]);
            let size = len(u);
            for &(c, _) in &adjacent[b] {
                work.step()?;
                if c == a {
                    continue;
                }
                let v = sub(points[c], points[b]);
                if (len(v) - size).abs() > INK_EPS || cross(u, v).abs() <= INK_EPS * size {
                    continue;
                }
                let cos = dot(u, v) / (size * size);
                let sin = cross(u, v) / (size * size);
                let mut vertices = vec![a, b, c];
                let mut used = BTreeSet::from([a, b, c]);
                let mut before = b;
                let mut at = c;
                loop {
                    work.step()?;
                    let d = sub(points[at], points[before]);
                    let candidate = Point {
                        x: points[at].x + d.x * cos - d.y * sin,
                        y: points[at].y + d.x * sin + d.y * cos,
                    };
                    let Some(next) = find(candidate, &points, &cells) else {
                        break;
                    };
                    if !has_edge(&adjacent[at], next) {
                        break;
                    }
                    if next == a {
                        if vertices.len() > 3 {
                            add(&vertices, &mut result, &mut seen);
                        }
                        break;
                    }
                    if !used.insert(next) {
                        break;
                    }
                    vertices.push(next);
                    before = at;
                    at = next;
                }
            }
        }
    }
    Ok(result)
}
fn set_edge(edges: &mut Vec<(usize, Vec<String>)>, at: usize, ids: Vec<String>) {
    if let Some(old) = edges.iter_mut().find(|(i, _)| *i == at) {
        old.1 = ids;
    } else {
        edges.push((at, ids));
    }
}
fn has_edge(edges: &[(usize, Vec<String>)], at: usize) -> bool {
    edges.iter().any(|(i, _)| *i == at)
}
