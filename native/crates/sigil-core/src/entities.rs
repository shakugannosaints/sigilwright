//! Authored objects and reconstructed physical boundaries retain separate IDs.
//! Port of geometry/entities.ts: provenance grants the same direct licences as
//! the source, while actual contact curves decide point membership.
use crate::{
    circular::{CircularPath, circular_paths_checked},
    contour::{
        ContourIndex, GeometryWork, INK_EPS, ShapeSource, contour, same_contour,
        same_contour_checked,
    },
    facts::{PolygonFacts, polygon_facts_checked},
    geometry::{Curve, Point, ShapeGeometry, StarInfo},
    intersections::{dist_to_curve, incidence_tolerance},
    math::{cross, dist, dot, len, mod_angle, sub},
    straight::{StraightSpan, closed_straight_paths_checked, span_sources, straight_spans_checked},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    f64::consts::{PI, TAU},
    sync::atomic::{AtomicBool, Ordering},
};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoundaryEntity {
    pub id: String,
    pub source_ids: Vec<String>,
    pub direct_ids: Vec<String>,
    pub geom: ShapeGeometry,
    pub contact_curves: Vec<Curve>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub polygon: Option<PolygonFacts>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoundaryStroke {
    #[serde(flatten)]
    pub span: StraightSpan,
    pub id: String,
    pub source_ids: Vec<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoundaryIndex {
    pub outlines: Vec<BoundaryEntity>,
    /// Ordered indices into outlines, preserving shared immutable identities.
    pub polygons: Vec<usize>,
    pub stars: Vec<usize>,
    pub by_id: BTreeMap<String, usize>,
    pub owners: BTreeMap<String, Vec<String>>,
    pub polygon_buckets: BTreeMap<String, Vec<usize>>,
    pub strokes: Vec<BoundaryStroke>,
    pub stroke_ids: BTreeMap<String, Vec<String>>,
    pub circular: Vec<CircularPath>,
}

fn extend_unique<T: PartialEq>(values: &mut Vec<T>, extra: impl IntoIterator<Item = T>) {
    for value in extra {
        if !values.contains(&value) {
            values.push(value);
        }
    }
}

fn star_geometry(
    g: &ShapeGeometry,
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<Option<ShapeGeometry>, String> {
    let mut vs = Vec::new();
    for (i, v) in g.vertices.iter().enumerate() {
        let mut duplicate = false;
        for p in &g.vertices[..i] {
            work.step()?;
            if dist(*v, *p) <= INK_EPS {
                duplicate = true;
                break;
            }
        }
        if duplicate {
            continue;
        }
        let mut interior = false;
        for (i, a) in g.vertices.iter().enumerate() {
            work.step()?;
            let b = g.vertices[(i + 1) % g.vertices.len()];
            let u = sub(*v, *a);
            let d = sub(b, *a);
            let length = len(d);
            if length > 0.0
                && dist(*v, *a) > INK_EPS
                && dist(*v, b) > INK_EPS
                && cross(u, d).abs() <= INK_EPS * length
                && dot(u, d) > 0.0
                && dot(u, d) < length * length
            {
                interior = true;
                break;
            }
        }
        if !interior {
            vs.push(*v);
        }
    }
    let n = vs.len();
    if n < 5 {
        return Ok(None);
    }
    let c = Point {
        x: vs.iter().map(|v| v.x).sum::<f64>() / n as f64,
        y: vs.iter().map(|v| v.y).sum::<f64>() / n as f64,
    };
    let r = dist(vs[0], c);
    if r <= tol || vs.iter().any(|v| (dist(*v, c) - r).abs() > tol) {
        return Ok(None);
    }
    let angle = |v: Point| mod_angle(crate::math::atan2(v.y - c.y, v.x - c.x), TAU);
    let mut ordered = vs;
    ordered.sort_by(|a, b| angle(*a).total_cmp(&angle(*b)));
    let angles: Vec<f64> = ordered.iter().map(|v| angle(*v)).collect();
    if angles.iter().enumerate().any(|(i, a)| {
        ((if i + 1 < n {
            angles[i + 1]
        } else {
            angles[0] + TAU
        }) - a
            - TAU / n as f64)
            .abs()
            * r
            > tol
    }) {
        return Ok(None);
    }
    for k in 2..n.div_ceil(2) {
        let curves: Vec<Curve> = ordered
            .iter()
            .enumerate()
            .map(|(i, a)| Curve::Segment {
                a: *a,
                b: ordered[(i + k) % n],
            })
            .collect();
        if !same_contour_checked(&contour(&g.curves), &contour(&curves), INK_EPS, work)? {
            continue;
        }
        let rin = r * crate::math::cos(PI * k as f64 / n as f64) / crate::math::cos(PI / n as f64);
        let rot = angles[0] + ((k + 1) % 2) as f64 * PI / n as f64;
        let inner = (0..n)
            .map(|i| Point {
                x: c.x + rin * crate::math::cos(rot + TAU * i as f64 / n as f64),
                y: c.y + rin * crate::math::sin(rot + TAU * i as f64 / n as f64),
            })
            .collect::<Vec<_>>();
        let mut out = g.clone();
        out.family = "star".into();
        out.center = Some(c);
        out.radius = Some(r);
        out.vertices = ordered;
        out.star_inner = Some(inner.clone());
        out.star = Some(StarInfo { n, k, inner });
        return Ok(Some(out));
    }
    Ok(None)
}

struct Builder<'a> {
    tol: f64,
    source_names: &'a BTreeSet<String>,
    synthetic: usize,
    outlines: Vec<BoundaryEntity>,
    ink: ContourIndex,
}
impl Builder<'_> {
    fn add(
        &mut self,
        g: ShapeGeometry,
        source_ids: Vec<String>,
        direct_ids: Vec<String>,
        contact: Option<Vec<Curve>>,
        work: &mut GeometryWork<'_>,
    ) -> Result<(), String> {
        work.step()?;
        let polygon = polygon_facts_checked(&g, self.tol, work)?;
        let star = if polygon.is_none() {
            star_geometry(&g, self.tol, work)?
        } else {
            None
        };
        if polygon.is_none() && star.is_none() && g.family != "circle" {
            return Ok(());
        }
        let contact_curves = contact.unwrap_or_else(|| g.curves.clone());
        let geom = star.unwrap_or(g);
        let ink = contour(&geom.curves);
        if let Some(index) = self.ink.find_checked(&ink, work)? {
            let old = &mut self.outlines[index];
            extend_unique(&mut old.source_ids, source_ids);
            extend_unique(&mut old.direct_ids, direct_ids);
            // Source deduplicates curve object references. Equal values from distinct
            // sources remain useful provenance and retain their source ordering.
            old.contact_curves.extend(contact_curves);
            return Ok(());
        }
        while self
            .source_names
            .contains(&format!("boundary:{}", self.synthetic))
        {
            self.synthetic += 1;
        }
        let id = direct_ids.first().cloned().unwrap_or_else(|| {
            let id = format!("boundary:{}", self.synthetic);
            self.synthetic += 1;
            id
        });
        self.ink.add(ink);
        self.outlines.push(BoundaryEntity {
            id,
            source_ids,
            direct_ids,
            geom,
            contact_curves,
            polygon,
        });
        Ok(())
    }
}

/// Context-free physical facts, with cancellation before expensive source passes.
pub fn boundary_index(
    sources: &[ShapeSource],
    aliases: &BTreeMap<String, Vec<String>>,
    by_id: &BTreeMap<String, ShapeGeometry>,
    tol: f64,
    cancel: &AtomicBool,
) -> Result<BoundaryIndex, String> {
    let mut work = GeometryWork::new(Some(cancel), 100_000_000);
    let ids = |id: &String| aliases.get(id).cloned().unwrap_or_else(|| vec![id.clone()]);
    let names = sources
        .iter()
        .flat_map(|s| ids(&s.id))
        .collect::<BTreeSet<_>>();
    let mut b = Builder {
        tol,
        source_names: &names,
        synthetic: 0,
        outlines: Vec::new(),
        ink: ContourIndex::new(),
    };
    for source in sources {
        if cancel.load(Ordering::Relaxed) {
            return Err("cancelled".into());
        }
        if source.nested {
            continue;
        }
        let source_ids = ids(&source.id);
        let ink = contour(&source.geom.curves);
        let mut direct = Vec::new();
        for id in &source_ids {
            work.step()?;
            let matches = *id == source.id
                || if let Some(g) = by_id.get(id) {
                    same_contour_checked(&contour(&g.curves), &ink, INK_EPS, &mut work)?
                } else {
                    false
                };
            if matches {
                direct.push(id.clone());
            }
        }
        b.add(source.geom.clone(), source_ids, direct, None, &mut work)?;
    }
    let spans = straight_spans_checked(sources, &mut work)?;
    for path in closed_straight_paths_checked(&spans, &mut work)? {
        if cancel.load(Ordering::Relaxed) {
            return Err("cancelled".into());
        }
        let ink = contour(&path.geom.curves);
        let mut direct = Vec::new();
        for id in &path.ids {
            work.step()?;
            if let Some(s) = sources.iter().find(|s| s.id == *id)
                && same_contour_checked(&contour(&s.geom.curves), &ink, INK_EPS, &mut work)?
            {
                direct.push(id.clone());
            }
        }
        let mut source_ids = Vec::new();
        for id in &path.ids {
            extend_unique(&mut source_ids, ids(id));
        }
        b.add(path.geom, source_ids, direct, None, &mut work)?;
    }
    let circular = circular_paths_checked(sources, Some(aliases), &mut work)?;
    let ordinary = sources
        .iter()
        .filter(|s| !s.nested)
        .flat_map(|s| ids(&s.id))
        .collect::<BTreeSet<_>>();
    for path in &circular {
        if path.closed && path.source_ids.iter().any(|id| ordinary.contains(id)) {
            let direct=sources.iter().filter(|s|!s.nested && s.geom.curves.iter().any(|c|matches!(c,Curve::Circle{c,r} if dist(*c,path.c)+(r-path.r).abs()<=INK_EPS))).map(|s|s.id.clone()).collect();
            b.add(
                ShapeGeometry {
                    family: "circle".into(),
                    curves: vec![Curve::Circle {
                        c: path.c,
                        r: path.r,
                    }],
                    vertices: vec![],
                    anchor_points: vec![],
                    center: Some(path.c),
                    radius: Some(path.r),
                    sides: None,
                    size: path.r,
                    extent: len(path.c) + path.r,
                    star_inner: None,
                    star: None,
                    arc: None,
                    curve: None,
                    snaps: vec![],
                },
                path.source_ids.clone(),
                direct,
                Some(path.curves.clone()),
                &mut work,
            )?;
        }
    }
    let mut index = BoundaryIndex {
        outlines: b.outlines,
        circular,
        ..Default::default()
    };
    for (i, e) in index.outlines.iter().enumerate() {
        index.by_id.insert(e.id.clone(), i);
        for id in &e.source_ids {
            index
                .owners
                .entry(id.clone())
                .or_default()
                .push(e.id.clone());
        }
        if let Some(p) = &e.polygon {
            index.polygons.push(i);
            let bounds = contour(&e.geom.curves).bounds;
            let key = format!(
                "{}:{}:{}",
                p.vertices.len(),
                (bounds[0] / INK_EPS).floor(),
                (bounds[1] / INK_EPS).floor()
            );
            index.polygon_buckets.entry(key).or_default().push(i);
        }
        if e.geom.star.is_some() {
            index.stars.push(i);
        }
    }
    for (i, span) in spans.into_iter().enumerate() {
        let mut id = format!("stroke:{i}");
        while names.contains(&id) {
            id.push(':');
        }
        let source_ids = span_sources(&span, None, None);
        index.stroke_ids.insert(id.clone(), source_ids.clone());
        index.strokes.push(BoundaryStroke {
            span,
            id,
            source_ids,
        });
    }
    Ok(index)
}

impl BoundaryIndex {
    pub fn get(&self, id: &str) -> Option<&BoundaryEntity> {
        self.by_id.get(id).map(|i| &self.outlines[*i])
    }
    pub fn highlights(&self, ids: &[String]) -> Vec<String> {
        let mut result = Vec::new();
        for id in ids {
            extend_unique(
                &mut result,
                self.get(id)
                    .map(|e| e.source_ids.clone())
                    .or_else(|| self.stroke_ids.get(id).cloned())
                    .unwrap_or_else(|| vec![id.clone()]),
            );
        }
        result
    }
    pub fn membership(&self, p: Point, ids: &[String], tol: f64) -> Vec<String> {
        let tol = incidence_tolerance(tol);
        let mut result = Vec::new();
        for id in ids {
            let sources = self
                .stroke_ids
                .get(id)
                .cloned()
                .unwrap_or_else(|| vec![id.clone()]);
            let mut candidates = Vec::new();
            for source in sources {
                extend_unique(
                    &mut candidates,
                    self.owners.get(&source).cloned().unwrap_or_default(),
                );
            }
            let owners = candidates
                .iter()
                .filter(|id| {
                    self.get(id).is_some_and(|e| {
                        e.contact_curves.iter().any(|c| dist_to_curve(p, c) <= tol)
                    })
                })
                .cloned()
                .collect::<Vec<_>>();
            if owners.is_empty() {
                if !candidates.contains(id) {
                    extend_unique(&mut result, [id.clone()]);
                }
            } else {
                extend_unique(&mut result, owners);
            }
        }
        result
    }
    pub fn core_boundary(
        &self,
        edges: &[(Point, Point)],
        geometry_id: Option<&str>,
        sides: usize,
    ) -> Option<&BoundaryEntity> {
        if edges.is_empty() {
            return None;
        }
        let ink = contour(
            &edges
                .iter()
                .map(|(a, b)| Curve::Segment { a: *a, b: *b })
                .collect::<Vec<_>>(),
        );
        if let Some(e) = geometry_id
            .and_then(|id| self.get(id))
            .filter(|e| same_contour(&contour(&e.geom.curves), &ink, INK_EPS))
        {
            return Some(e);
        }
        let x = (ink.bounds[0] / INK_EPS).floor();
        let y = (ink.bounds[1] / INK_EPS).floor();
        for dx in -1..=1 {
            for dy in -1..=1 {
                for i in self
                    .polygon_buckets
                    .get(&format!("{}:{}:{}", sides, x + dx as f64, y + dy as f64))
                    .into_iter()
                    .flatten()
                {
                    let e = &self.outlines[*i];
                    if same_contour(&contour(&e.geom.curves), &ink, INK_EPS) {
                        return Some(e);
                    }
                }
            }
        }
        None
    }
}
