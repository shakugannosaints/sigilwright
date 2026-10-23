use super::*;

fn relation(
    kind: RelationKind,
    strength: f64,
    area: f64,
    outlines: Vec<String>,
    regions: Vec<usize>,
    edges: Vec<usize>,
    sides: [Vec<usize>; 2],
) -> GeometryRelation {
    GeometryRelation {
        kind,
        strength,
        area,
        outlines,
        regions,
        edges,
        sides,
        mapping: None,
        orbit: None,
        orbit_steps: None,
        orbit_period: None,
        contact: None,
        closed: None,
    }
}
fn mapping(center: Point, angle: f64) -> RelationMapping {
    RelationMapping {
        center,
        angle,
        scale: None,
        target: None,
        mirror: None,
    }
}
fn outline_area(o: &BoundaryEntity) -> f64 {
    if o.geom.family == "circle" {
        PI * o.geom.radius.unwrap_or(0.0).powi(2)
    } else {
        o.geom
            .vertices
            .iter()
            .enumerate()
            .map(|(i, p)| cross(*p, o.geom.vertices[(i + 1) % o.geom.vertices.len()]))
            .sum::<f64>()
            .abs()
            / 2.0
    }
}
fn edge_regions(g: &RegionGeometry, es: &[usize]) -> Vec<usize> {
    unique(
        es.iter()
            .flat_map(|i| [g.edges[*i].left, g.edges[*i].right].into_iter().flatten()),
    )
}
fn transform(p: Point, center: Point, angle: f64, mirror: bool) -> Point {
    let x = p.x - center.x;
    let y = p.y - center.y;
    let a = if mirror { angle * 2.0 } else { angle };
    Point {
        x: center.x
            + x * crate::math::cos(a)
            + y * crate::math::sin(a) * if mirror { 1.0 } else { -1.0 },
        y: center.y
            + x * crate::math::sin(a)
            + y * crate::math::cos(a) * if mirror { -1.0 } else { 1.0 },
    }
}
fn transform_curve(c: &Curve, center: Point, angle: f64, mirror: bool) -> Curve {
    match *c {
        Curve::Circle { c, r } => Curve::Circle {
            c: transform(c, center, angle, mirror),
            r,
        },
        Curve::Segment { a, b } => Curve::Segment {
            a: transform(a, center, angle, mirror),
            b: transform(b, center, angle, mirror),
        },
        _ => c.clone(),
    }
}
fn centers(g: &RegionGeometry, indices: &[usize]) -> Vec<Point> {
    let mut values = vec![Point::default()];
    let mut seen = BTreeMap::from([(key(Point::default()), 0usize)]);
    for i in indices {
        if let Some(c) = g.outlines[*i].geom.center {
            let k = key(c);
            if let Some(index) = seen.get(&k) {
                values[*index] = c;
            } else {
                seen.insert(k, values.len());
                values.push(c);
            }
        }
    }
    values
}
fn normalized(ranges: &[[f64; 2]], tol: f64, period: f64, trim: bool) -> Vec<[f64; 2]> {
    let mut pieces = Vec::new();
    for [a, b] in ranges {
        let size = b - a;
        if size >= period - tol {
            return vec![[0.0, period]];
        }
        let start = ((a % period) + period) % period;
        if start + size <= period {
            pieces.push([start, start + size]);
        } else {
            pieces.push([start, period]);
            pieces.push([0.0, start + size - period]);
        }
    }
    pieces.sort_by(|a, b| a[0].total_cmp(&b[0]));
    let mut out = Vec::<[f64; 2]>::new();
    for [mut a, mut b] in pieces {
        if trim {
            if a < tol {
                a = 0.0;
            }
            if period - b < tol {
                b = period;
            }
            if b - a <= tol {
                continue;
            }
        }
        if let Some(last) = out.last_mut().filter(|last| a <= last[1] + tol) {
            last[1] = last[1].max(b);
        } else {
            out.push([a, b]);
        }
    }
    out
}
#[derive(Clone)]
struct CircleRanges {
    c: Point,
    r: f64,
    ranges: Vec<[f64; 2]>,
}
#[derive(Clone, Default)]
struct LocalInk {
    lines: Vec<Curve>,
    circles: Vec<CircleRanges>,
}
fn local_ink(
    g: &RegionGeometry,
    o: &BoundaryEntity,
    work: &mut crate::contour::GeometryWork<'_>,
) -> Result<LocalInk, String> {
    let mut ink = LocalInk::default();
    let mut lookup = BTreeMap::new();
    for e in &g.edges {
        work.step()?;
        if !outline_contains(o, curve_point(&e.curve, (e.from + e.to) / 2.0)) {
            continue;
        }
        if let Curve::Circle { c, r } = e.curve {
            let k = circle_key(c, r);
            let i = *lookup.entry(k).or_insert_with(|| {
                let i = ink.circles.len();
                ink.circles.push(CircleRanges {
                    c,
                    r,
                    ranges: vec![],
                });
                i
            });
            ink.circles[i].ranges.push([e.from * TAU, e.to * TAU]);
        } else {
            ink.lines.push(Curve::Segment { a: e.a, b: e.b });
        }
    }
    Ok(ink)
}
fn ranges_match(a: &[[f64; 2]], b: &[[f64; 2]], tol: f64) -> bool {
    a.len() == b.len()
        && a.iter()
            .zip(b)
            .all(|(a, b)| (a[0] - b[0]).abs() <= tol && (a[1] - b[1]).abs() <= tol)
}
fn corresponding(
    la: &LocalInk,
    lb: &LocalInk,
    center: Point,
    angle: f64,
    mirror: bool,
    work: &mut crate::contour::GeometryWork<'_>,
) -> Result<bool, String> {
    if (!la.lines.is_empty() || !lb.lines.is_empty())
        && !crate::contour::same_contour_checked(
            &contour(
                &la.lines
                    .iter()
                    .map(|c| transform_curve(c, center, angle, mirror))
                    .collect::<Vec<_>>(),
            ),
            &contour(&lb.lines),
            INK_EPS * 2.0,
            work,
        )?
    {
        return Ok(false);
    }
    if la.circles.len() != lb.circles.len() {
        return Ok(false);
    }
    for c in &la.circles {
        work.step()?;
        let target = transform(c.c, center, angle, mirror);
        let Some(other) = lb
            .circles
            .iter()
            .find(|x| dist(x.c, target) + (x.r - c.r).abs() <= INK_EPS * 2.0)
        else {
            return Ok(false);
        };
        let tol = INK_EPS * 2.0 / c.r;
        let ranges = c
            .ranges
            .iter()
            .map(|[a, b]| {
                if mirror {
                    [2.0 * angle - b, 2.0 * angle - a]
                } else {
                    [a + angle, b + angle]
                }
            })
            .collect::<Vec<_>>();
        if !ranges_match(
            &normalized(&ranges, tol, TAU, false),
            &normalized(&other.ranges, tol, TAU, false),
            tol,
        ) {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Necessary center candidates retain the source's first exact match policy.
/// Local ink is prepared only after transformed full outlines match.
struct CorrespondenceSearch<'a> {
    g: &'a RegionGeometry,
    grid: BTreeMap<(u64, u64), Vec<usize>>,
    local: Vec<Option<LocalInk>>,
    work: crate::contour::GeometryWork<'a>,
}
impl<'a> CorrespondenceSearch<'a> {
    fn new(g: &'a RegionGeometry, indices: &[usize], cancel: &'a AtomicBool) -> Self {
        let mut grid = BTreeMap::<(u64, u64), Vec<usize>>::new();
        for &i in indices {
            if let Some(p) = g.outlines[i].geom.center {
                let x = (p.x / (INK_EPS * 4.0)).floor();
                let y = (p.y / (INK_EPS * 4.0)).floor();
                grid.entry(crate::contour::cell_key(x, y))
                    .or_default()
                    .push(i);
            }
        }
        Self {
            g,
            grid,
            local: vec![None; g.outlines.len()],
            work: crate::contour::GeometryWork::new(Some(cancel), 100_000_000),
        }
    }
    fn find(
        &mut self,
        a: usize,
        center: Point,
        angle: f64,
        mirror: bool,
    ) -> Result<Option<usize>, String> {
        self.work.step()?;
        let Some(ac) = self.g.outlines[a].geom.center else {
            return Ok(None);
        };
        let target = transform(ac, center, angle, mirror);
        let x = (target.x / (INK_EPS * 4.0)).floor();
        let y = (target.y / (INK_EPS * 4.0)).floor();
        let mut candidates = Vec::<usize>::new();
        for dx in -1..=1 {
            for dy in -1..=1 {
                if let Some(ids) = self.grid.get(&crate::contour::cell_key(
                    x + f64::from(dx),
                    y + f64::from(dy),
                )) {
                    candidates.extend(ids.iter().copied());
                }
            }
        }
        candidates.sort();
        candidates.dedup();
        for b in candidates {
            self.work.step()?;
            if b == a {
                continue;
            }
            let source = &self.g.outlines[a];
            let other = &self.g.outlines[b];
            if other
                .geom
                .center
                .is_none_or(|c| dist(c, target) > INK_EPS * 2.0)
            {
                continue;
            }
            let transformed = source
                .contact_curves
                .iter()
                .map(|c| transform_curve(c, center, angle, mirror))
                .collect::<Vec<_>>();
            if !crate::contour::same_contour_checked(
                &contour(&transformed),
                &contour(&other.contact_curves),
                INK_EPS * 2.0,
                &mut self.work,
            )? {
                continue;
            }
            if self.local[a].is_none() {
                self.local[a] = Some(local_ink(self.g, source, &mut self.work)?);
            }
            if self.local[b].is_none() {
                self.local[b] = Some(local_ink(self.g, other, &mut self.work)?);
            }
            if corresponding(
                self.local[a].as_ref().expect("prepared"),
                self.local[b].as_ref().expect("prepared"),
                center,
                angle,
                mirror,
                &mut self.work,
            )? {
                return Ok(Some(b));
            }
        }
        Ok(None)
    }
}
pub(super) fn build_relations(
    g: &mut RegionGeometry,
    axes: &[f64],
    cancel: &AtomicBool,
) -> Result<(), String> {
    let indices = g
        .outlines
        .iter()
        .enumerate()
        .filter(|(_, o)| o.geom.star.is_none())
        .map(|(i, _)| i)
        .collect::<Vec<_>>();
    let oes = g
        .outlines
        .iter()
        .map(|o| {
            g.edges
                .iter()
                .enumerate()
                .filter(|(_, e)| e.outlines.contains(&o.id))
                .map(|(i, _)| i)
                .collect::<Vec<_>>()
        })
        .collect::<Vec<_>>();
    let mut result = Vec::new();
    let mut parents = BTreeMap::<usize, usize>::new();
    for &inner in &indices {
        cancelled(cancel)?;
        let ps = oes[inner]
            .iter()
            .flat_map(|i| edge_points(&g.edges[*i], false))
            .collect::<Vec<_>>();
        let mut candidates = indices
            .iter()
            .copied()
            .filter(|outer| {
                *outer != inner
                    && !ps.is_empty()
                    && ps.iter().all(|p| outline_contains(&g.outlines[*outer], *p))
                    && !g.outlines[*outer].contact_curves.iter().any(|a| {
                        g.outlines[inner]
                            .contact_curves
                            .iter()
                            .any(|b| !intersect(a, b, INK_EPS).is_empty())
                    })
            })
            .collect::<Vec<_>>();
        candidates.sort_by(|a, b| {
            outline_area(&g.outlines[*a]).total_cmp(&outline_area(&g.outlines[*b]))
        });
        let Some(&parent) = candidates.first() else {
            continue;
        };
        parents.insert(inner, parent);
        let es = unique(oes[inner].iter().chain(&oes[parent]).copied());
        let rs = g
            .regions
            .iter()
            .filter(|r| r.edges.iter().any(|e| es.contains(e)))
            .map(|r| r.id)
            .collect();
        let p = &g.outlines[parent];
        let i = &g.outlines[inner];
        let mut r = relation(
            RelationKind::Enclosure,
            1.0f64.min(2.0 * crate::math::sqrt(outline_area(i) / outline_area(p))),
            outline_area(i),
            vec![p.id.clone(), i.id.clone()],
            rs,
            es,
            [oes[parent].clone(), oes[inner].clone()],
        );
        let mut m = mapping(p.geom.center.unwrap_or_default(), 0.0);
        m.target = i.geom.center;
        m.scale = Some(i.geom.radius.unwrap_or(i.geom.size) / p.geom.radius.unwrap_or(p.geom.size));
        r.mapping = Some(m);
        result.push(r);
    }
    for r in &g.regions {
        if r.holes.len() != 1 || r.area <= 1e-10 {
            continue;
        }
        let complete = |ids: &[usize], o: usize| {
            let boundary = ids
                .iter()
                .filter(|i| g.edges[**i].left != g.edges[**i].right)
                .copied()
                .collect::<Vec<_>>();
            boundary.len() == oes[o].len() && boundary.iter().all(|i| oes[o].contains(i))
        };
        let outer = indices
            .iter()
            .copied()
            .find(|o| complete(&r.outer_edges, *o));
        let inner = indices
            .iter()
            .copied()
            .find(|o| complete(&r.hole_edges[0], *o));
        let Some((outer, inner)) = outer.zip(inner) else {
            continue;
        };
        if parents.get(&inner) != Some(&outer) {
            continue;
        }
        let o = &g.outlines[outer];
        let i = &g.outlines[inner];
        let centered = 1.0
            / (1.0
                + 8.0
                    * (dist(
                        i.geom.center.unwrap_or_default(),
                        o.geom.center.unwrap_or_default(),
                    ) / o.geom.size.max(INK_EPS))
                    .powi(2));
        let mut rel = relation(
            RelationKind::Annulus,
            2.0 * r.hole_area.min(r.area) / (r.hole_area + r.area) * centered,
            r.area,
            vec![o.id.clone(), i.id.clone()],
            vec![r.id],
            r.edges.clone(),
            [oes[outer].clone(), oes[inner].clone()],
        );
        let mut m = mapping(o.geom.center.unwrap_or_default(), 0.0);
        m.target = i.geom.center;
        m.scale = Some(i.geom.radius.unwrap_or(i.geom.size) / o.geom.radius.unwrap_or(o.geom.size));
        rel.mapping = Some(m);
        result.push(rel);
    }
    let mut shared = Vec::<([usize; 2], Vec<usize>)>::new();
    for (i, e) in g.edges.iter().enumerate() {
        if let Some((a, b)) = e.left.zip(e.right).filter(|(a, b)| a != b) {
            let k = [a.min(b), a.max(b)];
            if let Some((_, es)) = shared.iter_mut().find(|(key, _)| *key == k) {
                es.push(i);
            } else {
                shared.push((k, vec![i]));
            }
        }
    }
    for ([a, b], es) in shared {
        let ra = &g.regions[a];
        let rb = &g.regions[b];
        let length = es.iter().map(|i| g.edges[*i].length).sum::<f64>();
        result.push(relation(
            RelationKind::Shared,
            2.0 * length / ra.perimeter.max(rb.perimeter),
            ra.area.min(rb.area) * 2.0,
            unique(
                ra.edges
                    .iter()
                    .chain(&rb.edges)
                    .flat_map(|i| g.edges[*i].outlines.clone()),
            ),
            vec![a, b],
            es.clone(),
            [
                ra.edges
                    .iter()
                    .filter(|i| !es.contains(i))
                    .copied()
                    .collect(),
                rb.edges
                    .iter()
                    .filter(|i| !es.contains(i))
                    .copied()
                    .collect(),
            ],
        ));
    }
    let pair_key = |a: &str, b: &str| {
        let mut ids = [a, b];
        ids.sort_by(|a, b| utf16_compare(a, b));
        ids.join(":")
    };
    let mut tangencies = BTreeSet::new();
    for (at, &i) in indices.iter().enumerate() {
        cancelled(cancel)?;
        for &j in &indices[at + 1..] {
            let a = &g.outlines[i];
            let b = &g.outlines[j];
            if a.geom.family != "circle" || b.geom.family != "circle" {
                continue;
            }
            let analytic = |o: &BoundaryEntity| {
                o.contact_curves.iter().any(|c|matches!(c,Curve::Circle{c,r} if dist(*c,o.geom.center.unwrap_or_default())+(r-o.geom.radius.unwrap_or(0.0)).abs()<=INK_EPS))
            };
            if !analytic(a) || !analytic(b) {
                continue;
            }
            let ac = a.geom.center.unwrap_or_default();
            let bc = b.geom.center.unwrap_or_default();
            let ra = a.geom.radius.unwrap_or(0.0);
            let rb = b.geom.radius.unwrap_or(0.0);
            let d = dist(ac, bc);
            if (d - ra - rb).abs() > INK_EPS
                && (d <= INK_EPS || (d - (ra - rb).abs()).abs() > INK_EPS)
            {
                continue;
            }
            let sign = if (d - ra - rb).abs() <= INK_EPS || ra >= rb {
                1.0
            } else {
                -1.0
            };
            tangencies.insert(pair_key(&a.id, &b.id));
            let es = unique(oes[i].iter().chain(&oes[j]).copied());
            let mut rel = relation(
                RelationKind::Tangent,
                0.2,
                outline_area(a).min(outline_area(b)),
                vec![a.id.clone(), b.id.clone()],
                edge_regions(g, &es),
                es,
                [oes[i].clone(), oes[j].clone()],
            );
            rel.contact = Some(Point {
                x: ac.x + (bc.x - ac.x) * sign * ra / d,
                y: ac.y + (bc.y - ac.y) * sign * ra / d,
            });
            result.push(rel);
        }
    }
    for r in &g.regions {
        let ids = unique(r.edges.iter().flat_map(|i| g.edges[*i].outlines.clone()));
        if ids.len() < 3
            || !ids.iter().all(|id| {
                ids.iter()
                    .filter(|other| tangencies.contains(&pair_key(id, other)))
                    .count()
                    >= 2
            })
        {
            continue;
        }
        let sum = ids
            .iter()
            .map(|id| {
                outline_area(
                    g.outlines
                        .iter()
                        .find(|o| o.id == *id)
                        .expect("edge outline"),
                )
            })
            .sum::<f64>();
        let mut rel = relation(
            RelationKind::Tangent,
            1.0f64.min(r.area / (0.1 * sum)),
            r.area,
            ids,
            vec![r.id],
            r.edges.clone(),
            [
                r.edges.iter().step_by(2).copied().collect(),
                r.edges.iter().skip(1).step_by(2).copied().collect(),
            ],
        );
        rel.closed = Some(true);
        result.push(rel);
    }
    let mut search = CorrespondenceSearch::new(g, &indices, cancel);
    let mut used = BTreeSet::new();
    for center in centers(g, &indices) {
        for &a in &indices {
            cancelled(cancel)?;
            let Some(ac) = g.outlines[a].geom.center else {
                continue;
            };
            if dist(ac, center) <= INK_EPS {
                continue;
            }
            if let Some(b) = search.find(a, center, PI, false)? {
                let mut ids = vec![g.outlines[a].id.clone(), g.outlines[b].id.clone()];
                ids.sort_by(|a, b| utf16_compare(a, b));
                if used.insert(format!("o:{}", ids.join(":"))) {
                    let es = unique(oes[a].iter().chain(&oes[b]).copied());
                    let mut r = relation(
                        RelationKind::Opposition,
                        1.0,
                        2.0 * outline_area(&g.outlines[a]).min(outline_area(&g.outlines[b])),
                        ids,
                        edge_regions(g, &es),
                        es,
                        [oes[a].clone(), oes[b].clone()],
                    );
                    r.mapping = Some(mapping(center, PI));
                    result.push(r);
                }
            }
            for n in (3..=12.min(indices.len())).rev() {
                let mut orbit = vec![a];
                for i in 1..n {
                    if let Some(b) = search.find(a, center, TAU * i as f64 / n as f64, false)? {
                        orbit.push(b);
                    } else {
                        break;
                    }
                }
                if orbit.len() != n {
                    continue;
                }
                let mut ids = orbit
                    .iter()
                    .map(|i| g.outlines[*i].id.clone())
                    .collect::<Vec<_>>();
                ids.sort_by(|a, b| utf16_compare(a, b));
                if used.insert(format!("r:{}", ids.join(":"))) {
                    let es = unique(ids.iter().flat_map(|id| {
                        oes[g
                            .outlines
                            .iter()
                            .position(|o| o.id == *id)
                            .expect("orbit outline")]
                        .clone()
                    }));
                    let mut r = relation(
                        RelationKind::Rotation,
                        1.0 - 1.0 / n as f64,
                        orbit.iter().map(|i| outline_area(&g.outlines[*i])).sum(),
                        ids,
                        edge_regions(g, &es),
                        es,
                        [oes[a].clone(), oes[orbit[1]].clone()],
                    );
                    r.orbit = Some(orbit.iter().map(|i| oes[*i].clone()).collect());
                    r.mapping = Some(mapping(center, TAU / n as f64));
                    result.push(r);
                }
                break;
            }
        }
    }
    for &axis in axes {
        for &a in &indices {
            cancelled(cancel)?;
            let center = Point::default();
            let Some(b) = search.find(a, center, axis, true)? else {
                continue;
            };
            let mut ids = vec![g.outlines[a].id.clone(), g.outlines[b].id.clone()];
            ids.sort_by(|a, b| utf16_compare(a, b));
            if !used.insert(format!("o:{}", ids.join(":"))) {
                continue;
            }
            let es = unique(oes[a].iter().chain(&oes[b]).copied());
            let mut r = relation(
                RelationKind::Opposition,
                1.0,
                2.0 * outline_area(&g.outlines[a]).min(outline_area(&g.outlines[b])),
                ids,
                edge_regions(g, &es),
                es,
                [oes[a].clone(), oes[b].clone()],
            );
            let mut m = mapping(center, axis);
            m.mirror = Some(true);
            r.mapping = Some(m);
            result.push(r);
        }
    }
    g.relations = result;
    Ok(())
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RegionRotations {
    pub relations: Vec<GeometryRelation>,
    pub limited: bool,
}

/// Bounded-face correspondence is independent of whole-outline production.
pub fn region_rotations(
    g: &RegionGeometry,
    cancel: &AtomicBool,
) -> Result<RegionRotations, String> {
    let empty = || RegionRotations {
        relations: vec![],
        limited: false,
    };
    if g.warning.is_some() || g.regions.is_empty() {
        return Ok(empty());
    }
    let indices = (0..g.outlines.len()).collect::<Vec<_>>();
    let centers = centers(g, &indices);
    let traces = g
        .regions
        .iter()
        .map(|r| {
            let mut trace = LocalInk::default();
            let mut lookup = BTreeMap::new();
            for id in &r.edges {
                let e = &g.edges[*id];
                if e.left == e.right {
                    continue;
                }
                if let Curve::Circle { c, r } = e.curve {
                    let k = circle_key(c, r);
                    let i = *lookup.entry(k).or_insert_with(|| {
                        let i = trace.circles.len();
                        trace.circles.push(CircleRanges {
                            c,
                            r,
                            ranges: vec![],
                        });
                        i
                    });
                    trace.circles[i].ranges.push([e.from, e.to]);
                } else {
                    trace.lines.push(Curve::Segment { a: e.a, b: e.b });
                }
            }
            for c in &mut trace.circles {
                c.ranges = normalized(&c.ranges, INK_EPS / c.r, 1.0, true);
            }
            trace
        })
        .collect::<Vec<_>>();
    let centroids = g
        .regions
        .iter()
        .map(|r| {
            let mut x = 0.0;
            let mut y = 0.0;
            for id in &r.edges {
                let e = &g.edges[*id];
                if e.left == e.right {
                    continue;
                }
                let sign = if e.left == Some(r.id) { 1.0 } else { -1.0 };
                if let Curve::Circle { c, r } = e.curve {
                    let fx = |t: f64| {
                        0.5 * r
                            * (c.x * c.x * crate::math::sin(t)
                                + 2.0 * c.x * r * (t / 2.0 + crate::math::sin(2.0 * t) / 4.0)
                                + r * r * (crate::math::sin(t) - crate::math::sin(t).powi(3) / 3.0))
                    };
                    let fy = |t: f64| {
                        0.5 * r
                            * (-(c.y * c.y) * crate::math::cos(t)
                                + 2.0 * c.y * r * (t / 2.0 - crate::math::sin(2.0 * t) / 4.0)
                                + r * r
                                    * (-crate::math::cos(t) + crate::math::cos(t).powi(3) / 3.0))
                    };
                    x += sign * (fx(e.to * TAU) - fx(e.from * TAU));
                    y += sign * (fy(e.to * TAU) - fy(e.from * TAU));
                } else {
                    let dx = e.b.x - e.a.x;
                    let dy = e.b.y - e.a.y;
                    x += sign * 0.5 * dy * (e.a.x * e.a.x + e.a.x * dx + dx * dx / 3.0);
                    y -= sign * 0.5 * dx * (e.a.y * e.a.y + e.a.y * dy + dy * dy / 3.0);
                }
            }
            Point {
                x: x / r.area.max(1e-20),
                y: y / r.area.max(1e-20),
            }
        })
        .collect::<Vec<_>>();
    let mut buckets = BTreeMap::<String, Vec<usize>>::new();
    for r in &g.regions {
        buckets
            .entry(num((r.area / (INK_EPS * 4.0)).floor()))
            .or_default()
            .push(r.id);
    }
    let work = std::cell::Cell::new(0usize);
    let corresponds = |a: usize, b: usize, center: Point, angle: f64| {
        let aa = &g.regions[a];
        let bb = &g.regions[b];
        if (aa.area - bb.area).abs() > INK_EPS * 4.0
            || (aa.perimeter - bb.perimeter).abs() > INK_EPS * 8.0
        {
            return false;
        }
        if dist(transform(centroids[a], center, angle, false), centroids[b])
            > INK_EPS * 2.0 + 1e-12 / aa.area.min(bb.area).max(1e-20)
        {
            return false;
        }
        work.set(work.get() + traces[a].lines.len() + traces[a].circles.len() + 1);
        if work.get() > REGION_INTERSECTION_LIMIT * 8 {
            return false;
        }
        let x = &traces[a];
        let y = &traces[b];
        if x.circles.len() != y.circles.len() {
            return false;
        }
        if (!x.lines.is_empty() || !y.lines.is_empty())
            && !same_contour(
                &contour(
                    &x.lines
                        .iter()
                        .map(|c| transform_curve(c, center, angle, false))
                        .collect::<Vec<_>>(),
                ),
                &contour(&y.lines),
                INK_EPS * 2.0,
            )
        {
            return false;
        }
        x.circles.iter().all(|c| {
            let p = transform(c.c, center, angle, false);
            let Some(other) = y
                .circles
                .iter()
                .find(|z| dist(z.c, p) + (z.r - c.r).abs() <= INK_EPS * 2.0)
            else {
                return false;
            };
            let tol = INK_EPS * 2.0 / c.r;
            let ranges = normalized(
                &c.ranges
                    .iter()
                    .map(|[a, b]| [a + angle / TAU, b + angle / TAU])
                    .collect::<Vec<_>>(),
                tol,
                1.0,
                true,
            );
            ranges_match(&ranges, &other.ranges, tol)
        })
    };
    let mut groups = Vec::<(String, GeometryRelation)>::new();
    for center in centers {
        for a in &g.regions {
            cancelled(cancel)?;
            let k = (a.area / (INK_EPS * 4.0)).floor();
            let candidates = [k - 1.0, k, k + 1.0]
                .iter()
                .flat_map(|k| buckets.get(&num(*k)).into_iter().flatten())
                .copied()
                .collect::<Vec<_>>();
            for n in (3..=12).rev() {
                let mut orbit = vec![a.id];
                let mut steps = vec![0];
                for step in 1..n {
                    if let Some(b) = candidates.iter().copied().find(|id| {
                        !orbit.contains(id)
                            && corresponds(a.id, *id, center, TAU * step as f64 / n as f64)
                    }) {
                        orbit.push(b);
                        steps.push(step);
                    }
                }
                if work.get() > REGION_INTERSECTION_LIMIT * 8 {
                    return Ok(RegionRotations {
                        relations: vec![],
                        limited: true,
                    });
                }
                if orbit.len() < 3 {
                    continue;
                }
                let mut sorted = orbit.clone();
                sorted.sort();
                let key = sorted
                    .iter()
                    .map(usize::to_string)
                    .collect::<Vec<_>>()
                    .join(":");
                let strength = (1.0 - 1.0 / n as f64) * orbit.len() as f64 / n as f64;
                let old = groups.iter().position(|(k, _)| *k == key);
                if old.is_some_and(|i| groups[i].1.strength >= strength) {
                    continue;
                }
                let es = unique(orbit.iter().flat_map(|id| g.regions[*id].edges.clone()));
                let mut r = relation(
                    RelationKind::Rotation,
                    strength,
                    orbit.iter().map(|id| g.regions[*id].area).sum(),
                    vec![],
                    orbit.clone(),
                    es,
                    [
                        g.regions[orbit[0]].edges.clone(),
                        g.regions[orbit[1]].edges.clone(),
                    ],
                );
                r.orbit = Some(
                    orbit
                        .iter()
                        .map(|id| g.regions[*id].edges.clone())
                        .collect(),
                );
                r.mapping = Some(mapping(center, TAU / n as f64));
                if orbit.len() < n {
                    r.orbit_steps = Some(steps);
                    r.orbit_period = Some(n);
                }
                if let Some(i) = old {
                    groups[i].1 = r;
                } else {
                    groups.push((key, r));
                }
            }
        }
    }
    if work.get() > REGION_INTERSECTION_LIMIT * 8 {
        return Ok(RegionRotations {
            relations: vec![],
            limited: true,
        });
    }
    let relations = groups
        .iter()
        .enumerate()
        .filter(|(i, (_, r))| {
            !groups.iter().enumerate().any(|(j, (_, o))| {
                i != &j
                    && o.strength >= r.strength
                    && o.regions.len() > r.regions.len()
                    && r.regions.iter().all(|id| o.regions.contains(id))
            })
        })
        .map(|(_, (_, r))| r.clone())
        .collect();
    Ok(RegionRotations {
        relations,
        limited: false,
    })
}
