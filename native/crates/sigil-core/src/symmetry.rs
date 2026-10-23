//! Exact recursive geometry symmetry from sigil/symmetry-geometry.ts.
//! Child graphs are supplied by the finite reference resolver. Drawing ancestry
//! cutoffs and economic rewards never enter this geometric comparison layer.
use crate::{
    circular::circular_paths_checked,
    contour::{
        Contour, ContourIndex, GeometryWork, INK_EPS, ShapeSource, contour, covered_checked,
        same_contour_checked,
    },
    document::{Params, ShapeDef},
    entities::BoundaryIndex,
    facts::polygon_facts_checked,
    geometry::{Curve, Point, ShapeGeometry, shape_geometry, transform_shape_params},
    math::*,
    straight::straight_spans_checked,
};
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

pub const SYMMETRY_TOLERANCE: f64 = EPS * 2.0;
const COMPARISON_LIMIT: usize = 262_144;
static NEXT_ID: AtomicU64 = AtomicU64::new(1);
fn next_id() -> u64 {
    NEXT_ID.fetch_add(1, Ordering::Relaxed)
}

#[derive(Clone, Debug, Serialize)]
pub struct SymmetryShape {
    pub prim: String,
    pub p: Params,
    pub outline: Option<ShapeGeometry>,
    pub child: Option<Arc<SymmetryGeometry>>,
    #[serde(skip)]
    pub geom: ShapeGeometry,
}
#[derive(Clone, Debug, Serialize)]
pub struct SymmetryGeometry {
    pub shapes: Vec<SymmetryShape>,
    pub order: f64,
    pub axis: Option<f64>,
    pub opaque: Option<f64>,
    #[serde(skip)]
    comparison_id: u64,
}
impl SymmetryGeometry {
    pub fn from_shapes(shapes: Vec<SymmetryShape>) -> Self {
        Self {
            shapes,
            order: 1.0,
            axis: None,
            opaque: None,
            comparison_id: next_id(),
        }
    }
    pub fn opaque(order: f64, did: f64) -> Arc<Self> {
        Arc::new(Self {
            shapes: Vec::new(),
            order,
            axis: None,
            opaque: Some(did),
            comparison_id: next_id(),
        })
    }
}
#[derive(Clone, Debug)]
pub struct SubGeometry {
    pub geometry: Option<Arc<SymmetryGeometry>>,
    pub sym: f64,
}
#[derive(Default, Clone, Debug)]
pub struct SymmetryContext {
    pub sub: BTreeMap<u64, SubGeometry>,
}

#[derive(Clone, Copy)]
struct Transform {
    angle: f64,
    mirror: bool,
}
impl Transform {
    fn point(self, p: Point) -> Point {
        if self.mirror {
            reflect(p, self.angle / 2.0)
        } else {
            rotate(p, self.angle, Point::default())
        }
    }
    fn params(self, s: &SymmetryShape) -> Result<Params, String> {
        transform_shape_params(
            &ShapeDef::new(1, s.prim.clone(), s.p.clone()),
            self.angle,
            self.mirror,
        )
    }
}
fn value(p: &Params, key: &str) -> f64 {
    p.get(key).copied().unwrap_or(f64::NAN)
}
fn fallback(p: &Params, key: &str, default: f64) -> f64 {
    p.get(key).copied().unwrap_or(default)
}
fn sub_info(ctx: &SymmetryContext, did: f64) -> Option<&SubGeometry> {
    if !did.is_finite() || did < 0.0 || did.fract() != 0.0 || did > 9_007_199_254_740_991.0 {
        return None;
    }
    ctx.sub.get(&(did as u64))
}
fn center(p: &Params) -> Point {
    Point {
        x: value(p, "cx"),
        y: value(p, "cy"),
    }
}
fn nested(s: &SymmetryShape) -> bool {
    s.prim == "sub"
}
fn primitive(prim: &str, p: Params) -> Result<SymmetryShape, String> {
    let geom = shape_geometry(&ShapeDef::new(1, prim, p.clone()))?;
    Ok(SymmetryShape {
        prim: prim.into(),
        p,
        outline: None,
        child: None,
        geom,
    })
}
fn physical(s: &SymmetryShape) -> Contour {
    contour(&s.geom.curves)
}
fn radial_extent(s: &SymmetryShape) -> f64 {
    s.geom
        .curves
        .iter()
        .map(|c| match *c {
            Curve::Ray { .. } => f64::INFINITY,
            Curve::Circle { c, r } => len(c) + r,
            Curve::Segment { a, b } => len(a).max(len(b)),
        })
        .fold(f64::NEG_INFINITY, f64::max)
}
fn continuous(s: &SymmetryShape) -> bool {
    if s.prim == "sub" {
        return s
            .geom
            .center
            .is_some_and(|c| 2.0 * len(c) <= SYMMETRY_TOLERANCE)
            && s.child.as_ref().is_some_and(|c| c.order == f64::INFINITY);
    }
    !s.geom.curves.is_empty()
        && s.geom
            .curves
            .iter()
            .all(|c| matches!(*c,Curve::Circle{c,..} if 2.0*len(c)<=SYMMETRY_TOLERANCE))
}
fn match_class(s: &SymmetryShape, work: &mut GeometryWork<'_>) -> Result<String, String> {
    work.step()?;
    if nested(s) {
        return Ok(s.prim.clone());
    }
    if let Some(p) = polygon_facts_checked(&s.geom, INK_EPS, work)? {
        return Ok(format!("polygon:{}", p.vertices.len()));
    }
    let kinds: BTreeSet<_> = s
        .geom
        .curves
        .iter()
        .map(|c| match c {
            Curve::Circle { .. } => "circle",
            Curve::Segment { .. } => "seg",
            Curve::Ray { .. } => "ray",
        })
        .collect();
    Ok(kinds.into_iter().collect::<Vec<_>>().join(","))
}
fn transformed_outline(g: &ShapeGeometry, xf: Transform) -> ShapeGeometry {
    let mut out = g.clone();
    out.center = g.center.map(|p| xf.point(p));
    out.vertices = g.vertices.iter().map(|&p| xf.point(p)).collect();
    out.anchor_points = g.anchor_points.iter().map(|&p| xf.point(p)).collect();
    if let Some(star) = &mut out.star {
        star.inner = star.inner.iter().map(|&p| xf.point(p)).collect();
    }
    out.star_inner = out.star.as_ref().map(|s| s.inner.clone());
    out.curves = g
        .curves
        .iter()
        .map(|c| match *c {
            Curve::Segment { a, b } => Curve::Segment {
                a: xf.point(a),
                b: xf.point(b),
            },
            Curve::Circle { c, r } => Curve::Circle { c: xf.point(c), r },
            Curve::Ray { o, d } => Curve::Ray {
                o: xf.point(o),
                d: sub(xf.point(d), xf.point(Point::default())),
            },
        })
        .collect();
    out
}

