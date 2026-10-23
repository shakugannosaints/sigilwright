//! Active authored geometry, physical boundary identities and contacts.
//! Source: core/sigil/features.ts. Shared shape identity uses indices so mutations
//! through the active list and by_id always refer to the same record.
use crate::{
    contour::{
        Contour, GeometryWork, INK_EPS, ShapeSource, contour, covered_checked, same_contour_checked,
    },
    document::{Params, ShapeDef, SigilDoc},
    entities::{BoundaryIndex, boundary_index},
    geometry::{Curve, Point, ShapeGeometry, arc_info, shape_geometry},
    intersections::{PointClusters, dist_to_curve, incidence_tolerance, intersect},
    math::*,
    ordering::{json_stringify, locale_compare},
    symmetry::{SubGeometry, SymmetryContext, SymmetryEngine, SymmetryGeometry},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CircleF {
    pub id: String,
    pub c: Point,
    pub r: f64,
}
pub fn ward() -> CircleF {
    CircleF {
        id: "ward".into(),
        c: v(0.0, 0.0),
        r: 1.0,
    }
}
pub fn ward_curve() -> Curve {
    Curve::Circle {
        c: v(0.0, 0.0),
        r: 1.0,
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InactiveReason {
    Precision,
    Outside,
    Guide,
    Merged,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeatureShape {
    pub id: String,
    pub seq: u64,
    pub prim: String,
    pub family: String,
    pub geom: ShapeGeometry,
    pub load: f64,
    pub weight: f64,
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub settled_load: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<InactiveReason>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Junction {
    pub p: Point,
    pub ids: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub geometry_ids: Option<Vec<String>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SubCoreInfo {
    pub did: u64,
    pub sym: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Core {
    pub id: String,
    pub kind: String,
    pub rule: String,
    pub element: String,
    pub base: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_shape_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub geometry_id: Option<String>,
    pub shape_ids: Vec<String>,
    pub center: Point,
    pub vertices: Vec<Point>,
    pub edges: Vec<(Point, Point)>,
    pub circum_r: f64,
    pub sides: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<SubCoreInfo>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
}

/// Caller-owned finite reference semantics, including unavailable children.
/// A missing trait object is an unsupported context, rather than an assumed
/// economic licence. Returning None from symmetry explicitly marks no child.
pub trait SubFeatureContext {
    fn load(&self, p: &Params) -> Result<f64, String>;
    fn same_geometry(&self, a: &Params, b: &Params, tol: f64) -> Result<bool, String>;
    fn symmetry(&self, did: u64) -> Result<Option<SubGeometry>, String>;
}
pub struct FeatureContext<'a> {
    pub precision: f64,
    pub sub: Option<&'a dyn SubFeatureContext>,
}
impl Default for FeatureContext<'_> {
    fn default() -> Self {
        Self {
            precision: 0.12,
            sub: None,
        }
    }
}

#[derive(Clone, Debug)]
pub struct Features {
    pub ward: CircleF,
    pub shapes: Vec<FeatureShape>,
    pub active: Vec<usize>,
    pub circles: Vec<CircleF>,
    pub points: Vec<Junction>,
    pub cores: Vec<Core>,
    pub sub_cores: Vec<Core>,
    pub by_id: BTreeMap<String, usize>,
    pub src: BTreeMap<String, ShapeDef>,
    pub source_order: Vec<String>,
    pub paint: BTreeMap<String, ShapeDef>,
    pub paint_order: Vec<String>,
    pub aliases: BTreeMap<String, Vec<String>>,
    pub tol: f64,
    pub applied: BTreeSet<String>,
    pub boundaries: BoundaryIndex,
    pub geometry: Option<Arc<SymmetryGeometry>>,
}
impl Features {
    pub fn get(&self, id: &str) -> Option<&FeatureShape> {
        self.by_id.get(id).map(|i| &self.shapes[*i])
    }
    pub fn get_mut(&mut self, id: &str) -> Option<&mut FeatureShape> {
        self.by_id.get(id).copied().map(|i| &mut self.shapes[i])
    }
    pub fn active_shapes(&self) -> impl Iterator<Item = &FeatureShape> {
        self.active.iter().map(|i| &self.shapes[*i])
    }
    pub fn sources_in_order(&self) -> Vec<ShapeDef> {
        self.source_order
            .iter()
            .filter_map(|id| self.src.get(id).cloned())
            .collect()
    }
    pub fn shape_sources(&self) -> Vec<ShapeSource> {
        self.active_shapes()
            .map(|s| ShapeSource {
                id: s.id.clone(),
                geom: s.geom.clone(),
                nested: s.prim == "sub",
            })
            .collect()
    }
    pub fn geometries(&self) -> BTreeMap<String, ShapeGeometry> {
        self.shapes
            .iter()
            .map(|s| (s.id.clone(), s.geom.clone()))
            .collect()
    }
    pub fn initialize_symmetry(
        &mut self,
        ctx: &FeatureContext<'_>,
        work: &mut GeometryWork<'_>,
    ) -> Result<(), String> {
        let mut context = SymmetryContext::default();
        for s in self.active_shapes().filter(|s| s.prim == "sub") {
            work.step()?;
            let p = &self.src[&s.id].p;
            let did = p["did"] as u64;
            let provider = ctx.sub.ok_or("sub-sigil feature context is required")?;
            if let Some(geometry) = provider.symmetry(did)? {
                context.sub.insert(did, geometry);
            }
        }
        self.geometry = Some(SymmetryEngine::default().build(
            &self.sources_in_order(),
            &context,
            Some(&self.geometries()),
            Some(&self.boundaries),
            work,
        )?);
        Ok(())
    }
}

fn check(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("cancelled".into())
    } else {
        Ok(())
    }
}
fn unique<T: PartialEq>(values: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut out = Vec::new();
    for x in values {
        if !out.contains(&x) {
            out.push(x);
        }
    }
    out
}
fn primitive_terms(shape: &ShapeDef, ctx: &FeatureContext<'_>) -> Result<(f64, f64), String> {
    let p = &shape.p;
    Ok(match shape.prim.as_str() {
        "circle" => (1.0, 1.0),
        "sub" => {
            let load = ctx
                .sub
                .ok_or("sub-sigil feature context is required")?
                .load(p)?;
            if !load.is_finite() || load < 0.0 {
                return Err("invalid caller-resolved sub-sigil load".into());
            }
            (load, 1.0)
        }
        "tri" => (1.2, 0.3),
        "square" => (1.5, 0.3),
        "pent" => (1.6, 0.3),
        "hex" => (1.8, 0.3),
        "star" => (0.3 * p["n"], 0.25 * p["n"]),
        "itri" => (1.1, 0.3),
        "segment" => (0.4, 0.2),
        "ray" => (0.5, 0.0),
        "arc" => (
            0.25 + 0.75 * js_min(1.0, arc_info(p)?.sweep.abs() / TAU),
            0.2,
        ),
        "rose" => (1.0 + 0.1 * p["n"], 0.1 * p["n"]),
        "cycloid" => (0.8 + 0.1 * p["n"], 0.1 * p["n"]),
        "spiral" => (0.8 + 0.1 * p["q"], 0.1 * p["q"]),
        other => return Err(format!("unsupported primitive: {other}")),
    })
}

pub fn build_features(
    doc: &SigilDoc,
    ctx: &FeatureContext<'_>,
    tol: f64,
    cancel: &AtomicBool,
) -> Result<Features, String> {
    let mut f = build_features_uncached(doc, ctx, tol, cancel)?;
    if !doc.shapes.iter().any(|s| s.prim == "sub") {
        f.initialize_symmetry(ctx, &mut GeometryWork::new(Some(cancel), 20_000_000))?;
    }
    Ok(f)
}
pub fn build_features_uncached(
    doc: &SigilDoc,
    ctx: &FeatureContext<'_>,
    tol: f64,
    cancel: &AtomicBool,
) -> Result<Features, String> {
    check(cancel)?;
    doc.validate()?;
    let mut work = GeometryWork::new(Some(cancel), 20_000_000);
    if !ctx.precision.is_finite() || ctx.precision < 0.0 || !tol.is_finite() || tol < 0.0 {
        return Err("finite nonnegative precision and tolerance required".into());
    }
    let mut shapes: Vec<FeatureShape> = Vec::new();
    let mut active: Vec<usize> = Vec::new();
    let mut aliases: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut ink: BTreeMap<String, Contour> = BTreeMap::new();
    let paint: BTreeMap<_, _> = doc
        .shapes
        .iter()
        .map(|s| (s.id.clone(), s.clone()))
        .collect();
    let paint_order: Vec<_> = doc.shapes.iter().map(|s| s.id.clone()).collect();
    for s in &doc.shapes {
        work.step()?;
        let geom = shape_geometry(s)?;
        let physical = contour(&geom.curves);
        ink.insert(s.id.clone(), physical.clone());
        let (load, weight) = primitive_terms(s, ctx)?;
        let mut fs = FeatureShape {
            id: s.id.clone(),
            seq: s.seq,
            prim: s.prim.clone(),
            family: geom.family.clone(),
            geom,
            load,
            weight,
            active: true,
            settled_load: None,
            reason: None,
        };
        fs.reason = if s.guide {
            Some(InactiveReason::Guide)
        } else if fs.geom.extent > 1.0 + EPS * 2.0 {
            Some(InactiveReason::Outside)
        } else if fs.geom.size < ctx.precision - 1e-9 {
            Some(InactiveReason::Precision)
        } else {
            let mut duplicate = None;
            for i in &active {
                work.step()?;
                let a = &shapes[*i];
                let own = &paint[&a.id];
                let same = if a.prim == s.prim {
                    if s.prim == "sub" {
                        ctx.sub
                            .ok_or("sub-sigil feature context is required")?
                            .same_geometry(&own.p, &s.p, js_max(EPS, tol))?
                    } else {
                        crate::symmetry::primitive_same(&s.prim, &own.p, &s.p, js_max(EPS, tol))
                            || same_contour_checked(&ink[&a.id], &physical, INK_EPS, &mut work)?
                    }
                } else {
                    false
                };
                if same
                    || (s.prim != "sub"
                        && a.prim != "sub"
                        && same_contour_checked(&ink[&a.id], &physical, INK_EPS, &mut work)?)
                {
                    duplicate = Some(a.id.clone());
                    break;
                }
            }
            let ward_copy = fs.family == "circle"
                && fs.geom.center.is_some_and(|c| len(c) <= EPS)
                && (fs.geom.radius.unwrap_or(0.0) - 1.0).abs() <= EPS;
            if let Some(id) = duplicate {
                aliases.get_mut(&id).unwrap().push(s.id.clone());
                Some(InactiveReason::Merged)
            } else if ward_copy {
                Some(InactiveReason::Merged)
            } else {
                None
            }
        };
        fs.active = fs.reason.is_none();
        if fs.active {
            active.push(shapes.len());
            aliases.insert(fs.id.clone(), vec![fs.id.clone()]);
        }
        shapes.push(fs);
    }
    let by_id: BTreeMap<_, _> = shapes
        .iter()
        .enumerate()
        .map(|(i, s)| (s.id.clone(), i))
        .collect();
    let initial_circles: Vec<_> = active
        .iter()
        .map(|i| &shapes[*i])
        .filter_map(|s| {
            if s.family == "circle" {
                Some(CircleF {
                    id: s.id.clone(),
                    c: s.geom.center?,
                    r: s.geom.radius.filter(|r| *r != 0.0)?,
                })
            } else {
                None
            }
        })
        .collect();
    let src: BTreeMap<_, _> = doc
        .shapes
        .iter()
        .filter(|s| shapes[by_id[&s.id]].active)
        .map(|s| (s.id.clone(), s.clone()))
        .collect();
    let source_order = doc
        .shapes
        .iter()
        .filter(|s| src.contains_key(&s.id))
        .map(|s| s.id.clone())
        .collect();
    let mut f = Features {
        ward: ward(),
        shapes,
        active,
        circles: vec![],
        points: vec![],
        cores: vec![],
        sub_cores: vec![],
        by_id,
        src,
        source_order,
        paint,
        paint_order,
        aliases,
        tol,
        applied: BTreeSet::new(),
        boundaries: BoundaryIndex::default(),
        geometry: None,
    };
    let index = boundary_index(&f.shape_sources(), &f.aliases, &f.geometries(), tol, cancel)?;
    let complete: BTreeSet<_> = index
        .outlines
        .iter()
        .flat_map(|e| e.direct_ids.iter().cloned())
        .collect();
    let mut corners: Option<BTreeMap<(i64, i64), Vec<Point>>> = None;
    let mut endpoints: Option<EndpointIndex> = None;
    for e in &index.outlines {
        work.step()?;
        let Some(owner) = e
            .direct_ids
            .iter()
            .find(|id| f.get(id).is_some_and(|s| s.active))
            .cloned()
        else {
            continue;
        };
        let mut fragments = Vec::new();
        for id in &e.source_ids {
            work.step()?;
            if *id == owner || !f.get(id).is_some_and(|s| s.active) || complete.contains(id) {
                continue;
            }
            let mut included = true;
            for curve in &f.get(id).unwrap().geom.curves {
                if !covered_checked(curve, &e.geom.curves, INK_EPS, &mut work)? {
                    included = false;
                    break;
                }
            }
            if included {
                fragments.push(id.clone());
            }
        }
        let curves: Vec<_> = fragments
            .iter()
            .flat_map(|id| f.get(id).unwrap().geom.curves.clone())
            .collect();
        if !same_contour_checked(
            &contour(&curves),
            &contour(&e.geom.curves),
            INK_EPS,
            &mut work,
        )? {
            continue;
        }
        if corners.is_none() {
            let mut cs: BTreeMap<_, Vec<Point>> = BTreeMap::new();
            let mut es: BTreeMap<_, Vec<(Point, String)>> = BTreeMap::new();
            for outline in &index.outlines {
                for p in outline
                    .polygon
                    .as_ref()
                    .map(|p| &p.vertices)
                    .unwrap_or(&outline.geom.vertices)
                {
                    cs.entry(cell(*p)).or_default().push(*p);
                }
            }
            for s in f.active_shapes() {
                if s.geom.arc.is_some() || s.geom.curve.is_some() || s.prim == "sub" {
                    continue;
                }
                for c in &s.geom.curves {
                    if let Curve::Segment { a, b } = c {
                        for p in [a, b] {
                            es.entry(cell(*p)).or_default().push((*p, s.id.clone()));
                        }
                    }
                }
            }
            corners = Some(cs);
            endpoints = Some(es);
        }
        let removable: BTreeSet<_> = fragments.iter().cloned().collect();
        let mut keep = BTreeSet::new();
        for id in &fragments {
            for c in &f.get(id).unwrap().geom.curves {
                if let Curve::Segment { a, b } = c {
                    for p in [a, b] {
                        work.step()?;
                        let critical = nearby(corners.as_ref().unwrap(), *p)
                            .into_iter()
                            .any(|v| dist(*p, *v) <= INK_EPS);
                        let retained =
                            nearby(endpoints.as_ref().unwrap(), *p)
                                .into_iter()
                                .any(|(at, id)| {
                                    f.get(id).is_some_and(|s| s.active)
                                        && (!removable.contains(id) || keep.contains(id))
                                        && dist(*p, *at) <= INK_EPS
                                });
                        if critical && !retained {
                            keep.insert(id.clone());
                        }
                    }
                }
            }
        }
        for id in fragments {
            if !keep.contains(&id) {
                let ids = f.aliases.remove(&id).unwrap_or_else(|| vec![id.clone()]);
                f.aliases.get_mut(&owner).unwrap().extend(ids);
                let s = f.get_mut(&id).unwrap();
                s.active = false;
                s.reason = Some(InactiveReason::Merged);
                f.src.remove(&id);
            }
        }
    }
    f.active.retain(|i| f.shapes[*i].active);
    f.source_order.retain(|id| f.src.contains_key(id));
    let settled = boundary_index(&f.shape_sources(), &f.aliases, &f.geometries(), tol, cancel)?;
    f.circles.push(ward());
    for e in &settled.outlines {
        if e.geom.family == "circle" {
            let (c, r) = (e.geom.center.unwrap(), e.geom.radius.unwrap());
            if !(len(c) <= EPS && (r - 1.0).abs() <= EPS) {
                f.circles.push(CircleF {
                    id: e.id.clone(),
                    c,
                    r,
                });
            }
        }
    }
    for c in initial_circles {
        if f.get(&c.id).is_some_and(|s| s.prim == "sub") {
            f.circles.push(c);
        }
    }
    let mut bodies: Vec<ContactBody> = settled
        .strokes
        .iter()
        .map(|s| ContactBody {
            id: s.id.clone(),
            curves: vec![Curve::Segment {
                a: s.span.a,
                b: s.span.b,
            }],
        })
        .collect();
    for s in f.active_shapes() {
        let curves = if s.geom.arc.is_some() || s.geom.curve.is_some() || s.prim == "sub" {
            s.geom.curves.clone()
        } else {
            s.geom
                .curves
                .iter()
                .filter(|c| !matches!(c, Curve::Segment { .. }))
                .cloned()
                .collect()
        };
        if !curves.is_empty() {
            bodies.push(ContactBody {
                id: s.id.clone(),
                curves,
            });
        }
    }
    let key = |b: &ContactBody| json_stringify(&serde_json::json!(contour(&b.curves).bounds));
    bodies.sort_by(|a, b| locale_compare(&key(a), &key(b)));
    let mut points = junctions_uncached(&bodies, tol, cancel)?;
    let contact_tol = incidence_tolerance(tol);
    for j in &mut points {
        work.step()?;
        j.geometry_ids = Some(settled.membership(j.p, &j.ids, tol));
        j.ids = unique(j.ids.iter().flat_map(|id| {
            if let Some(s) = settled.strokes.iter().find(|s| s.id == *id) {
                s.span
                    .fragments
                    .iter()
                    .filter(|c| {
                        dist_to_curve(j.p, &Curve::Segment { a: c.a, b: c.b }) <= contact_tol
                    })
                    .map(|c| c.id.clone())
                    .collect()
            } else {
                vec![id.clone()]
            }
        }));
    }
    f.points = points
        .into_iter()
        .filter(|j| j.geometry_ids.as_ref().is_some_and(|ids| ids.len() >= 2))
        .collect();
    f.boundaries = settled;
    Ok(f)
}
fn cell(p: Point) -> (i64, i64) {
    (
        (p.x / INK_EPS).floor() as i64,
        (p.y / INK_EPS).floor() as i64,
    )
}
type EndpointIndex = BTreeMap<(i64, i64), Vec<(Point, String)>>;
fn nearby<T>(grid: &BTreeMap<(i64, i64), Vec<T>>, p: Point) -> Vec<&T> {
    let (x, y) = cell(p);
    let mut out = Vec::new();
    for dx in -1..=1 {
        for dy in -1..=1 {
            if let Some(v) = grid.get(&(x + dx, y + dy)) {
                out.extend(v);
            }
        }
    }
    out
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ContactBody {
    pub id: String,
    pub curves: Vec<Curve>,
}
type Box4 = [f64; 4];
fn curve_box(c: &Curve) -> Box4 {
    match c {
        Curve::Circle { c, r } => [c.x - r, c.y - r, c.x + r, c.y + r],
        Curve::Segment { a, b } => [
            js_min(a.x, b.x),
            js_min(a.y, b.y),
            js_max(a.x, b.x),
            js_max(a.y, b.y),
        ],
        Curve::Ray { .. } => [
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
            f64::INFINITY,
            f64::INFINITY,
        ],
    }
}
fn meets(a: Box4, b: Box4, pad: f64) -> bool {
    a[0] <= b[2] + pad && b[0] <= a[2] + pad && a[1] <= b[3] + pad && b[1] <= a[3] + pad
}
pub fn junctions_uncached(
    active: &[ContactBody],
    tol: f64,
    cancel: &AtomicBool,
) -> Result<Vec<Junction>, String> {
    check(cancel)?;
    let mut work = GeometryWork::new(Some(cancel), 20_000_000);
    let tol = incidence_tolerance(tol);
    let pad = tol * 2.0;
    let bodies: Vec<_> = std::iter::once(ContactBody {
        id: "ward".into(),
        curves: vec![ward_curve()],
    })
    .chain(active.iter().cloned())
    .collect();
    let boxes: Vec<Vec<_>> = bodies
        .iter()
        .map(|b| b.curves.iter().map(curve_box).collect())
        .collect();
    let hull: Vec<_> = boxes
        .iter()
        .map(|bs| {
            bs.iter().fold(
                [
                    f64::INFINITY,
                    f64::INFINITY,
                    f64::NEG_INFINITY,
                    f64::NEG_INFINITY,
                ],
                |u, v| {
                    [
                        js_min(u[0], v[0]),
                        js_min(u[1], v[1]),
                        js_max(u[2], v[2]),
                        js_max(u[3], v[3]),
                    ]
                },
            )
        })
        .collect();
    let mut clusters = PointClusters::new(tol);
    for i in 0..bodies.len() {
        for j in i + 1..bodies.len() {
            work.step()?;
            if !meets(hull[i], hull[j], pad) {
                continue;
            }
            for (ai, a) in bodies[i].curves.iter().enumerate() {
                let ba = boxes[i][ai];
                if !meets(ba, hull[j], pad) {
                    continue;
                }
                for (bi, b) in bodies[j].curves.iter().enumerate() {
                    work.step()?;
                    if !meets(ba, boxes[j][bi], pad) {
                        continue;
                    }
                    for p in intersect(a, b, tol) {
                        if len(p) > 1.0 + EPS * 2.0 {
                            continue;
                        }
                        clusters.add_with_work(p, bodies[i].id.clone(), &mut work)?;
                        clusters.add_with_work(p, bodies[j].id.clone(), &mut work)?;
                    }
                }
            }
        }
    }
    let curves: BTreeMap<_, _> = bodies.iter().map(|b| (b.id.clone(), &b.curves)).collect();
    let mut out = Vec::new();
    for c in clusters.into_values() {
        work.step()?;
        let ids = unique(c.tags)
            .into_iter()
            .filter(|id| {
                curves[id]
                    .iter()
                    .any(|curve| dist_to_curve(c.p, curve) <= tol)
            })
            .collect::<Vec<_>>();
        if ids.len() >= 2 {
            out.push(Junction {
                p: c.p,
                ids,
                geometry_ids: None,
            });
        }
    }
    Ok(out)
}
pub fn on_any_curve(p: Point, f: &Features, except_id: &str) -> bool {
    on_any_curve_checked(p, f, except_id, &mut GeometryWork::new(None, usize::MAX))
        .expect("unbounded geometry work")
}
pub fn on_any_curve_checked(
    p: Point,
    f: &Features,
    except_id: &str,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    work.step()?;
    if (dist(p, f.ward.c) - 1.0).abs() <= f.tol {
        return Ok(true);
    }
    let own = f
        .active_shapes()
        .find(|s| s.id == except_id)
        .map(|s| contour(&s.geom.curves));
    for s in f.active_shapes() {
        work.step()?;
        if s.id == except_id {
            continue;
        }
        if let Some(own) = &own
            && same_contour_checked(own, &contour(&s.geom.curves), js_min(f.tol, INK_EPS), work)?
        {
            continue;
        }
        for curve in &s.geom.curves {
            work.step()?;
            if dist_to_curve(p, curve) <= f.tol {
                return Ok(true);
            }
        }
    }
    Ok(false)
}
pub fn anchored_shapes(f: &Features) -> Vec<&FeatureShape> {
    anchored_shapes_checked(f, &mut GeometryWork::new(None, usize::MAX))
        .expect("unbounded geometry work")
}
pub fn anchored_shapes_checked<'a>(
    f: &'a Features,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<&'a FeatureShape>, String> {
    work.step()?;
    let mut out = Vec::new();
    for s in f.active_shapes() {
        work.step()?;
        if s.geom.anchor_points.is_empty() {
            continue;
        }
        let mut anchored = true;
        for p in &s.geom.anchor_points {
            if !on_any_curve_checked(*p, f, &s.id, work)? {
                anchored = false;
                break;
            }
        }
        if anchored {
            out.push(s);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn missing_sub_context_is_explicit() {
        let doc = SigilDoc {
            shapes: vec![ShapeDef::new(
                1,
                "sub",
                BTreeMap::from([
                    ("cx".into(), 0.0),
                    ("cy".into(), 0.0),
                    ("r".into(), 0.5),
                    ("rot".into(), 0.0),
                    ("did".into(), 1.0),
                ]),
            )],
            next_seq: 2,
            ..Default::default()
        };
        assert!(
            build_features_uncached(
                &doc,
                &FeatureContext::default(),
                EPS,
                &AtomicBool::new(false)
            )
            .unwrap_err()
            .contains("context")
        );
    }
    #[test]
    fn contact_and_anchor_helpers_observe_cancellation_and_budget() {
        let f = build_features(
            &SigilDoc::default(),
            &FeatureContext::default(),
            EPS,
            &AtomicBool::new(false),
        )
        .unwrap();
        let cancel = AtomicBool::new(true);
        assert!(
            on_any_curve_checked(
                v(1.0, 0.0),
                &f,
                "",
                &mut GeometryWork::new(Some(&cancel), 100)
            )
            .unwrap_err()
            .contains("cancelled")
        );
        assert!(
            on_any_curve_checked(v(1.0, 0.0), &f, "", &mut GeometryWork::new(None, 0))
                .unwrap_err()
                .contains("budget")
        );
        let doc = SigilDoc {
            shapes: vec![ShapeDef::new(
                1,
                "tri",
                BTreeMap::from([
                    ("cx".into(), 0.0),
                    ("cy".into(), 0.0),
                    ("R".into(), 0.5),
                    ("rot".into(), 0.0),
                ]),
            )],
            next_seq: 2,
            ..Default::default()
        };
        let f = build_features(
            &doc,
            &FeatureContext::default(),
            EPS,
            &AtomicBool::new(false),
        )
        .unwrap();
        assert!(
            anchored_shapes_checked(&f, &mut GeometryWork::new(Some(&cancel), 100))
                .unwrap_err()
                .contains("cancelled")
        );
        assert!(
            anchored_shapes_checked(&f, &mut GeometryWork::new(None, 0))
                .unwrap_err()
                .contains("budget")
        );
    }
}
