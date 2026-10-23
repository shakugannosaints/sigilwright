//! Continuous circular ink from the actual sampled outlines.
//! Port of `src/core/geometry/circular.ts`, including provenance and seam order.
use crate::{
    contour::{GeometryWork, INK_EPS, ShapeSource, cell_key, covered_checked, number_cmp},
    geometry::{Curve, Point},
    math::{TAU, angle_of, cross, dist, dot, len, mod_angle, sub},
    straight::push_unique,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    f64::consts::PI,
};
const STEP: f64 = PI / 36.0;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CircularPath {
    pub id: String,
    pub source_ids: Vec<String>,
    pub c: Point,
    pub r: f64,
    pub p0: Point,
    pub p1: Point,
    pub t0: Point,
    pub t1: Point,
    pub path: Vec<Point>,
    pub start: f64,
    pub sweep: f64,
    pub closed: bool,
    pub curves: Vec<Curve>,
}
// JS Set<Curve> deduplicates by object identity. Tokens preserve that identity
// through split intervals and repeated graph walks without geometric deduping.
#[derive(Clone)]
struct Ink {
    token: usize,
    curve: Curve,
}
#[derive(Clone)]
struct Interval {
    lo: f64,
    hi: f64,
    ids: Vec<String>,
    curves: Vec<Ink>,
}
struct Group {
    c: Point,
    r: f64,
    intervals: Vec<Interval>,
}
#[derive(Clone)]
struct Segment {
    a: Point,
    b: Point,
    ids: Vec<String>,
    token: usize,
}
#[derive(Clone)]
struct Edge {
    s: Segment,
    a: usize,
    b: usize,
}
struct Node {
    p: Point,
    edges: Vec<usize>,
}

fn signed_angle(a: f64) -> f64 {
    mod_angle(a + PI, TAU) - PI
}
fn circle_through(a: Point, b: Point, c: Point) -> Option<(Point, f64)> {
    let u = sub(b, a);
    let v = sub(c, a);
    let determinant = 2.0 * cross(u, v);
    if determinant.abs() < 1e-14 {
        return None;
    }
    let uu = u.x * u.x + u.y * u.y;
    let vv = v.x * v.x + v.y * v.y;
    let center = Point {
        x: a.x + (v.y * uu - u.y * vv) / determinant,
        y: a.y + (u.x * vv - v.x * uu) / determinant,
    };
    let radius = dist(center, a);
    (radius.is_finite() && radius > INK_EPS).then_some((center, radius))
}
fn group(
    groups: &mut Vec<Group>,
    buckets: &mut BTreeMap<(u64, u64), Vec<usize>>,
    c: Point,
    r: f64,
) -> usize {
    let x = (c.x / INK_EPS).floor();
    let y = (c.y / INK_EPS).floor();
    for dx in -1..=1 {
        for dy in -1..=1 {
            if let Some(indices) = buckets.get(&cell_key(x + f64::from(dx), y + f64::from(dy)))
                && let Some(&i) = indices
                    .iter()
                    .find(|&&i| dist(groups[i].c, c) + (groups[i].r - r).abs() <= INK_EPS)
            {
                return i;
            }
        }
    }
    let index = groups.len();
    groups.push(Group {
        c,
        r,
        intervals: Vec::new(),
    });
    buckets.entry(cell_key(x, y)).or_default().push(index);
    index
}
fn add(group: &mut Group, start: f64, sweep: f64, ids: Vec<String>, curves: Vec<Ink>) {
    let lo = mod_angle(start, TAU);
    let hi = lo + sweep;
    if hi <= TAU {
        group.intervals.push(Interval {
            lo,
            hi,
            ids,
            curves,
        });
    } else {
        group.intervals.push(Interval {
            lo,
            hi: TAU,
            ids: ids.clone(),
            curves: curves.clone(),
        });
        group.intervals.push(Interval {
            lo: 0.0,
            hi: hi - TAU,
            ids,
            curves,
        });
    }
}
fn source_ids(
    source: &ShapeSource,
    aliases: Option<&BTreeMap<String, Vec<String>>>,
) -> Vec<String> {
    aliases
        .and_then(|a| a.get(&source.id))
        .cloned()
        .unwrap_or_else(|| vec![source.id.clone()])
}
fn node(nodes: &mut Vec<Node>, cells: &mut BTreeMap<(u64, u64), Vec<usize>>, p: Point) -> usize {
    let x = (p.x / INK_EPS).floor();
    let y = (p.y / INK_EPS).floor();
    for dx in -1..=1 {
        for dy in -1..=1 {
            if let Some(indices) = cells.get(&cell_key(x + f64::from(dx), y + f64::from(dy)))
                && let Some(&i) = indices.iter().find(|&&i| dist(nodes[i].p, p) <= INK_EPS)
            {
                return i;
            }
        }
    }
    let index = nodes.len();
    nodes.push(Node {
        p,
        edges: Vec::new(),
    });
    cells.entry(cell_key(x, y)).or_default().push(index);
    index
}