/// Primitive parameter predicates retain their original tolerance and periods;
/// physical contour equality supplies the cross-tool fallback.
pub fn primitive_same(prim: &str, a: &Params, b: &Params, tol: f64) -> bool {
    let endpoints = |p: &Params| {
        (
            Point {
                x: value(p, "x1"),
                y: value(p, "y1"),
            },
            Point {
                x: value(p, "x2"),
                y: value(p, "y2"),
            },
        )
    };
    match prim {
        "circle" => near_v(center(a), center(b), tol) && near(value(a, "r"), value(b, "r"), tol),
        "sub" => {
            a.get("did") == b.get("did")
                && fallback(a, "w", 1.0) == fallback(b, "w", 1.0)
                && near_v(center(a), center(b), tol)
                && near(value(a, "r"), value(b, "r"), tol)
                && angle_near(fallback(a, "rot", 0.0), fallback(b, "rot", 0.0), TAU, tol)
        }
        "tri" | "square" | "pent" | "hex" => {
            let n = match prim {
                "tri" => 3.0,
                "square" => 4.0,
                "pent" => 5.0,
                _ => 6.0,
            };
            near_v(center(a), center(b), tol)
                && near(value(a, "R"), value(b, "R"), tol)
                && angle_near(value(a, "rot"), value(b, "rot"), TAU / n, tol * 2.0)
        }
        "star" => {
            a.get("n") == b.get("n")
                && a.get("k") == b.get("k")
                && near_v(center(a), center(b), tol)
                && near(value(a, "R"), value(b, "R"), tol)
                && angle_near(
                    value(a, "rot"),
                    value(b, "rot"),
                    TAU / value(a, "n"),
                    tol * 2.0,
                )
        }
        "rose" | "cycloid" => {
            a.get("n") == b.get("n")
                && near_v(center(a), center(b), tol)
                && near(value(a, "R"), value(b, "R"), tol)
                && angle_near(
                    value(a, "rot"),
                    value(b, "rot"),
                    TAU / value(a, "n"),
                    tol * 2.0,
                )
        }
        "spiral" => {
            a.get("q") == b.get("q")
                && fallback(a, "w", 1.0) == fallback(b, "w", 1.0)
                && near_v(center(a), center(b), tol)
                && near(value(a, "R"), value(b, "R"), tol)
                && angle_near(value(a, "rot"), value(b, "rot"), TAU, tol * 2.0)
        }
        "itri" => {
            near_v(
                Point {
                    x: value(a, "ax"),
                    y: value(a, "ay"),
                },
                Point {
                    x: value(b, "ax"),
                    y: value(b, "ay"),
                },
                tol,
            ) && near(value(a, "h"), value(b, "h"), tol)
                && near(value(a, "w"), value(b, "w"), tol)
                && angle_near(value(a, "rot"), value(b, "rot"), TAU, tol * 2.0)
        }
        "segment" | "arc" => {
            let (x, y) = endpoints(a);
            let (u, v) = endpoints(b);
            (near_v(x, u, tol)
                && near_v(y, v, tol)
                && (prim == "segment" || near(value(a, "h"), value(b, "h"), tol)))
                || (near_v(x, v, tol)
                    && near_v(y, u, tol)
                    && (prim == "segment" || near(value(a, "h"), -value(b, "h"), tol)))
        }
        "ray" => {
            near_v(
                Point {
                    x: value(a, "x"),
                    y: value(a, "y"),
                },
                Point {
                    x: value(b, "x"),
                    y: value(b, "y"),
                },
                tol,
            ) && angle_near(value(a, "a"), value(b, "a"), TAU, tol * 2.0)
        }
        _ => false,
    }
}

