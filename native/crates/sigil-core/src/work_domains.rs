//! Closed physical contours and processing domains, independent of rewards.
//! Source: geometry/work-domains.ts. Callers share the already solved faces.
use crate::{
    contour::{GeometryWork, INK_EPS, contour, covered_checked, same_contour_checked},
    document::SigilDoc,
    features::Features,
    geometry::{Curve, Point},
    ink::shape_paths,
    math::{cos, dist, js_max, js_round, sin},
    ordering::number_string,
    regions::RegionGeometry,
};
use serde::{Deserialize, Serialize};
use std::{
    cmp::Ordering,
    collections::{BTreeMap, BTreeSet},
    f64::consts::{PI, TAU},
    sync::atomic::AtomicBool,
};
pub const DOMAIN_OUTLINE_LIMIT: usize = 64;
pub const DOMAIN_EDGE_LIMIT: usize = 6000;
pub const DOMAIN_FACE_LIMIT: usize = 1024;
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorkCircle {
    pub center: Point,
    pub radius: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorkOutline {
    pub id: String,
    pub curves: Vec<Curve>,
    pub points: Vec<Point>,
    pub center: Point,
    pub radius: f64,
    pub size: f64,
    pub area: f64,
    pub sources: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub circle: Option<WorkCircle>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorkDomain {
    pub g: RegionGeometry,
    pub os: Vec<WorkOutline>,
    pub inside: Vec<Vec<usize>>,
    pub directions: Vec<Vec<f64>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Interweave {
    pub i: usize,
    pub j: usize,
    pub speed: f64,
    #[serde(rename = "yield")]
    pub yield_gain: f64,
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
fn register(
    out: &mut Vec<WorkOutline>,
    outline: WorkOutline,
    work: &mut GeometryWork<'_>,
) -> Result<(), String> {
    for old in out.iter_mut() {
        if same_contour_checked(
            &contour(&old.curves),
            &contour(&outline.curves),
            INK_EPS,
            work,
        )? {
            old.sources = unique(old.sources.iter().chain(&outline.sources).cloned());
            return Ok(());
        }
    }
    out.push(outline);
    Ok(())
}
fn polygon_area(ps: &[Point]) -> f64 {
    ps.iter()
        .enumerate()
        .map(|(i, p)| {
            let q = ps[(i + 1) % ps.len()];
            (p.x * q.y - p.y * q.x) / 2.0
        })
        .sum()
}
pub fn contains(outline: &WorkOutline, p: Point) -> bool {
    if let Some(c) = &outline.circle {
        return dist(p, c.center) < c.radius - INK_EPS;
    }
    let ps = &outline.points;
    if ps.is_empty() {
        return false;
    }
    let mut inside = false;
    let mut j = ps.len() - 1;
    for (i, a) in ps.iter().enumerate() {
        let b = ps[j];
        if (a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x {
            inside = !inside;
        }
        j = i;
    }
    inside
}
pub fn outlines_for(
    doc: &SigilDoc,
    active: &BTreeSet<String>,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<WorkOutline>, String> {
    work.step()?;
    let mut outlines = Vec::new();
    let mut segments = Vec::<(Curve, String)>::new();
    for shape in &doc.shapes {
        work.step()?;
        if !active.contains(&shape.id) {
            continue;
        }
        for path in shape_paths(shape)? {
            work.step()?;
            match path.curve {
                Curve::Circle { c, r } => {
                    let points = (0..192)
                        .map(|i| Point {
                            x: c.x + r * cos(TAU * i as f64 / 192.0),
                            y: c.y + r * sin(TAU * i as f64 / 192.0),
                        })
                        .collect();
                    register(
                        &mut outlines,
                        WorkOutline {
                            id: String::new(),
                            curves: vec![Curve::Circle { c, r }],
                            points,
                            center: c,
                            radius: r,
                            size: r,
                            area: PI * r * r,
                            sources: vec![shape.id.clone()],
                            circle: Some(WorkCircle {
                                center: c,
                                radius: r,
                            }),
                        },
                        work,
                    )?;
                }
                Curve::Segment { .. } => {
                    let mut duplicate = false;
                    for (c, _) in &segments {
                        if same_contour_checked(
                            &contour(std::slice::from_ref(c)),
                            &contour(std::slice::from_ref(&path.curve)),
                            INK_EPS,
                            work,
                        )? {
                            duplicate = true;
                            break;
                        }
                    }
                    if !duplicate {
                        segments.push((path.curve, shape.id.clone()));
                    }
                }
                Curve::Ray { .. } => {}
            }
        }
    }
    let mut nodes = Vec::<Point>::new();
    let mut incident = Vec::<Vec<usize>>::new();
    let mut ends = Vec::<[usize; 2]>::new();
    for (i, (curve, _)) in segments.iter().enumerate() {
        let Curve::Segment { a, b } = *curve else {
            unreachable!()
        };
        let mut pair = [0, 0];
        for (k, p) in [a, b].iter().enumerate() {
            let mut index = None;
            for (j, q) in nodes.iter().enumerate() {
                work.step()?;
                if dist(*p, *q) <= INK_EPS {
                    index = Some(j);
                    break;
                }
            }
            let n = index.unwrap_or_else(|| {
                let n = nodes.len();
                nodes.push(*p);
                incident.push(vec![]);
                n
            });
            incident[n].push(i);
            pair[k] = n;
        }
        ends.push(pair);
    }
    let mut visited = BTreeSet::<usize>::new();
    for start in 0..segments.len() {
        work.step()?;
        if visited.contains(&start) {
            continue;
        }
        let mut component = Vec::new();
        let mut queue = vec![start];
        let mut seen = BTreeSet::new();
        while let Some(e) = queue.pop() {
            work.step()?;
            if !seen.insert(e) {
                continue;
            }
            component.push(e);
            for n in ends[e] {
                queue.extend(&incident[n]);
            }
        }
        visited.extend(component.iter().copied());
        if component
            .iter()
            .any(|e| ends[*e].iter().any(|n| incident[*n].len() != 2))
        {
            continue;
        }
        let mut curves = Vec::new();
        let mut sources = Vec::new();
        let mut points = Vec::new();
        let mut e = start;
        let mut n = ends[e][0];
        let first = n;
        loop {
            work.step()?;
            let next = if ends[e][0] == n {
                ends[e][1]
            } else {
                ends[e][0]
            };
            points.push(nodes[n]);
            curves.push(Curve::Segment {
                a: nodes[n],
                b: nodes[next],
            });
            sources.push(segments[e].1.clone());
            n = next;
            e = *incident[n].iter().find(|i| **i != e).expect("degree two");
            if n == first || curves.len() > component.len() {
                break;
            }
        }
        if n != first || curves.len() != component.len() {
            continue;
        }
        let signed = polygon_area(&points);
        if signed.abs() < 1e-9 {
            continue;
        }
        let mut simple = true;
        for (i, a) in curves.iter().enumerate() {
            for (j, b) in curves.iter().enumerate().skip(i + 2) {
                work.step()?;
                if i == 0 && j == curves.len() - 1 {
                    continue;
                }
                let (Curve::Segment { a: aa, b: ab }, Curve::Segment { a: ba, b: bb }) = (a, b)
                else {
                    unreachable!()
                };
                let dx = ab.x - aa.x;
                let dy = ab.y - aa.y;
                let ex = bb.x - ba.x;
                let ey = bb.y - ba.y;
                let det = dx * ey - dy * ex;
                if det.abs() < 1e-12 {
                    continue;
                }
                let x = ba.x - aa.x;
                let y = ba.y - aa.y;
                let t = (x * ey - y * ex) / det;
                let u = (x * dy - y * dx) / det;
                if t > 1e-7 && t < 1.0 - 1e-7 && u > 1e-7 && u < 1.0 - 1e-7 {
                    simple = false;
                }
            }
        }
        if !simple {
            continue;
        }
        if signed <= 0.0 {
            curves.reverse();
            for c in &mut curves {
                if let Curve::Segment { a, b } = c {
                    std::mem::swap(a, b);
                }
            }
        }
        let ps = curves
            .iter()
            .map(|c| match c {
                Curve::Segment { a, .. } => *a,
                _ => unreachable!(),
            })
            .collect::<Vec<_>>();
        let area = signed.abs();
        let (mut x, mut y) = (0.0, 0.0);
        for curve in &curves {
            let Curve::Segment { a, b } = curve else {
                unreachable!()
            };
            let cross = a.x * b.y - a.y * b.x;
            x += (a.x + b.x) * cross;
            y += (a.y + b.y) * cross;
        }
        let center = Point {
            x: x / (6.0 * area),
            y: y / (6.0 * area),
        };
        let radius = ps
            .iter()
            .map(|p| dist(*p, center))
            .fold(f64::NEG_INFINITY, js_max);
        register(
            &mut outlines,
            WorkOutline {
                id: String::new(),
                curves,
                points: ps,
                center,
                radius,
                size: (area / PI).sqrt(),
                area,
                sources: unique(sources),
                circle: None,
            },
            work,
        )?;
    }
    let cmp = |a: f64, b: f64| a.partial_cmp(&b).unwrap_or(Ordering::Equal);
    outlines.sort_by(|a, b| {
        cmp(a.center.x, b.center.x)
            .then_with(|| cmp(a.center.y, b.center.y))
            .then_with(|| cmp(a.area, b.area))
            .then_with(|| cmp(a.radius, b.radius))
    });
    for (i, o) in outlines.iter_mut().enumerate() {
        o.id = format!("work-outline:{i}");
    }
    Ok(outlines)
}
pub fn work_contours(
    f: &Features,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<WorkOutline>, String> {
    let shapes = f
        .paint_order
        .iter()
        .filter_map(|id| f.paint.get(id))
        .cloned()
        .collect();
    let doc = SigilDoc {
        shapes,
        next_seq: 1,
        ..Default::default()
    };
    let active = f
        .active_shapes()
        .flat_map(|s| {
            f.aliases
                .get(&s.id)
                .cloned()
                .unwrap_or_else(|| vec![s.id.clone()])
        })
        .collect();
    outlines_for(&doc, &active, work)
}
pub fn domain_geometry(
    native: &RegionGeometry,
    outlines: Vec<WorkOutline>,
    work: &mut GeometryWork<'_>,
) -> Result<WorkDomain, String> {
    work.step()?;
    if native.warning.is_some()
        || native.edges.len() > DOMAIN_EDGE_LIMIT
        || native.regions.len() > DOMAIN_FACE_LIMIT
        || outlines.len() > DOMAIN_OUTLINE_LIMIT
    {
        let mut g = native.clone();
        g.edges.clear();
        g.regions.clear();
        g.relations.clear();
        g.area = 0.0;
        g.warning = Some("limit".into());
        return Ok(WorkDomain {
            g,
            os: vec![],
            inside: vec![],
            directions: vec![],
        });
    }
    let mut directions = Vec::new();
    for e in &native.edges {
        let mut row = Vec::new();
        for o in &outlines {
            work.step()?;
            let piece = if matches!(e.curve, Curve::Circle { .. }) {
                e.curve.clone()
            } else {
                Curve::Segment { a: e.a, b: e.b }
            };
            if !covered_checked(&piece, &o.curves, INK_EPS, work)? {
                row.push(0.0);
                continue;
            }
            if o.circle.is_some() {
                row.push(1.0);
                continue;
            }
            let mut direction = 0.0;
            for c in &o.curves {
                if covered_checked(
                    &Curve::Segment { a: e.a, b: e.b },
                    std::slice::from_ref(c),
                    INK_EPS,
                    work,
                )? {
                    if let Curve::Segment { a, b } = c {
                        let value = (b.x - a.x) * (e.b.x - e.a.x) + (b.y - a.y) * (e.b.y - e.a.y);
                        direction = if value == 0.0 { value } else { value.signum() };
                    }
                    break;
                }
            }
            row.push(direction);
        }
        directions.push(row);
    }
    let mut g = native.clone();
    for (i, e) in g.edges.iter_mut().enumerate() {
        e.outlines = outlines
            .iter()
            .enumerate()
            .filter(|(k, _)| directions[i][*k] != 0.0 && !directions[i][*k].is_nan())
            .map(|(_, o)| o.id.clone())
            .collect();
    }
    let mut inside = Vec::new();
    for r in &g.regions {
        let mut ids = Vec::new();
        for (i, o) in outlines.iter().enumerate() {
            work.step()?;
            let boundary = r
                .edges
                .iter()
                .filter(|e| {
                    directions[**e][i] != 0.0
                        && !directions[**e][i].is_nan()
                        && g.edges[**e].left != g.edges[**e].right
                })
                .copied()
                .collect::<Vec<_>>();
            let yes = if boundary.is_empty() {
                contains(o, r.probe)
            } else {
                boundary.iter().any(|e|if directions[*e][i]>0.0{g.edges[*e].left}else{g.edges[*e].right}==Some(r.id))
            };
            if yes {
                ids.push(i);
            }
        }
        inside.push(ids);
    }
    Ok(WorkDomain {
        g,
        os: outlines,
        inside,
        directions,
    })
}
pub fn needs_faces(contours: &[WorkOutline], work: &mut GeometryWork<'_>) -> Result<bool, String> {
    work.step()?;
    if contours.len() < 2 || contours.len() > DOMAIN_OUTLINE_LIMIT {
        return Ok(false);
    }
    if contours.iter().all(|o| o.circle.is_some()) {
        for (i, a) in contours.iter().enumerate() {
            for b in &contours[i + 1..] {
                work.step()?;
                let d = dist(a.center, b.center);
                if d > (a.radius - b.radius).abs() + INK_EPS && d < a.radius + b.radius - INK_EPS {
                    return Ok(true);
                }
            }
        }
        return Ok(false);
    }
    Ok(true)
}
fn crossings(
    domain: &WorkDomain,
    outline_edges: &[Vec<usize>],
    i: usize,
    j: usize,
    work: &mut GeometryWork<'_>,
) -> Result<f64, String> {
    let aa = &domain.os[i];
    let bb = &domain.os[j];
    if aa.circle.is_some() && bb.circle.is_some() {
        let d = dist(aa.center, bb.center);
        let cosine =
            (aa.radius * aa.radius + bb.radius * bb.radius - d * d) / (2.0 * aa.radius * bb.radius);
        return Ok(js_max(0.0, 1.0 - cosine * cosine).sqrt());
    }
    let mut vertices = Vec::<BTreeMap<usize, Vec<Point>>>::new();
    let mut lookup = BTreeMap::<String, usize>::new();
    for index in unique(outline_edges[i].iter().chain(&outline_edges[j]).copied()) {
        let e = &domain.g.edges[index];
        for p in [e.a, e.b] {
            work.step()?;
            let key = format!(
                "{},{}",
                number_string(js_round(p.x / INK_EPS)),
                number_string(js_round(p.y / INK_EPS))
            );
            let index = *lookup.entry(key).or_insert_with(|| {
                let index = vertices.len();
                vertices.push(BTreeMap::new());
                index
            });
            let dir = if let Curve::Circle { c, r } = e.curve {
                Point {
                    x: -(p.y - c.y) / r,
                    y: (p.x - c.x) / r,
                }
            } else {
                Point {
                    x: (e.b.x - e.a.x) / e.length,
                    y: (e.b.y - e.a.y) / e.length,
                }
            };
            for id in [i, j] {
                if e.outlines.contains(&domain.os[id].id) {
                    vertices[index].entry(id).or_default().push(dir);
                }
            }
        }
    }
    let mut values = Vec::new();
    for v in vertices {
        if let Some((a, b)) = v.get(&i).zip(v.get(&j)) {
            let mut sum = 0.0;
            let mut n = 0;
            for a in a {
                for b in b {
                    work.step()?;
                    sum += (a.x * b.y - a.y * b.x).abs();
                    n += 1;
                }
            }
            values.push(sum / n as f64);
        }
    }
    Ok(if values.is_empty() {
        0.0
    } else {
        values.iter().sum::<f64>() / values.len() as f64
    })
}
pub fn interweaves(domain: &WorkDomain, cancel: &AtomicBool) -> Result<Vec<Interweave>, String> {
    let mut work = GeometryWork::new(Some(cancel), 100_000_000);
    if !needs_faces(&domain.os, &mut work)? || domain.g.warning.is_some() {
        return Ok(vec![]);
    }
    let area = |test: &dyn Fn(&[usize]) -> bool| {
        domain
            .g
            .regions
            .iter()
            .map(|r| {
                if test(&domain.inside[r.id]) {
                    r.area
                } else {
                    0.0
                }
            })
            .sum::<f64>()
    };
    let totals = (0..domain.os.len())
        .map(|i| area(&|ids| ids.contains(&i)))
        .collect::<Vec<_>>();
    let outline_edges = domain
        .os
        .iter()
        .map(|o| {
            domain
                .g
                .edges
                .iter()
                .enumerate()
                .filter(|(_, e)| e.outlines.contains(&o.id))
                .map(|(i, _)| i)
                .collect::<Vec<_>>()
        })
        .collect::<Vec<_>>();
    let mut pairs = Vec::new();
    for i in 0..domain.os.len() {
        for j in i + 1..domain.os.len() {
            work.step()?;
            let common = area(&|ids| ids.contains(&i) && ids.contains(&j));
            let a = totals[i] - common;
            let b = totals[j] - common;
            if crate::math::js_min(common, crate::math::js_min(a, b)) < 1e-7 {
                continue;
            }
            let angle = crossings(domain, &outline_edges, i, j, &mut work)?;
            if angle < 1e-7 {
                continue;
            }
            let u = common / crate::math::js_min(totals[i], totals[j]);
            let v = (angle * 4.0 * a * b / (a + b).powi(2)).sqrt();
            pairs.push(Interweave {
                i,
                j,
                speed: 4.0 * u * (1.0 - u) * v,
                yield_gain: (1.0 - u).powi(2) * v,
            });
        }
    }
    Ok(pairs)
}
