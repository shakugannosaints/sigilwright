//! Physical ink is split at true intersections. Half-edge faces, rather than
//! arbitrary closed walks, define bounded area. Port of geometry/regions.ts.
use crate::{
    contour::{INK_EPS, contour, same_contour},
    entities::BoundaryEntity,
    geometry::{Curve, Point},
    ink::{InkPath, curve_point, path_parameter, path_point},
    intersections::{dist_to_curve, intersect},
    math::{cross, dist},
    ordering::{locale_compare, utf16_compare},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    f64::consts::{PI, TAU},
    sync::atomic::{AtomicBool, Ordering},
};

pub const REGION_PATH_LIMIT: usize = 1600;
pub const REGION_EDGE_LIMIT: usize = 24_000;
pub const REGION_INTERSECTION_LIMIT: usize = 18_000;
pub const REGION_GAIN: f64 = 0.5;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionEdge {
    pub a: Point,
    pub b: Point,
    pub curve: Curve,
    pub from: f64,
    pub to: f64,
    pub length: f64,
    pub sources: Vec<InkPath>,
    pub shape_ids: Vec<String>,
    pub outlines: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub left: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub right: Option<usize>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Region {
    pub id: usize,
    pub area: f64,
    pub perimeter: f64,
    pub center: Point,
    pub probe: Point,
    pub edges: Vec<usize>,
    pub outer_edges: Vec<usize>,
    pub hole_edges: Vec<Vec<usize>>,
    pub outer: Vec<Point>,
    pub holes: Vec<Vec<Point>>,
    pub hole_area: f64,
    pub slit: bool,
    pub outer_walk: Vec<usize>,
    pub hole_walks: Vec<Vec<usize>>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RelationKind {
    Enclosure,
    Annulus,
    Shared,
    Tangent,
    Rotation,
    Opposition,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RelationMapping {
    pub center: Point,
    pub angle: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<Point>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mirror: Option<bool>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeometryRelation {
    pub kind: RelationKind,
    pub strength: f64,
    pub area: f64,
    pub outlines: Vec<String>,
    pub regions: Vec<usize>,
    pub edges: Vec<usize>,
    pub sides: [Vec<usize>; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mapping: Option<RelationMapping>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orbit: Option<Vec<Vec<usize>>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orbit_steps: Option<Vec<usize>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orbit_period: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contact: Option<Point>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub closed: Option<bool>,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct RegionGeometry {
    pub edges: Vec<RegionEdge>,
    pub regions: Vec<Region>,
    pub relations: Vec<GeometryRelation>,
    pub outlines: Vec<BoundaryEntity>,
    pub area: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warning: Option<String>,
}
pub fn relation_mass(r: &GeometryRelation) -> f64 {
    r.strength * r.area
}
pub fn region_multiplier(mass: f64) -> f64 {
    1.0 + REGION_GAIN * crate::math::log1p(crate::math::js_max(0.0, mass))
}
fn unique<T: PartialEq>(values: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut out = Vec::new();
    for v in values {
        if !out.contains(&v) {
            out.push(v);
        }
    }
    out
}
fn quant(v: f64) -> f64 {
    crate::math::js_round(v / INK_EPS)
}
fn num(v: f64) -> String {
    crate::ordering::number_string(v)
}
fn key(p: Point) -> String {
    format!("{},{}", num(quant(p.x)), num(quant(p.y)))
}
fn circle_key(c: Point, r: f64) -> String {
    format!("{}:{}", key(c), num(quant(r)))
}
fn curve_key(p: &InkPath) -> String {
    if let Curve::Circle { c, r } = p.curve {
        format!("c:{}", circle_key(c, r))
    } else {
        let mut keys = [key(path_point(p, 0.0)), key(path_point(p, 1.0))];
        keys.sort_by(|a, b| utf16_compare(a, b));
        keys.join(":")
    }
}
fn cancelled(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("cancelled".into())
    } else {
        Ok(())
    }
}
fn inside(p: Point, points: &[Point]) -> bool {
    if points.is_empty() {
        return false;
    }
    let mut yes = false;
    let mut j = points.len() - 1;
    for (i, a) in points.iter().enumerate() {
        let b = points[j];
        if (a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x {
            yes = !yes;
        }
        j = i;
    }
    yes
}
pub fn in_region(p: Point, r: &Region) -> bool {
    inside(p, &r.outer) && !r.holes.iter().any(|h| inside(p, h))
}
pub fn outline_contains(e: &BoundaryEntity, p: Point) -> bool {
    let g = &e.geom;
    if g.family == "circle" {
        g.center
            .zip(g.radius)
            .is_some_and(|(c, r)| dist(c, p) < r - INK_EPS)
    } else {
        g.star.is_none()
            && inside(p, &g.vertices)
            && g.curves.iter().all(|c| dist_to_curve(p, c) > INK_EPS)
    }
}
fn edge_points(e: &RegionEdge, reverse: bool) -> Vec<Point> {
    let n = if matches!(e.curve, Curve::Circle { .. }) {
        2.max(((e.to - e.from) * 96.0).ceil() as usize)
    } else {
        1
    };
    let mut ps = (0..=n)
        .map(|i| curve_point(&e.curve, e.from + (e.to - e.from) * i as f64 / n as f64))
        .collect::<Vec<_>>();
    if reverse {
        ps.reverse();
    }
    ps
}
fn integral(e: &RegionEdge) -> f64 {
    if let Curve::Circle { c, r } = e.curve {
        let a = e.from * TAU;
        let b = e.to * TAU;
        (r * c.x * (crate::math::sin(b) - crate::math::sin(a))
            + r * c.y * (crate::math::cos(a) - crate::math::cos(b))
            + r * r * (b - a))
            / 2.0
    } else {
        cross(e.a, e.b) / 2.0
    }
}

/// Editor faces use the same topology independently of rule/progression context.
pub fn bounded_faces(paths: &[InkPath], cancel: &AtomicBool) -> Result<RegionGeometry, String> {
    build_faces(paths, Vec::new(), &[], false, cancel)
}
pub fn region_geometry(
    paths: &[InkPath],
    mut outlines: Vec<BoundaryEntity>,
    axes: &[f64],
    cancel: &AtomicBool,
) -> Result<RegionGeometry, String> {
    fn outline_key(o: &BoundaryEntity) -> String {
        let mut curves = o
            .contact_curves
            .iter()
            .map(|c| match *c {
                Curve::Circle { c, r } => format!("c:{}", circle_key(c, r)),
                Curve::Segment { a, b } => {
                    let mut ks = [key(a), key(b)];
                    ks.sort_by(|a, b| utf16_compare(a, b));
                    ks.join(":")
                }
                Curve::Ray { .. } => String::new(),
            })
            .collect::<Vec<_>>();
        curves.sort_by(|a, b| utf16_compare(a, b));
        format!(
            "{}:{}:{}:{}",
            o.geom.family,
            key(o.geom.center.unwrap_or_default()),
            num(quant(o.geom.size)),
            curves.join("|")
        )
    }
    outlines.sort_by(|a, b| locale_compare(&outline_key(a), &outline_key(b)));
    build_faces(paths, outlines, axes, true, cancel)
}

#[derive(Clone)]
struct Loop {
    half: Vec<usize>,
    points: Vec<Point>,
    area: f64,
    probe: Point,
    slit: bool,
    owner: Option<usize>,
}

fn build_faces(
    paths: &[InkPath],
    outlines: Vec<BoundaryEntity>,
    axes: &[f64],
    relations: bool,
    cancel: &AtomicBool,
) -> Result<RegionGeometry, String> {
    cancelled(cancel)?;
    let mut base = RegionGeometry {
        outlines,
        ..Default::default()
    };
    if paths.len() > REGION_PATH_LIMIT {
        base.warning = Some("limit".into());
        return Ok(base);
    }
    struct Group {
        path: InkPath,
        sources: Vec<InkPath>,
        cuts: Vec<f64>,
    }
    let mut groups: Vec<(String, Group)> = Vec::new();
    let mut lookup = BTreeMap::new();
    for path in paths {
        let k = curve_key(path);
        if let Some(&i) = lookup.get(&k) {
            let (_, g): &mut (String, Group) = &mut groups[i];
            g.sources.push(path.clone());
        } else {
            lookup.insert(k.clone(), groups.len());
            groups.push((
                k,
                Group {
                    path: path.clone(),
                    sources: vec![path.clone()],
                    cuts: if matches!(path.curve, Curve::Circle { .. }) {
                        vec![0.0, 0.5, 1.0]
                    } else {
                        vec![0.0, 1.0]
                    },
                },
            ));
        }
    }
    groups.sort_by(|a, b| locale_compare(&a.0, &b.0));
    let mut intersections = 0;
    for i in 0..groups.len() {
        cancelled(cancel)?;
        for j in i + 1..groups.len() {
            for p in intersect(&groups[i].1.path.curve, &groups[j].1.path.curve, INK_EPS) {
                intersections += 1;
                if intersections > REGION_INTERSECTION_LIMIT {
                    base.warning = Some("limit".into());
                    return Ok(base);
                }
                let a = path_parameter(&groups[i].1.path, p);
                let b = path_parameter(&groups[j].1.path, p);
                groups[i].1.cuts.push(a);
                groups[j].1.cuts.push(b);
            }
        }
    }
    let mut vertices = Vec::<Point>::new();
    let mut buckets = BTreeMap::<(i64, i64), Vec<usize>>::new();
    let mut vertex = |p: Point| -> usize {
        let x = quant(p.x) as i64;
        let y = quant(p.y) as i64;
        for dx in -1..=1 {
            for dy in -1..=1 {
                for id in buckets
                    .get(&(x.saturating_add(dx), y.saturating_add(dy)))
                    .into_iter()
                    .flatten()
                {
                    if dist(p, vertices[*id]) <= INK_EPS {
                        return *id;
                    }
                }
            }
        }
        let id = vertices.len();
        vertices.push(p);
        buckets.entry((x, y)).or_default().push(id);
        id
    };
    let mut ends = Vec::<[usize; 2]>::new();
    let mut edge_map = BTreeMap::<String, usize>::new();
    for (_, mut g) in groups {
        cancelled(cancel)?;
        let mut cuts = unique(
            g.cuts
                .drain(..)
                .map(|t| crate::math::js_round(t * 1e10) / 1e10),
        );
        cuts.sort_by(f64::total_cmp);
        for pair in cuts.windows(2) {
            let from = pair[0];
            let to = pair[1];
            let length = (to - from) * g.path.length;
            if length <= INK_EPS {
                continue;
            }
            let a = path_point(&g.path, from);
            let b = path_point(&g.path, to);
            let va = vertex(a);
            let vb = vertex(b);
            let k = if let Curve::Circle { c, r } = g.path.curve {
                format!(
                    "c:{}:{}:{}",
                    circle_key(c, r),
                    num(quant(from)),
                    num(quant(to))
                )
            } else {
                format!("{}:{}", va.min(vb), va.max(vb))
            };
            if let Some(&old) = edge_map.get(&k) {
                let e = &mut base.edges[old];
                e.sources.extend(g.sources.clone());
                e.shape_ids = unique(e.sources.iter().map(|s| s.shape.id.clone()));
                continue;
            }
            if base.edges.len() >= REGION_EDGE_LIMIT {
                base.edges.clear();
                base.warning = Some("limit".into());
                return Ok(base);
            }
            edge_map.insert(k, base.edges.len());
            ends.push([va, vb]);
            base.edges.push(RegionEdge {
                a,
                b,
                curve: g.path.curve.clone(),
                from,
                to,
                length,
                sources: g.sources.clone(),
                shape_ids: unique(g.sources.iter().map(|s| s.shape.id.clone())),
                outlines: vec![],
                left: None,
                right: None,
            });
        }
    }
    let edges = &mut base.edges;
    let directions = edges
        .iter()
        .flat_map(|e| {
            [false, true].map(|reverse| {
                if let Curve::Circle { r, .. } = e.curve {
                    (
                        ((if reverse { e.to } else { e.from }) * TAU
                            + (if reverse { -1.0 } else { 1.0 }) * PI / 2.0
                            + TAU * 2.0)
                            % TAU,
                        (if reverse { -1.0 } else { 1.0 }) / r,
                    )
                } else {
                    (
                        (crate::math::atan2(e.b.y - e.a.y, e.b.x - e.a.x)
                            + (if reverse { PI } else { 0.0 })
                            + TAU)
                            % TAU,
                        0.0,
                    )
                }
            })
        })
        .collect::<Vec<_>>();
    let mut outgoing = vec![vec![]; vertices.len()];
    for (i, [a, b]) in ends.iter().enumerate() {
        outgoing[*a].push(i * 2);
        outgoing[*b].push(i * 2 + 1);
    }
    for hs in &mut outgoing {
        hs.sort_by(|a, b| {
            let difference = directions[*a].0 - directions[*b].0;
            if difference.abs() > 1e-9 {
                difference.total_cmp(&0.0)
            } else {
                directions[*a].1.total_cmp(&directions[*b].1)
            }
        });
    }
    let mut positions = vec![0; edges.len() * 2];
    for hs in &outgoing {
        for (i, h) in hs.iter().enumerate() {
            positions[*h] = i;
        }
    }
    let next = |h: usize| {
        let v = ends[h >> 1][if h % 2 == 1 { 0 } else { 1 }];
        let hs = &outgoing[v];
        let at = positions[h ^ 1];
        hs[(at + hs.len() - 1) % hs.len()]
    };
    let mut visited = BTreeSet::new();
    let mut loops = Vec::<Loop>::new();
    for start in 0..edges.len() * 2 {
        cancelled(cancel)?;
        if visited.contains(&start) {
            continue;
        }
        let mut half = Vec::new();
        let mut h = start;
        loop {
            visited.insert(h);
            half.push(h);
            h = next(h);
            if h == start || visited.contains(&h) {
                break;
            }
        }
        let mut area = 0.0;
        let mut points = Vec::new();
        for v in &half {
            area += integral(&edges[v >> 1]) * if v % 2 == 1 { -1.0 } else { 1.0 };
            let mut ps = edge_points(&edges[v >> 1], v % 2 == 1);
            ps.pop();
            points.extend(ps);
        }
        if area.abs() < 1e-10 {
            continue;
        }
        let e = &edges[half[0] >> 1];
        let t = (e.from + e.to) / 2.0;
        let p = curve_point(&e.curve, t);
        let mut d = if matches!(e.curve, Curve::Circle { .. }) {
            Point {
                x: -crate::math::sin(t * TAU),
                y: crate::math::cos(t * TAU),
            }
        } else {
            Point {
                x: e.b.x - e.a.x,
                y: e.b.y - e.a.y,
            }
        };
        if half[0] % 2 == 1 {
            d.x = -d.x;
            d.y = -d.y;
        }
        let epsilon = 1e-5f64.min(e.length * 0.0001);
        let norm = crate::math::hypot2(d.x, d.y);
        let probe = Point {
            x: p.x - d.y / norm * epsilon,
            y: p.y + d.x / norm * epsilon,
        };
        let slit = unique(half.iter().map(|h| h >> 1)).len() < half.len();
        loops.push(Loop {
            half,
            points,
            area,
            probe,
            slit,
            owner: None,
        });
    }
    let mut positive = loops
        .iter()
        .enumerate()
        .filter(|(_, l)| l.area > 0.0)
        .map(|(i, _)| i)
        .collect::<Vec<_>>();
    positive.sort_by(|a, b| loops[*a].area.total_cmp(&loops[*b].area));
    for i in &positive {
        let l = &mut loops[*i];
        let id = base.regions.len();
        l.owner = Some(id);
        let perimeter = l.half.iter().map(|h| edges[h >> 1].length).sum();
        let center = Point {
            x: l.points.iter().map(|p| p.x).sum::<f64>() / l.points.len() as f64,
            y: l.points.iter().map(|p| p.y).sum::<f64>() / l.points.len() as f64,
        };
        let outer_edges = unique(l.half.iter().map(|h| h >> 1));
        base.regions.push(Region {
            id,
            area: l.area,
            perimeter,
            center,
            probe: l.probe,
            edges: outer_edges.clone(),
            outer_edges,
            hole_edges: vec![],
            outer: l.points.clone(),
            holes: vec![],
            hole_area: 0.0,
            slit: l.slit,
            outer_walk: l.half.clone(),
            hole_walks: vec![],
        });
    }
    for i in 0..loops.len() {
        if loops[i].area >= 0.0 {
            continue;
        }
        cancelled(cancel)?;
        let parent = positive
            .iter()
            .copied()
            .find(|j| contains_loop(loops[i].probe, &loops[*j], edges));
        let Some(parent) = parent else {
            continue;
        };
        let owner = loops[parent].owner;
        loops[i].owner = owner;
        let l = &loops[i];
        let r = &mut base.regions[owner.expect("positive loop owner")];
        r.holes.push(l.points.clone());
        r.hole_edges.push(unique(l.half.iter().map(|h| h >> 1)));
        r.hole_area -= l.area;
        r.area += l.area;
        r.hole_walks.push(l.half.clone());
        r.edges = unique(r.edges.iter().copied().chain(l.half.iter().map(|h| h >> 1)));
        r.perimeter += l.half.iter().map(|h| edges[h >> 1].length).sum::<f64>();
        r.slit |= l.slit;
    }
    for l in &loops {
        if let Some(owner) = l.owner {
            for h in &l.half {
                if h % 2 == 1 {
                    edges[h >> 1].right = Some(owner);
                } else {
                    edges[h >> 1].left = Some(owner);
                }
            }
        }
    }
    base.area = base.regions.iter().map(|r| r.area.max(0.0)).sum();
    for e in edges {
        let mid = curve_point(&e.curve, (e.from + e.to) / 2.0);
        e.outlines = base
            .outlines
            .iter()
            .filter(|o| {
                o.source_ids.iter().any(|id| e.shape_ids.contains(id))
                    && o.contact_curves
                        .iter()
                        .any(|c| dist_to_curve(mid, c) <= INK_EPS)
            })
            .map(|o| o.id.clone())
            .collect();
    }
    if relations {
        build_relations(&mut base, axes, cancel)?;
    }
    Ok(base)
}
fn contains_loop(p: Point, l: &Loop, edges: &[RegionEdge]) -> bool {
    let mut crossings = 0;
    for h in &l.half {
        let e = &edges[h >> 1];
        if let Curve::Circle { c, r } = e.curve {
            let y = p.y - c.y;
            if y.abs() >= r {
                continue;
            }
            let dx = crate::math::sqrt(r * r - y * y);
            for x in [c.x - dx, c.x + dx] {
                let t = ((crate::math::atan2(y, x - c.x) / TAU) % 1.0 + 1.0) % 1.0;
                if x > p.x && t >= e.from && t < e.to {
                    crossings += 1;
                }
            }
        } else if (e.a.y > p.y) != (e.b.y > p.y)
            && p.x < (e.b.x - e.a.x) * (p.y - e.a.y) / (e.b.y - e.a.y) + e.a.x
        {
            crossings += 1;
        }
    }
    crossings % 2 == 1
}

mod relations;
use relations::build_relations;
pub use relations::region_rotations;