type Bucket = (u64, u64, u64, bool);
#[derive(Clone)]
struct Facts {
    order: f64,
    axis: Option<f64>,
    retained: Vec<usize>,
    comparison_id: u64,
}
#[derive(Default)]
pub struct SymmetryEngine {
    comparisons: BTreeMap<Bucket, BTreeMap<u64, bool>>,
    windows: VecDeque<Bucket>,
    comparison_size: usize,
    facts: BTreeMap<String, Facts>,
    fact_windows: VecDeque<String>,
    fact_weight: usize,
    reflections: BTreeMap<(u64, u64), Vec<f64>>,
    reflection_windows: VecDeque<(u64, u64)>,
}
fn number_key(v: f64) -> u64 {
    if v == 0.0 {
        0
    } else if v.is_nan() {
        f64::NAN.to_bits()
    } else {
        v.to_bits()
    }
}
impl SymmetryEngine {
    fn touch(&mut self, key: Bucket) {
        if self.windows.back() == Some(&key) {
            return;
        }
        self.windows.retain(|k| *k != key);
        self.windows.push_back(key);
    }
    fn store(&mut self, bucket: Bucket, key: u64, result: bool) {
        self.touch(bucket);
        if self
            .comparisons
            .entry(bucket)
            .or_default()
            .insert(key, result)
            .is_none()
        {
            self.comparison_size += 1;
        }
        while self.comparison_size > COMPARISON_LIMIT {
            if let Some(old) = self.windows.pop_front() {
                if let Some(values) = self.comparisons.remove(&old) {
                    self.comparison_size -= values.len();
                }
            } else {
                break;
            }
        }
    }
    pub fn geometry_matches(
        &mut self,
        a: &SymmetryGeometry,
        b: &SymmetryGeometry,
        angle: f64,
        mirror: bool,
        tol: f64,
        work: &mut GeometryWork<'_>,
    ) -> Result<bool, String> {
        work.step()?;
        if a.opaque.is_some() || b.opaque.is_some() {
            return Ok(!mirror
                && a.opaque == b.opaque
                && a.opaque.is_some()
                && (a.order == f64::INFINITY || angle_near(angle, 0.0, TAU / a.order, tol)));
        }
        if a.shapes.len() != b.shapes.len() {
            return Ok(false);
        }
        let bucket = (a.comparison_id, b.comparison_id, number_key(tol), mirror);
        let key = number_key(mod_angle(angle, TAU));
        if let Some(result) = self
            .comparisons
            .get(&bucket)
            .and_then(|m| m.get(&key))
            .copied()
        {
            self.touch(bucket);
            return Ok(result);
        }
        let mut matcher = Matcher::new(self, a, b, Transform { angle, mirror }, tol, work)?;
        let mut order: Vec<_> = (0..a.shapes.len()).collect();
        order.sort_by_key(|&i| nested(&a.shapes[i]));
        let mut result = true;
        for index in order {
            if !matcher.assign(index, &mut BTreeSet::new(), work)? {
                result = false;
                break;
            }
        }
        self.store(bucket, key, result);
        Ok(result)
    }
    pub fn build(
        &mut self,
        shapes: &[ShapeDef],
        ctx: &SymmetryContext,
        built: Option<&BTreeMap<String, ShapeGeometry>>,
        boundaries: Option<&BoundaryIndex>,
        work: &mut GeometryWork<'_>,
    ) -> Result<Arc<SymmetryGeometry>, String> {
        self.build_internal(shapes, ctx, built, boundaries, true, work)
    }
    pub fn build_uncached(
        &mut self,
        shapes: &[ShapeDef],
        ctx: &SymmetryContext,
        built: Option<&BTreeMap<String, ShapeGeometry>>,
        work: &mut GeometryWork<'_>,
    ) -> Result<Arc<SymmetryGeometry>, String> {
        self.build_internal(shapes, ctx, built, None, false, work)
    }
    fn build_internal(
        &mut self,
        shapes: &[ShapeDef],
        ctx: &SymmetryContext,
        built: Option<&BTreeMap<String, ShapeGeometry>>,
        boundaries: Option<&BoundaryIndex>,
        cached: bool,
        work: &mut GeometryWork<'_>,
    ) -> Result<Arc<SymmetryGeometry>, String> {
        let mut items = Vec::new();
        for shape in shapes {
            work.step()?;
            let geom = if let Some(geom) = built.and_then(|b| b.get(&shape.id)) {
                geom.clone()
            } else {
                shape_geometry(shape)?
            };
            let child = if shape.prim == "sub" {
                sub_info(ctx, value(&shape.p, "did")).map(|info| {
                    info.geometry.clone().unwrap_or_else(|| {
                        SymmetryGeometry::opaque(info.sym, value(&shape.p, "did"))
                    })
                })
            } else {
                None
            };
            items.push(SymmetryShape {
                prim: shape.prim.clone(),
                p: shape.p.clone(),
                outline: None,
                child,
                geom,
            });
        }
        items = assembled_straight(shapes, items, boundaries, work)?;
        items = assembled_circular(items, work)?;
        let mut body = SymmetryGeometry {
            shapes: items,
            order: 1.0,
            axis: None,
            opaque: None,
            comparison_id: next_id(),
        };
        if body.shapes.is_empty() {
            return Ok(Arc::new(body));
        }
        let key = if cached {
            body_key(&body, work)?
        } else {
            String::new()
        };
        if let Some(facts) = cached.then(|| self.facts.get(&key).cloned()).flatten() {
            self.fact_windows.retain(|k| k != &key);
            self.fact_windows.push_back(key);
            body.shapes = facts
                .retained
                .iter()
                .map(|&i| body.shapes[i].clone())
                .collect();
            body.order = facts.order;
            body.axis = facts.axis;
            body.comparison_id = facts.comparison_id;
            return Ok(Arc::new(body));
        }
        let mut known = ContourIndex::new();
        let mut retained = Vec::new();
        let original = std::mem::take(&mut body.shapes);
        for (i, item) in original.into_iter().enumerate() {
            work.step()?;
            if !nested(&item) {
                let ink = physical(&item);
                if known.find_checked(&ink, work)?.is_some() {
                    continue;
                }
                known.add(ink);
            }
            retained.push(i);
            body.shapes.push(item);
        }
        body.order = self.rotation_order(&body, work)?;
        body.axis = self
            .reflection_angles(&body, &body, work)?
            .first()
            .map(|a| a / 2.0);
        if cached {
            self.fact_weight += key.encode_utf16().count() * 2;
            self.fact_windows.push_back(key.clone());
            self.facts.insert(
                key,
                Facts {
                    order: body.order,
                    axis: body.axis,
                    retained,
                    comparison_id: body.comparison_id,
                },
            );
            while self.facts.len() > 1
                && (self.facts.len() > 2048 || self.fact_weight > 16 * 1024 * 1024)
            {
                let Some(first) = self.fact_windows.pop_front() else {
                    break;
                };
                if self.facts.remove(&first).is_some() {
                    self.fact_weight -= first.encode_utf16().count() * 2;
                }
            }
        }
        Ok(Arc::new(body))
    }
    fn rotation_candidates(
        &mut self,
        body: &SymmetryGeometry,
        work: &mut GeometryWork<'_>,
    ) -> Result<Option<Vec<usize>>, String> {
        let mut best: Option<BTreeSet<usize>> = None;
        let classes: Vec<_> = body
            .shapes
            .iter()
            .map(|s| match_class(s, work))
            .collect::<Result<_, _>>()?;
        for (i, s) in body.shapes.iter().enumerate() {
            work.step()?;
            let g = &s.geom;
            let off = g.center.is_some_and(|c| len(c) > SYMMETRY_TOLERANCE);
            if continuous(s) {
                continue;
            }
            let radius = radial_extent(s);
            let mut count = 0;
            for (j, t) in body.shapes.iter().enumerate() {
                work.step()?;
                let other = radial_extent(t);
                if classes[i] == classes[j]
                    && (other == radius || (other - radius).abs() <= SYMMETRY_TOLERANCE * 2.0)
                    && (!off || t.geom.center.is_some_and(|c| len(c) > SYMMETRY_TOLERANCE))
                {
                    count += 1;
                }
            }
            let polygon = polygon_facts_checked(g, INK_EPS, work)?;
            let own = if off {
                1
            } else if s.prim == "sub" {
                s.child.as_ref().map_or(1, |c| {
                    if c.order == f64::INFINITY {
                        1
                    } else {
                        c.order as usize
                    }
                })
            } else if s.outline.is_some() {
                polygon
                    .as_ref()
                    .and_then(|p| p.regular.as_ref().map(|r| r.n))
                    .or_else(|| g.star.as_ref().map(|s| s.n))
                    .unwrap_or(if g.family == "segment" { 2 } else { 1 })
            } else {
                let cap = polygon
                    .as_ref()
                    .map(|p| p.vertices.len())
                    .or(g.sides)
                    .or_else(|| g.curve.as_ref().map(|c| c.n))
                    .unwrap_or(1)
                    .max(2);
                self.rotational_order(&[ShapeDef::new(1, s.prim.clone(), s.p.clone())], cap, work)?
            };
            let mut candidates = BTreeSet::new();
            if off {
                for n in divisors(count, work)? {
                    if n >= 2 {
                        candidates.insert(n);
                    }
                }
            } else {
                for l in 1..=count {
                    work.step()?;
                    for n in divisors(
                        l.checked_mul(own)
                            .ok_or("symmetry candidate count overflow")?,
                        work,
                    )? {
                        if n >= 2 {
                            candidates.insert(n);
                        }
                    }
                }
            }
            if let Some(current) = &mut best {
                current.retain(|n| candidates.contains(n));
            } else {
                best = Some(candidates);
            }
            if best.as_ref().is_some_and(|v| v.is_empty()) {
                break;
            }
        }
        Ok(best.map(|values| values.into_iter().rev().collect()))
    }
    pub fn rotation_order(
        &mut self,
        body: &SymmetryGeometry,
        work: &mut GeometryWork<'_>,
    ) -> Result<f64, String> {
        if body.shapes.is_empty() {
            return Ok(1.0);
        }
        let Some(candidates) = self.rotation_candidates(body, work)? else {
            return Ok(f64::INFINITY);
        };
        for n in candidates {
            let mut accepted = true;
            for k in 1..n {
                work.step()?;
                if !self.geometry_matches(
                    body,
                    body,
                    k as f64 * TAU / n as f64,
                    false,
                    SYMMETRY_TOLERANCE,
                    work,
                )? {
                    accepted = false;
                    break;
                }
            }
            if accepted {
                return Ok(n as f64);
            }
        }
        Ok(1.0)
    }
    pub fn reflection_axes(
        &mut self,
        body: &SymmetryGeometry,
        work: &mut GeometryWork<'_>,
    ) -> Result<Vec<f64>, String> {
        Ok(self
            .reflection_angles(body, body, work)?
            .into_iter()
            .map(|a| a / 2.0)
            .collect())
    }
    fn reflection_angles(
        &mut self,
        a: &SymmetryGeometry,
        b: &SymmetryGeometry,
        work: &mut GeometryWork<'_>,
    ) -> Result<Vec<f64>, String> {
        work.step()?;
        if a.opaque.is_some() || b.opaque.is_some() {
            return Ok(Vec::new());
        }
        let identity = (a.comparison_id, b.comparison_id);
        if let Some(result) = self.reflections.get(&identity).cloned() {
            self.reflection_windows.retain(|key| *key != identity);
            self.reflection_windows.push_back(identity);
            return Ok(result);
        }
        let mut candidates = Vec::new();
        for s in &a.shapes {
            work.step()?;
            let g = &s.geom;
            if continuous(s) {
                continue;
            }
            let class = match_class(s, work)?;
            for t in &b.shapes {
                work.step()?;
                if match_class(t, work)? != class {
                    continue;
                }
                let h = &t.geom;
                if let (Some(c), Some(d)) = (g.center, h.center)
                    && len(c) > INK_EPS
                    && len(d) > INK_EPS
                {
                    push_angle(&mut candidates, angle_of(c) + angle_of(d));
                    if len(c) > SYMMETRY_TOLERANCE && len(d) > SYMMETRY_TOLERANCE {
                        continue;
                    }
                }
                if s.prim == "sub" && s.child.is_some() && t.child.is_some() {
                    let same_w = fallback(&s.p, "w", 1.0) == fallback(&t.p, "w", 1.0);
                    let original = t.child.as_ref().unwrap();
                    let mut reflected;
                    let target = if same_w {
                        original.as_ref()
                    } else {
                        reflected = (**original).clone();
                        reflected.comparison_id = next_id();
                        for item in &mut reflected.shapes {
                            work.step()?;
                            let xf = Transform {
                                angle: 0.0,
                                mirror: true,
                            };
                            item.p = xf.params(item)?;
                            item.outline =
                                item.outline.as_ref().map(|g| transformed_outline(g, xf));
                            item.geom = if let Some(g) = &item.outline {
                                g.clone()
                            } else {
                                shape_geometry(&ShapeDef::new(
                                    1,
                                    item.prim.clone(),
                                    item.p.clone(),
                                ))?
                            };
                        }
                        &reflected
                    };
                    for angle in self.reflection_angles(s.child.as_ref().unwrap(), target, work)? {
                        push_angle(
                            &mut candidates,
                            fallback(&t.p, "w", 1.0) * if same_w { angle } else { -angle }
                                + value(&s.p, "rot")
                                + value(&t.p, "rot"),
                        );
                    }
                } else if g.family == "ray" {
                    let source = g.curves.iter().find_map(|c| {
                        if let Curve::Ray { d, .. } = c {
                            Some(*d)
                        } else {
                            None
                        }
                    });
                    let target = h.curves.iter().find_map(|c| {
                        if let Curve::Ray { d, .. } = c {
                            Some(*d)
                        } else {
                            None
                        }
                    });
                    if let (Some(p), Some(q)) = (source, target) {
                        push_angle(&mut candidates, angle_of(p) + angle_of(q));
                    }
                } else if let (Some(p), Some(q)) = (&g.curve, &h.curve) {
                    for j in 0..p.n {
                        work.step()?;
                        push_angle(&mut candidates, p.rot + q.rot + j as f64 * TAU / p.n as f64);
                    }
                } else if let Some(&p) = g.vertices.iter().find(|&&p| len(p) > SYMMETRY_TOLERANCE) {
                    for &q in &h.vertices {
                        work.step()?;
                        if len(q) > SYMMETRY_TOLERANCE {
                            push_angle(&mut candidates, angle_of(p) + angle_of(q));
                        }
                    }
                }
            }
            break;
        }
        if candidates.is_empty()
            && !a.shapes.is_empty()
            && self.rotation_candidates(a, work)?.is_none()
        {
            candidates.push(0.0);
        }
        let mut result = Vec::new();
        for angle in candidates {
            if self.geometry_matches(a, b, angle, true, SYMMETRY_TOLERANCE, work)? {
                result.push(angle);
            }
        }
        self.reflections.insert(identity, result.clone());
        self.reflection_windows.push_back(identity);
        while self.reflections.len() > 2048 {
            if let Some(old) = self.reflection_windows.pop_front() {
                self.reflections.remove(&old);
            } else {
                break;
            }
        }
        Ok(result)
    }
    pub fn same_sub_geometry(
        &mut self,
        a: &Params,
        b: &Params,
        ctx: &SymmetryContext,
        tol: f64,
        work: &mut GeometryWork<'_>,
    ) -> Result<bool, String> {
        work.step()?;
        if !near_v(center(a), center(b), tol) || !near(value(a, "r"), value(b, "r"), tol) {
            return Ok(false);
        }
        let same_w = fallback(a, "w", 1.0) == fallback(b, "w", 1.0);
        if same_w
            && a.get("did") == b.get("did")
            && angle_near(fallback(a, "rot", 0.0), fallback(b, "rot", 0.0), TAU, tol)
        {
            return Ok(true);
        }
        let x = sub_info(ctx, value(a, "did"));
        let y = sub_info(ctx, value(b, "did"));
        if let (Some(x), Some(y)) = (
            x.and_then(|s| s.geometry.as_ref()),
            y.and_then(|s| s.geometry.as_ref()),
        ) {
            return self.geometry_matches(
                x,
                y,
                fallback(b, "w", 1.0) * (fallback(a, "rot", 0.0) - fallback(b, "rot", 0.0)),
                !same_w,
                SYMMETRY_TOLERANCE,
                work,
            );
        }
        Ok(same_w
            && a.get("did") == b.get("did")
            && (x.is_some_and(|s| s.sym == f64::INFINITY)
                || angle_near(
                    fallback(a, "rot", 0.0),
                    fallback(b, "rot", 0.0),
                    TAU / x.map_or(1.0, |s| s.sym),
                    tol,
                )))
    }
    pub fn sub_orbit_members(
        &mut self,
        seed: &ShapeDef,
        shapes: &[ShapeDef],
        ctx: &SymmetryContext,
        n: f64,
        tol: f64,
        work: &mut GeometryWork<'_>,
    ) -> Result<Vec<String>, String> {
        if !n.is_finite() || n > shapes.len() as f64 {
            return Ok(Vec::new());
        }
        let mut ids = Vec::new();
        let mut i = 0;
        while (i as f64) < n {
            work.step()?;
            let p = transform_shape_params(seed, i as f64 * TAU / n, false)?;
            let mut target = None;
            for shape in shapes {
                if !ids.contains(&shape.id)
                    && self.same_sub_geometry(&p, &shape.p, ctx, tol, work)?
                {
                    target = Some(shape.id.clone());
                    break;
                }
            }
            let Some(id) = target else {
                return Ok(Vec::new());
            };
            ids.push(id);
            i += 1;
        }
        Ok(ids)
    }
    pub fn rotational_order(
        &mut self,
        shapes: &[ShapeDef],
        cap: usize,
        work: &mut GeometryWork<'_>,
    ) -> Result<usize, String> {
        let mut known = ContourIndex::new();
        let mut items = Vec::new();
        for shape in shapes {
            work.step()?;
            let item = primitive(&shape.prim, shape.p.clone())?;
            if !nested(&item) {
                let ink = physical(&item);
                if known.find_checked(&ink, work)?.is_some() {
                    continue;
                }
                known.add(ink);
            }
            items.push(item);
        }
        if items.is_empty() {
            return Ok(1);
        }
        for n in (2..=cap).rev() {
            if maps_items(
                &items,
                Transform {
                    angle: TAU / n as f64,
                    mirror: false,
                },
                work,
            )? {
                return Ok(n);
            }
        }
        Ok(1)
    }
    /// Standalone primitive-view mirrorAxis from symmetry.ts, used alongside
    /// the assembled recursive body's independent reflection-axis proof.
    pub fn mirror_axis(
        &mut self,
        shapes: &[ShapeDef],
        work: &mut GeometryWork<'_>,
    ) -> Result<Option<f64>, String> {
        let mut known = ContourIndex::new();
        let mut items = Vec::new();
        for shape in shapes {
            work.step()?;
            let item = primitive(&shape.prim, shape.p.clone())?;
            if !nested(&item) {
                let ink = physical(&item);
                if known.find_checked(&ink, work)?.is_some() {
                    continue;
                }
                known.add(ink);
            }
            items.push(item);
        }
        if items.is_empty() {
            return Ok(None);
        }
        let mut candidates = Vec::new();
        let push = |candidates: &mut Vec<f64>, a: f64| {
            let m = mod_angle(a, std::f64::consts::PI);
            if !candidates
                .iter()
                .any(|&c| (c - m).abs() < 1e-4 || (c - m).abs() > std::f64::consts::PI - 1e-4)
            {
                candidates.push(m);
            }
        };
        for shape in shapes {
            work.step()?;
            let g = shape_geometry(shape)?;
            if let Some(c) = g.center
                && len(c) > EPS
            {
                push(&mut candidates, angle_of(c));
            }
            if (g.family == "polygon" || g.family == "star")
                && g.sides.is_some()
                && let Some(&p) = g.vertices.iter().find(|&&p| len(p) > EPS)
            {
                for &q in &g.vertices {
                    if len(q) > EPS {
                        push(&mut candidates, (angle_of(p) + angle_of(q)) / 2.0);
                    }
                }
            }
            if g.family == "segment" && g.vertices.len() == 2 {
                let angle = angle_of(sub(g.vertices[1], g.vertices[0]));
                push(&mut candidates, angle);
                push(&mut candidates, angle + std::f64::consts::PI / 2.0);
            }
            if g.family == "ray" {
                push(&mut candidates, value(&shape.p, "a"));
            }
            if g.family == "curve"
                && let Some(curve) = &g.curve
                && curve.kind != "spiral"
            {
                for j in 0..curve.n {
                    work.step()?;
                    push(
                        &mut candidates,
                        curve.rot + j as f64 * std::f64::consts::PI / curve.n as f64,
                    );
                }
            }
            if g.family == "arc"
                && let Some(arc) = &g.arc
            {
                let angle = angle_of(sub(arc.p1, arc.p0));
                push(&mut candidates, angle + std::f64::consts::PI / 2.0);
                push(&mut candidates, angle);
            }
            if candidates.len() > 96 {
                break;
            }
        }
        if candidates.is_empty() {
            candidates.push(std::f64::consts::PI / 2.0);
        }
        for axis in candidates {
            if maps_items(
                &items,
                Transform {
                    angle: axis * 2.0,
                    mirror: true,
                },
                work,
            )? {
                return Ok(Some(axis));
            }
        }
        Ok(None)
    }
}