pub fn circular_paths(
    sources: &[ShapeSource],
    aliases: Option<&BTreeMap<String, Vec<String>>>,
) -> Vec<CircularPath> {
    circular_paths_checked(sources, aliases, &mut GeometryWork::new(None, usize::MAX))
        .expect("unbounded geometry work")
}
pub fn circular_paths_checked(
    sources: &[ShapeSource],
    aliases: Option<&BTreeMap<String, Vec<String>>>,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<CircularPath>, String> {
    let mut groups = Vec::new();
    let mut buckets = BTreeMap::new();
    let mut segments = Vec::new();
    let mut next_token = 0;
    for source in sources.iter().filter(|s| !s.nested) {
        work.step()?;
        let ids = source_ids(source, aliases);
        let arc = source.geom.arc.as_ref();
        let arc_ink: Vec<Curve> = arc
            .map(|a| {
                a.path
                    .windows(2)
                    .map(|p| Curve::Segment { a: p[0], b: p[1] })
                    .collect()
            })
            .unwrap_or_default();
        let support = arc.filter(|a| a.path.len() >= 4).and_then(|a| {
            circle_through(a.path[0], a.path[a.path.len() / 2], *a.path.last().unwrap())
        });
        let valid_arc = if let (Some(arc), Some((c, r))) = (arc, support) {
            let mut valid = true;
            for &p in &arc.path {
                work.step()?;
                if !matches!(
                    (dist(p, c) - r).abs().partial_cmp(&INK_EPS),
                    Some(std::cmp::Ordering::Less | std::cmp::Ordering::Equal)
                ) {
                    valid = false;
                    break;
                }
            }
            if valid && arc_ink.len() >= 3 {
                for c in &arc_ink {
                    if !covered_checked(c, &source.geom.curves, INK_EPS, work)? {
                        valid = false;
                        break;
                    }
                }
            } else {
                valid = false;
            }
            valid
        } else {
            false
        };
        let mut consumed_arc = false;
        if valid_arc {
            let arc = arc.unwrap();
            let (center, radius) = support.unwrap();
            let angles: Vec<_> = arc.path.iter().map(|&p| angle_of(sub(p, center))).collect();
            let steps: Vec<_> = angles
                .windows(2)
                .map(|a| signed_angle(a[1] - a[0]))
                .collect();
            let sweep: f64 = steps.iter().sum();
            if steps
                .iter()
                .all(|a| a * sweep >= 0.0 && a.abs() <= STEP + 1e-9)
            {
                let index = group(&mut groups, &mut buckets, center, radius);
                let ink = arc_ink
                    .iter()
                    .map(|c| {
                        let token = next_token;
                        next_token += 1;
                        Ink {
                            token,
                            curve: c.clone(),
                        }
                    })
                    .collect();
                add(
                    &mut groups[index],
                    if sweep < 0.0 {
                        *angles.last().unwrap()
                    } else {
                        angles[0]
                    },
                    sweep.abs(),
                    ids.clone(),
                    ink,
                );
                consumed_arc = true;
            }
        }
        for curve in &source.geom.curves {
            work.step()?;
            match *curve {
                Curve::Circle { c, r } => {
                    let index = group(&mut groups, &mut buckets, c, r);
                    let token = next_token;
                    next_token += 1;
                    add(
                        &mut groups[index],
                        0.0,
                        TAU,
                        ids.clone(),
                        vec![Ink {
                            token,
                            curve: curve.clone(),
                        }],
                    );
                }
                Curve::Segment { a, b }
                    if !consumed_arc || !covered_checked(curve, &arc_ink, INK_EPS, work)? =>
                {
                    let token = next_token;
                    next_token += 1;
                    segments.push(Segment {
                        a,
                        b,
                        ids: ids.clone(),
                        token,
                    });
                }
                _ => {}
            }
        }
    }
    let mut nodes = Vec::new();
    let mut cells = BTreeMap::new();
    let mut edges = Vec::new();
    for segment in segments {
        work.step()?;
        let a = node(&mut nodes, &mut cells, segment.a);
        let b = node(&mut nodes, &mut cells, segment.b);
        edges.push(Edge { s: segment, a, b });
    }
    for (i, edge) in edges.iter().enumerate() {
        nodes[edge.a].edges.push(i);
        nodes[edge.b].edges.push(i);
    }
    let original: Vec<_> = nodes.iter().map(|n| n.edges.clone()).collect();
    let mut joined: BTreeSet<_> = edges.iter().map(|e| (e.a.min(e.b), e.a.max(e.b))).collect();
    for seed in edges.clone() {
        for (from, to) in [(seed.a, seed.b), (seed.b, seed.a)] {
            work.step()?;
            let p = nodes[from].p;
            let delta = sub(nodes[to].p, p);
            let size = len(delta);
            if size <= INK_EPS {
                continue;
            }
            let direction = Point {
                x: delta.x / size,
                y: delta.y / size,
            };
            let mut queue = vec![(to, seed.s.ids.clone())];
            let mut seen = BTreeSet::from([from]);
            while let Some((at, ids)) = queue.pop() {
                work.step()?;
                if !seen.insert(at) {
                    continue;
                }
                if joined.insert((from.min(at), from.max(at))) {
                    let index = edges.len();
                    let token = next_token;
                    next_token += 1;
                    edges.push(Edge {
                        a: from,
                        b: at,
                        s: Segment {
                            a: p,
                            b: nodes[at].p,
                            ids: ids.clone(),
                            token,
                        },
                    });
                    nodes[from].edges.push(index);
                    nodes[at].edges.push(index);
                }
                for &next in &original[at] {
                    let edge = &edges[next];
                    let end = if edge.a == at { edge.b } else { edge.a };
                    let q = nodes[end].p;
                    if dot(sub(q, nodes[at].p), direction) > INK_EPS
                        && cross(sub(q, p), direction).abs() <= INK_EPS
                    {
                        let mut combined = ids.clone();
                        for id in &edge.s.ids {
                            push_unique(&mut combined, id.clone());
                        }
                        queue.push((end, combined));
                    }
                }
            }
        }
    }
    let mut assigned = BTreeSet::new();
    for at in 0..nodes.len() {
        let incident = &nodes[at].edges;
        for i in 0..incident.len() {
            for j in i + 1..incident.len() {
                work.step()?;
                let ai = incident[i];
                let bi = incident[j];
                if assigned.contains(&ai) && assigned.contains(&bi) {
                    continue;
                }
                let a = &edges[ai];
                let b = &edges[bi];
                let center_node = nodes[at].p;
                let p = if dist(a.s.a, center_node) <= INK_EPS {
                    a.s.b
                } else {
                    a.s.a
                };
                let q = if dist(b.s.a, center_node) <= INK_EPS {
                    b.s.b
                } else {
                    b.s.a
                };
                let Some((center, radius)) = circle_through(p, center_node, q) else {
                    continue;
                };
                let valid = |s: &Segment| {
                    (dist(s.a, center) - radius).abs() <= INK_EPS
                        && (dist(s.b, center) - radius).abs() <= INK_EPS
                        && signed_angle(angle_of(sub(s.b, center)) - angle_of(sub(s.a, center)))
                            .abs()
                            <= STEP + 1e-9
                };
                if !valid(&a.s) || !valid(&b.s) {
                    continue;
                }
                let mut members = Vec::new();
                let mut member_set = BTreeSet::new();
                let mut queue = vec![ai, bi];
                while let Some(current) = queue.pop() {
                    work.step()?;
                    if member_set.contains(&current) || !valid(&edges[current].s) {
                        continue;
                    }
                    member_set.insert(current);
                    members.push(current);
                    for k in [edges[current].a, edges[current].b] {
                        for &next in &nodes[k].edges {
                            if !member_set.contains(&next) {
                                queue.push(next);
                            }
                        }
                    }
                }
                let endpoints: BTreeSet<_> = members
                    .iter()
                    .flat_map(|&i| [edges[i].a, edges[i].b])
                    .collect();
                if members.len() < 3 || endpoints.len() < 4 {
                    continue;
                }
                let index = group(&mut groups, &mut buckets, center, radius);
                for current in members {
                    assigned.insert(current);
                    let s = &edges[current].s;
                    let center = groups[index].c;
                    let start = angle_of(sub(s.a, center));
                    let end = angle_of(sub(s.b, center));
                    let delta = signed_angle(end - start);
                    add(
                        &mut groups[index],
                        if delta < 0.0 { end } else { start },
                        delta.abs(),
                        s.ids.clone(),
                        vec![Ink {
                            token: s.token,
                            curve: Curve::Segment { a: s.a, b: s.b },
                        }],
                    );
                }
            }
        }
    }
    // Nested reference rings retain their own identities, even over equal ink.
    for source in sources.iter().filter(|s| s.nested) {
        for curve in &source.geom.curves {
            work.step()?;
            if let Curve::Circle { c, r } = *curve {
                let token = next_token;
                next_token += 1;
                groups.push(Group {
                    c,
                    r,
                    intervals: vec![Interval {
                        lo: 0.0,
                        hi: TAU,
                        ids: source_ids(source, aliases),
                        curves: vec![Ink {
                            token,
                            curve: curve.clone(),
                        }],
                    }],
                });
            }
        }
    }
    let names: BTreeSet<String> = sources
        .iter()
        .flat_map(|s| source_ids(s, aliases))
        .collect();
    let mut result = Vec::new();
    for mut group in groups {
        work.step()?;
        group.intervals.sort_by(|a, b| number_cmp(a.lo, b.lo));
        let mut merged: Vec<Interval> = Vec::new();
        let angular_eps = INK_EPS / group.r;
        for interval in group.intervals {
            if let Some(last) = merged
                .last_mut()
                .filter(|last| interval.lo <= last.hi + angular_eps)
            {
                last.hi = last.hi.max(interval.hi);
                last.ids.extend(interval.ids);
                last.curves.extend(interval.curves);
            } else {
                merged.push(interval);
            }
        }
        if merged.len() > 1 && merged[0].lo + TAU - merged.last().unwrap().hi <= angular_eps {
            let first = merged.remove(0);
            let last = merged.pop().unwrap();
            let mut ids = last.ids;
            ids.extend(first.ids);
            let mut curves = last.curves;
            curves.extend(first.curves);
            merged.push(Interval {
                lo: last.lo,
                hi: first.hi + TAU,
                ids,
                curves,
            });
        }
        for interval in merged {
            work.step()?;
            let closed = interval.hi - interval.lo >= TAU - angular_eps;
            let start = interval.lo;
            let sweep = if closed {
                TAU
            } else {
                interval.hi - interval.lo
            };
            let steps = ((sweep / STEP).ceil() as usize).max(8);
            let path: Vec<_> = (0..=steps)
                .map(|i| {
                    let angle = start + sweep * i as f64 / steps as f64;
                    Point {
                        x: group.c.x + group.r * crate::math::cos(angle),
                        y: group.c.y + group.r * crate::math::sin(angle),
                    }
                })
                .collect();
            let tangent = |a: f64| Point {
                x: -crate::math::sin(a),
                y: crate::math::cos(a),
            };
            let mut id = format!("circular:{}", result.len());
            while names.contains(&id) {
                id.push(':');
            }
            let mut ids = Vec::new();
            for id in interval.ids {
                push_unique(&mut ids, id);
            }
            let mut tokens = BTreeSet::new();
            let curves = interval
                .curves
                .into_iter()
                .filter_map(|ink| tokens.insert(ink.token).then_some(ink.curve))
                .collect();
            result.push(CircularPath {
                id,
                source_ids: ids,
                c: group.c,
                r: group.r,
                p0: path[0],
                p1: path[steps],
                t0: tangent(start),
                t1: tangent(start + sweep),
                path,
                start,
                sweep,
                closed,
                curves,
            });
        }
    }
    Ok(result)
}

pub fn covers_circular_arc(
    arc: &CircularPath,
    center: Point,
    p: Point,
    q: Point,
    tol: f64,
) -> bool {
    if dist(arc.c, center) > tol
        || (dist(arc.c, p) - arc.r).abs() > tol
        || (dist(arc.c, q) - arc.r).abs() > tol
    {
        return false;
    }
    if arc.closed {
        return true;
    }
    let mut start = angle_of(sub(p, arc.c));
    let mut sweep = mod_angle(angle_of(sub(q, arc.c)) - start, TAU);
    if sweep > PI {
        start += sweep;
        sweep = TAU - sweep;
    }
    let offset = mod_angle(start - arc.start, TAU);
    let allowance = tol / arc.r;
    offset + sweep <= arc.sweep + allowance
        || offset - TAU >= -allowance && offset - TAU + sweep <= arc.sweep + allowance
}