fn divisors(n: usize, work: &mut GeometryWork<'_>) -> Result<Vec<usize>, String> {
    let mut result = Vec::new();
    let mut d = 1;
    while d <= n / d {
        work.step()?;
        if n.is_multiple_of(d) {
            result.push(d);
            if d != n / d {
                result.push(n / d);
            }
        }
        d += 1;
    }
    Ok(result)
}
fn push_angle(candidates: &mut Vec<f64>, angle: f64) {
    let angle = mod_angle(angle, TAU);
    if !candidates
        .iter()
        .any(|old| number_key(*old) == number_key(angle))
    {
        candidates.push(angle);
    }
}

fn assembled_straight(
    shapes: &[ShapeDef],
    items: Vec<SymmetryShape>,
    boundaries: Option<&BoundaryIndex>,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<SymmetryShape>, String> {
    let ordinary: Vec<_> = items
        .iter()
        .map(|s| {
            s.child.is_none()
                && !nested(s)
                && s.geom.arc.is_none()
                && s.geom.curve.is_none()
                && !s.geom.curves.is_empty()
                && s.geom
                    .curves
                    .iter()
                    .all(|c| matches!(c, Curve::Segment { .. }))
        })
        .collect();
    if !ordinary.iter().any(|v| *v) {
        return Ok(items);
    }
    let spans = if let Some(boundaries) = boundaries {
        boundaries.strokes.iter().map(|s| s.span.clone()).collect()
    } else {
        let sources = shapes
            .iter()
            .zip(&items)
            .zip(&ordinary)
            .filter(|(_, keep)| **keep)
            .map(|((s, item), _)| ShapeSource {
                id: s.id.clone(),
                geom: item.geom.clone(),
                nested: false,
            })
            .collect::<Vec<_>>();
        straight_spans_checked(&sources, work)?
    };
    let mut result = Vec::new();
    for span in spans {
        work.step()?;
        result.push(primitive(
            "segment",
            BTreeMap::from([
                ("x1".into(), span.a.x),
                ("y1".into(), span.a.y),
                ("x2".into(), span.b.x),
                ("y2".into(), span.b.y),
            ]),
        )?);
    }
    result.extend(
        items
            .into_iter()
            .zip(ordinary)
            .filter_map(|(s, ordinary)| (!ordinary).then_some(s)),
    );
    Ok(result)
}
fn assembled_circular(
    items: Vec<SymmetryShape>,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<SymmetryShape>, String> {
    if !items.iter().any(|s| s.geom.arc.is_some() && !nested(s)) {
        return Ok(items);
    }
    let circular: Vec<_> = items
        .iter()
        .map(|s| {
            s.child.is_none()
                && !nested(s)
                && (s.geom.arc.is_some()
                    || !s.geom.curves.is_empty()
                        && s.geom
                            .curves
                            .iter()
                            .all(|c| matches!(c, Curve::Circle { .. })))
        })
        .collect();
    let sources = items
        .iter()
        .zip(&circular)
        .filter(|(_, keep)| **keep)
        .enumerate()
        .map(|(i, (s, _))| ShapeSource {
            id: format!("symmetry:{i}"),
            geom: s.geom.clone(),
            nested: false,
        })
        .collect::<Vec<_>>();
    let paths = circular_paths_checked(&sources, None, work)?;
    let proved: Vec<_> = paths.iter().flat_map(|p| p.curves.clone()).collect();
    let mut consumed = Vec::new();
    for (item, eligible) in items.iter().zip(&circular) {
        let mut yes = *eligible;
        if yes {
            for c in &item.geom.curves {
                if !covered_checked(c, &proved, INK_EPS, work)? {
                    yes = false;
                    break;
                }
            }
        }
        consumed.push(yes);
    }
    let mut result = Vec::new();
    for p in paths {
        work.step()?;
        let params = if p.closed {
            BTreeMap::from([
                ("cx".into(), p.c.x),
                ("cy".into(), p.c.y),
                ("r".into(), p.r),
            ])
        } else {
            BTreeMap::from([
                ("x1".into(), p.c.x + p.r * crate::math::cos(p.start)),
                ("y1".into(), p.c.y + p.r * crate::math::sin(p.start)),
                (
                    "x2".into(),
                    p.c.x + p.r * crate::math::cos(p.start + p.sweep),
                ),
                (
                    "y2".into(),
                    p.c.y + p.r * crate::math::sin(p.start + p.sweep),
                ),
                (
                    "h".into(),
                    -2.0 * p.r * crate::math::sin(p.sweep / 4.0).powi(2),
                ),
            ])
        };
        result.push(primitive(if p.closed { "circle" } else { "arc" }, params)?);
    }
    result.extend(
        items
            .into_iter()
            .zip(consumed)
            .filter_map(|(s, yes)| (!yes).then_some(s)),
    );
    Ok(result)
}
fn body_key(root: &SymmetryGeometry, work: &mut GeometryWork<'_>) -> Result<String, String> {
    fn visit(
        body: &SymmetryGeometry,
        indices: &mut BTreeMap<usize, usize>,
        bodies: &mut Vec<serde_json::Value>,
        work: &mut GeometryWork<'_>,
    ) -> Result<usize, String> {
        work.step()?;
        let pointer = body as *const SymmetryGeometry as usize;
        if let Some(&index) = indices.get(&pointer) {
            return Ok(index);
        }
        let index = bodies.len();
        indices.insert(pointer, index);
        bodies.push(serde_json::Value::Null);
        let mut shapes = Vec::new();
        for s in &body.shapes {
            work.step()?;
            let child = if let Some(child) = &s.child {
                Some(visit(child, indices, bodies, work)?)
            } else {
                None
            };
            shapes.push(serde_json::json!([s.prim, s.p, s.outline, child]));
        }
        let order = if body.order == f64::INFINITY {
            "Infinity".into()
        } else {
            body.order.to_string()
        };
        bodies[index] = serde_json::json!([body.opaque, order, shapes]);
        Ok(index)
    }
    let mut bodies = Vec::new();
    visit(root, &mut BTreeMap::new(), &mut bodies, work)?;
    serde_json::to_string(&bodies).map_err(|e| e.to_string())
}

struct Matcher<'a, 'b> {
    engine: &'a mut SymmetryEngine,
    a: &'b SymmetryGeometry,
    b: &'b SymmetryGeometry,
    xf: Transform,
    tol: f64,
    groups: BTreeMap<String, Vec<usize>>,
    classes: Vec<String>,
    params: Vec<Option<Params>>,
    ink: Vec<Option<Contour>>,
    edges: BTreeMap<(usize, usize), bool>,
    owners: Vec<Option<usize>>,
}
impl<'a, 'b> Matcher<'a, 'b> {
    fn new(
        engine: &'a mut SymmetryEngine,
        a: &'b SymmetryGeometry,
        b: &'b SymmetryGeometry,
        xf: Transform,
        tol: f64,
        work: &mut GeometryWork<'_>,
    ) -> Result<Self, String> {
        let mut groups: BTreeMap<String, Vec<usize>> = BTreeMap::new();
        for (i, s) in b.shapes.iter().enumerate() {
            groups.entry(match_class(s, work)?).or_default().push(i);
        }
        let classes = a
            .shapes
            .iter()
            .map(|s| match_class(s, work))
            .collect::<Result<_, _>>()?;
        Ok(Self {
            engine,
            a,
            b,
            xf,
            tol,
            groups,
            classes,
            params: vec![None; a.shapes.len()],
            ink: vec![None; a.shapes.len()],
            edges: BTreeMap::new(),
            owners: vec![None; b.shapes.len()],
        })
    }
    fn matches(&mut self, i: usize, j: usize, work: &mut GeometryWork<'_>) -> Result<bool, String> {
        work.step()?;
        if let Some(&result) = self.edges.get(&(i, j)) {
            return Ok(result);
        }
        let (a, b) = (&self.a.shapes[i], &self.b.shapes[j]);
        let x = radial_extent(a);
        let y = radial_extent(b);
        if x != y && (x - y).abs() > self.tol * 4.0 {
            self.edges.insert((i, j), false);
            return Ok(false);
        }
        if self.params[i].is_none() {
            self.params[i] = Some(self.xf.params(a)?);
        }
        let p = self.params[i].as_ref().unwrap();
        let result = if a.prim != "sub" && b.prim != "sub" {
            if a.outline.is_none()
                && b.outline.is_none()
                && a.prim == b.prim
                && primitive_same(&a.prim, p, &b.p, self.tol)
            {
                true
            } else if !nested(a) && !nested(b) {
                if self.ink[i].is_none() {
                    let g = if let Some(g) = &a.outline {
                        transformed_outline(g, self.xf)
                    } else {
                        shape_geometry(&ShapeDef::new(1, a.prim.clone(), p.clone()))?
                    };
                    self.ink[i] = Some(contour(&g.curves));
                }
                same_contour_checked(self.ink[i].as_ref().unwrap(), &physical(b), self.tol, work)?
            } else {
                false
            }
        } else if a.prim != b.prim
            || !near_v(center(p), center(&b.p), self.tol)
            || !near(value(p, "r"), value(&b.p, "r"), self.tol)
        {
            false
        } else if let (Some(x), Some(y)) = (&a.child, &b.child) {
            let bw = fallback(&b.p, "w", 1.0);
            self.engine.geometry_matches(
                x,
                y,
                bw * (value(p, "rot") - value(&b.p, "rot")),
                fallback(p, "w", 1.0) != bw,
                SYMMETRY_TOLERANCE,
                work,
            )?
        } else {
            false
        };
        self.edges.insert((i, j), result);
        Ok(result)
    }
    fn assign(
        &mut self,
        i: usize,
        visited: &mut BTreeSet<usize>,
        work: &mut GeometryWork<'_>,
    ) -> Result<bool, String> {
        work.step()?;
        let count = self.groups.get(&self.classes[i]).map_or(0, Vec::len);
        for k in 0..count {
            let j = self.groups[&self.classes[i]][k];
            if self.owners[j].is_none() && !visited.contains(&j) && self.matches(i, j, work)? {
                visited.insert(j);
                self.owners[j] = Some(i);
                return Ok(true);
            }
        }
        for k in 0..count {
            let j = self.groups[&self.classes[i]][k];
            if visited.contains(&j) || !self.matches(i, j, work)? {
                continue;
            }
            visited.insert(j);
            if self.owners[j].is_none() || self.assign(self.owners[j].unwrap(), visited, work)? {
                self.owners[j] = Some(i);
                return Ok(true);
            }
        }
        Ok(false)
    }
}

fn maps_items(
    items: &[SymmetryShape],
    xf: Transform,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    let params = items
        .iter()
        .map(|s| xf.params(s))
        .collect::<Result<Vec<_>, _>>()?;
    let inks: Vec<_> = items.iter().map(physical).collect();
    let mut moved = vec![None; items.len()];
    let mut owners = vec![None; items.len()];
    struct LocalMatch<'a> {
        items: &'a [SymmetryShape],
        params: &'a [Params],
        inks: &'a [Contour],
        moved: &'a mut [Option<Contour>],
        owners: &'a mut [Option<usize>],
    }
    impl LocalMatch<'_> {
        fn assign(
            &mut self,
            index: usize,
            visited: &mut BTreeSet<usize>,
            work: &mut GeometryWork<'_>,
        ) -> Result<bool, String> {
            for i in 0..self.items.len() {
                work.step()?;
                if visited.contains(&i) {
                    continue;
                }
                let it = &self.items[index];
                let other = &self.items[i];
                let p = &self.params[index];
                let matched = other.prim == it.prim
                    && primitive_same(&it.prim, &other.p, p, SYMMETRY_TOLERANCE);
                if !matched {
                    if nested(it) || nested(other) {
                        continue;
                    }
                    if self.moved[index].is_none() {
                        self.moved[index] = Some(contour(
                            &shape_geometry(&ShapeDef::new(1, it.prim.clone(), p.clone()))?.curves,
                        ));
                    }
                    if !same_contour_checked(
                        self.moved[index].as_ref().unwrap(),
                        &self.inks[i],
                        SYMMETRY_TOLERANCE,
                        work,
                    )? {
                        continue;
                    }
                }
                visited.insert(i);
                if self.owners[i].is_none()
                    || self.assign(self.owners[i].unwrap(), visited, work)?
                {
                    self.owners[i] = Some(index);
                    return Ok(true);
                }
            }
            Ok(false)
        }
    }
    let mut matcher = LocalMatch {
        items,
        params: &params,
        inks: &inks,
        moved: &mut moved,
        owners: &mut owners,
    };
    for i in 0..items.len() {
        if !matcher.assign(i, &mut BTreeSet::new(), work)? {
            return Ok(false);
        }
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;

    #[test]
    fn interrupted_comparisons_do_not_accumulate_empty_lru_windows() {
        let shape = ShapeDef::new(
            1,
            "circle",
            BTreeMap::from([("cx".into(), 0.0), ("cy".into(), 0.0), ("r".into(), 0.5)]),
        );
        let mut engine = SymmetryEngine::default();
        let body = engine
            .build_uncached(
                &[shape],
                &SymmetryContext::default(),
                None,
                &mut GeometryWork::new(None, 100_000),
            )
            .unwrap();
        let retained = engine.windows.len();
        for i in 0..1024 {
            // Enter geometry_matches, then interrupt class construction. The
            // previous implementation retained each empty candidate bucket.
            let tol = 0.001 + i as f64 * 1e-8;
            assert!(
                engine
                    .geometry_matches(
                        &body,
                        &body,
                        0.0,
                        false,
                        tol,
                        &mut GeometryWork::new(None, 1)
                    )
                    .unwrap_err()
                    .contains("budget")
            );
            let cancelled = AtomicBool::new(true);
            assert!(
                engine
                    .geometry_matches(
                        &body,
                        &body,
                        0.0,
                        false,
                        tol,
                        &mut GeometryWork::new(Some(&cancelled), usize::MAX)
                    )
                    .unwrap_err()
                    .contains("cancelled")
            );
        }
        assert_eq!(engine.windows.len(), retained);
        assert_eq!(engine.windows.len(), engine.comparisons.len());
        assert!(engine.comparisons.values().all(|memo| !memo.is_empty()));
    }
}
