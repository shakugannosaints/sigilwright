//! Content aliases and symmetry policy from sigil/sub-contract.ts and
//! symmetry-policy.ts. Economic outputs remain caller-owned typed data.
use crate::{
    contour::{GeometryWork, number_cmp},
    document::{Params, ShapeDef, SigilDoc},
    geometry::{Curve, Point, resolve_document, shape_geometry},
    math::{hypot2, js_round},
    number::js_ln,
    ordering::{json_stringify, number_string, utf16_compare},
    symmetry::{SubGeometry, SymmetryContext, SymmetryEngine, SymmetryGeometry},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    f64::consts::TAU,
    sync::atomic::{AtomicBool, Ordering},
};

/// The current graduation content graph has ten economic reference edges.
pub const IDENTITY_DEPTH: u8 = 10;
fn check(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("sub-contract cancelled".into())
    } else {
        Ok(())
    }
}
fn did_key(did: f64) -> String {
    format!("d{}", number_string(did))
}
fn value(p: &Params, key: &str) -> f64 {
    p.get(key).copied().unwrap_or(f64::NAN)
}
fn normalized_rotation(rot: f64, order: f64) -> f64 {
    if order == f64::INFINITY {
        0.0
    } else {
        let period = TAU / order;
        js_round((((rot % period) + period) % period) * 1e9) / 1e9
    }
}
fn point_key(p: Point) -> [f64; 2] {
    [js_round(p.x * 1e9) / 1e9, js_round(p.y * 1e9) / 1e9]
}
fn sorted_unique(mut parts: Vec<String>) -> Vec<String> {
    parts.sort_by(|a, b| utf16_compare(a, b));
    parts.dedup();
    parts
}

/// Pure child contracts can come from a finite reference program, a design
/// identity index, or an oracle adapter. Each placement asks identity before
/// rotation order, retaining the baseline's token interning sequence.
pub trait SubIdentityProvider {
    fn identity(&mut self, did: f64, cancel: &AtomicBool) -> Result<String, String>;
    fn rotation_order(&mut self, did: f64, cancel: &AtomicBool) -> Result<f64, String>;
}

/// Geometric content is independent of names, shape IDs and inscription aliases.
/// The caller supplies already bounded child identities for cyclic programs.
pub fn content_key(
    doc: &SigilDoc,
    children: &mut dyn SubIdentityProvider,
    cancel: &AtomicBool,
) -> Result<String, String> {
    let doc = resolve_document(doc, cancel)?;
    let mut parts = Vec::new();
    for shape in &doc.shapes {
        check(cancel)?;
        if shape.guide {
            continue;
        }
        if shape.prim != "sub" {
            let geom = shape_geometry(shape)?;
            let mut curves = Vec::new();
            for curve in geom.curves {
                check(cancel)?;
                let curve = match curve {
                    Curve::Circle { c, r } => {
                        json!(["circle", point_key(c), js_round(r * 1e9) / 1e9])
                    }
                    Curve::Ray { o, d } => {
                        let length = hypot2(d.x, d.y);
                        json!([
                            "ray",
                            point_key(o),
                            point_key(Point::new(d.x / length, d.y / length))
                        ])
                    }
                    Curve::Segment { a, b } => {
                        let mut points = [point_key(a), point_key(b)];
                        points.sort_by(|a, b| {
                            number_cmp(a[0], b[0]).then_with(|| number_cmp(a[1], b[1]))
                        });
                        json!(["seg", points])
                    }
                };
                curves.push(json_stringify(&curve));
            }
            parts.push(json_stringify(&json!([shape.prim, sorted_unique(curves)])));
        } else {
            let did = value(&shape.p, "did");
            let identity = children.identity(did, cancel)?;
            let order = children.rotation_order(did, cancel)?;
            let mut keys = shape.p.keys().collect::<Vec<_>>();
            keys.sort_by(|a, b| utf16_compare(a, b));
            let mut params = Vec::new();
            for key in keys {
                check(cancel)?;
                let v = if key == "did" {
                    Value::String(identity.clone())
                } else if key == "rot" {
                    json!(normalized_rotation(shape.p[key], order))
                } else {
                    json!(shape.p[key])
                };
                params.push(json!([key, v]));
            }
            parts.push(json_stringify(&json!([shape.prim, params])));
        }
    }
    Ok(json_stringify(&json!(sorted_unique(parts))))
}

/// Preserve Object.entries order supplied at the import boundary. The separate
/// lookup index serves membership only and cannot reorder token assignment.
#[derive(Clone, Debug)]
pub struct OrderedDesignLibrary {
    entries: Vec<(String, SigilDoc)>,
    lookup: BTreeMap<String, usize>,
}
impl OrderedDesignLibrary {
    pub fn new(entries: Vec<(String, SigilDoc)>) -> Result<Self, String> {
        let mut lookup = BTreeMap::new();
        for (i, (id, _)) in entries.iter().enumerate() {
            if lookup.insert(id.clone(), i).is_some() {
                return Err(format!("duplicate design library id: {id}"));
            }
        }
        Ok(Self { entries, lookup })
    }
    pub fn get(&self, id: &str) -> Option<&SigilDoc> {
        self.lookup.get(id).map(|&i| &self.entries[i].1)
    }
    pub fn entries(&self) -> &[(String, SigilDoc)] {
        &self.entries
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IdentityMode {
    Acyclic,
    Bounded,
}
#[derive(Clone, Debug)]
struct BoundedIdentity {
    identity: String,
    rotation: f64,
}
/// Acyclic signatures are interned eagerly in library order. A cycle switches
/// the whole index to the exact ten-edge algorithm, whose tokens are lazy and
/// therefore follow subsequent identity/rotation requests as in JavaScript.
pub struct DesignIdentities {
    library: OrderedDesignLibrary,
    mode: IdentityMode,
    keys: BTreeMap<String, String>,
    pool: BTreeMap<String, String>,
    active: BTreeSet<String>,
    orders: BTreeMap<String, f64>,
    finding: BTreeSet<String>,
    bounded: BTreeMap<(String, u8), BoundedIdentity>,
    cycle_seen: bool,
    engine: SymmetryEngine,
}
impl DesignIdentities {
    fn empty(library: OrderedDesignLibrary, mode: IdentityMode) -> Self {
        Self {
            library,
            mode,
            keys: BTreeMap::new(),
            pool: BTreeMap::new(),
            active: BTreeSet::new(),
            orders: BTreeMap::new(),
            finding: BTreeSet::new(),
            bounded: BTreeMap::new(),
            cycle_seen: false,
            engine: SymmetryEngine::default(),
        }
    }
    fn intern(&mut self, signature: String) -> String {
        if let Some(token) = self.pool.get(&signature) {
            return token.clone();
        }
        let token = match self.mode {
            IdentityMode::Acyclic => format!("g{}", self.pool.len()),
            IdentityMode::Bounded => format!("bounded:{}", self.pool.len()),
        };
        self.pool.insert(signature, token.clone());
        token
    }
    fn visit(&mut self, id: &str, cancel: &AtomicBool) -> Result<String, String> {
        check(cancel)?;
        if let Some(key) = self.keys.get(id) {
            return Ok(key.clone());
        }
        if self.active.contains(id) {
            self.cycle_seen = true;
            return Err("cyclic design library".into());
        }
        let Some(doc) = self.library.get(id).cloned() else {
            return Ok(format!("missing:{id}"));
        };
        self.active.insert(id.into());
        let result = content_key(&doc, self, cancel);
        self.active.remove(id);
        let token = self.intern(result?);
        self.keys.insert(id.into(), token.clone());
        Ok(token)
    }
    fn acyclic_rotation(&mut self, did: f64, cancel: &AtomicBool) -> Result<f64, String> {
        check(cancel)?;
        let id = did_key(did);
        if let Some(&order) = self.orders.get(&id) {
            return Ok(order);
        }
        if self.finding.contains(&id) {
            return Ok(1.0);
        }
        self.finding.insert(id.clone());
        let result = (|| {
            if let Some(doc) = self.library.get(&id).cloned() {
                let shapes = active_definitions(&doc, cancel)?;
                let (shapes, context) = identity_context(&shapes, self, cancel)?;
                let mut work = GeometryWork::new(Some(cancel), usize::MAX);
                self.engine
                    .build(&shapes, &context, None, None, &mut work)
                    .map(|geometry| geometry.order)
            } else {
                Ok(1.0)
            }
        })();
        self.finding.remove(&id);
        let order = result?;
        self.orders.insert(id, order);
        Ok(order)
    }
    fn visit_bounded(
        &mut self,
        did: f64,
        depth: u8,
        cancel: &AtomicBool,
    ) -> Result<BoundedIdentity, String> {
        check(cancel)?;
        let id = did_key(did);
        let key = (id.clone(), depth);
        if let Some(old) = self.bounded.get(&key) {
            return Ok(old.clone());
        }
        let Some(mut doc) = self.library.get(&id).cloned() else {
            return Ok(BoundedIdentity {
                identity: "missing".into(),
                rotation: 1.0,
            });
        };
        if depth == 0 {
            for shape in &mut doc.shapes {
                check(cancel)?;
                if shape.prim == "sub" {
                    shape.prim = "circle".into();
                    shape
                        .p
                        .retain(|key, _| matches!(key.as_str(), "cx" | "cy" | "r"));
                    shape.bind = None;
                }
            }
        }
        let signature = {
            let mut child = BoundedChildren { index: self, depth };
            content_key(&doc, &mut child, cancel)?
        };
        let identity = self.intern(signature);
        let shapes = active_definitions(&doc, cancel)?;
        let (shapes, context) = {
            let mut child = BoundedChildren { index: self, depth };
            identity_context(&shapes, &mut child, cancel)?
        };
        let mut work = GeometryWork::new(Some(cancel), usize::MAX);
        let rotation = self
            .engine
            .build(&shapes, &context, None, None, &mut work)?
            .order;
        let result = BoundedIdentity { identity, rotation };
        self.bounded.insert(key, result.clone());
        Ok(result)
    }
    pub fn library(&self) -> &OrderedDesignLibrary {
        &self.library
    }
    pub fn mode(&self) -> IdentityMode {
        self.mode
    }
}
impl SubIdentityProvider for DesignIdentities {
    fn identity(&mut self, did: f64, cancel: &AtomicBool) -> Result<String, String> {
        match self.mode {
            IdentityMode::Acyclic => self.visit(&did_key(did), cancel),
            IdentityMode::Bounded => Ok(self.visit_bounded(did, IDENTITY_DEPTH, cancel)?.identity),
        }
    }
    fn rotation_order(&mut self, did: f64, cancel: &AtomicBool) -> Result<f64, String> {
        match self.mode {
            IdentityMode::Acyclic => self.acyclic_rotation(did, cancel),
            IdentityMode::Bounded => Ok(self.visit_bounded(did, IDENTITY_DEPTH, cancel)?.rotation),
        }
    }
}
struct BoundedChildren<'a> {
    index: &'a mut DesignIdentities,
    depth: u8,
}
impl SubIdentityProvider for BoundedChildren<'_> {
    fn identity(&mut self, did: f64, cancel: &AtomicBool) -> Result<String, String> {
        if self.depth == 0 {
            Ok("terminal".into())
        } else {
            Ok(self
                .index
                .visit_bounded(did, self.depth - 1, cancel)?
                .identity)
        }
    }
    fn rotation_order(&mut self, did: f64, cancel: &AtomicBool) -> Result<f64, String> {
        if self.depth == 0 {
            Ok(1.0)
        } else {
            Ok(self
                .index
                .visit_bounded(did, self.depth - 1, cancel)?
                .rotation)
        }
    }
}
pub fn design_identities(
    library: OrderedDesignLibrary,
    cancel: &AtomicBool,
) -> Result<DesignIdentities, String> {
    check(cancel)?;
    let mut index = DesignIdentities::empty(library, IdentityMode::Acyclic);
    let ids = index
        .library
        .entries
        .iter()
        .map(|(id, _)| id.clone())
        .collect::<Vec<_>>();
    for id in ids {
        if let Err(error) = index.visit(&id, cancel) {
            if index.cycle_seen {
                check(cancel)?;
                return Ok(bounded_identities(index.library));
            }
            return Err(error);
        }
    }
    Ok(index)
}
/// Explicit finite graph identity index; also used by the cycle fallback.
pub fn bounded_identities(library: OrderedDesignLibrary) -> DesignIdentities {
    DesignIdentities::empty(library, IdentityMode::Bounded)
}
fn active_definitions(doc: &SigilDoc, cancel: &AtomicBool) -> Result<Vec<ShapeDef>, String> {
    Ok(resolve_document(doc, cancel)?
        .shapes
        .into_iter()
        .filter(|shape| !shape.guide)
        .collect())
}

fn identity_context(
    shapes: &[ShapeDef],
    children: &mut dyn SubIdentityProvider,
    cancel: &AtomicBool,
) -> Result<(Vec<ShapeDef>, SymmetryContext), String> {
    let mut tokens = BTreeMap::<String, f64>::new();
    let mut context = SymmetryContext::default();
    let mut resolved = Vec::with_capacity(shapes.len());
    for shape in shapes {
        check(cancel)?;
        let mut shape = shape.clone();
        if shape.prim == "sub" {
            let did = value(&shape.p, "did");
            let key = children.identity(did, cancel)?;
            let token = if let Some(&token) = tokens.get(&key) {
                token
            } else {
                let token = tokens.len() as f64;
                tokens.insert(key, token);
                token
            };
            let order = children.rotation_order(did, cancel)?;
            // Internal placement ids support every finite caller did while the
            // public geometry context keeps its safe-integer lookup contract.
            let internal_id = context.sub.len() as u64;
            context.sub.insert(
                internal_id,
                SubGeometry {
                    sym: order,
                    geometry: Some(SymmetryGeometry::opaque(order, token)),
                },
            );
            shape.p.insert("did".into(), internal_id as f64);
        }
        resolved.push(shape);
    }
    Ok((resolved, context))
}
/// Identity uses resolved definitions supplied by its caller, independently of
/// activity, progression and reward caps. This function preserves guide input;
/// design identities explicitly remove guides before invoking it.
pub fn identity_rotation_order(
    shapes: &[ShapeDef],
    children: &mut dyn SubIdentityProvider,
    engine: &mut SymmetryEngine,
    cancel: &AtomicBool,
) -> Result<f64, String> {
    let (shapes, context) = identity_context(shapes, children, cancel)?;
    let mut work = GeometryWork::new(Some(cancel), usize::MAX);
    Ok(engine
        .build(&shapes, &context, None, None, &mut work)?
        .order)
}

/// Caller data follows the source precedence: actual child geometry first,
/// legacy sub-symmetry second, then order one.
#[derive(Clone, Debug)]
pub struct CanonicalSubData {
    pub identity: String,
    pub geometry_order: Option<f64>,
    pub symmetry: Option<f64>,
}
pub trait CanonicalSubProvider {
    fn sub_data(&mut self, did: f64, cancel: &AtomicBool) -> Result<CanonicalSubData, String>;
}
/// Retain original metadata and shape IDs while canonicalizing content aliases.
pub fn canonical_sub_doc(
    doc: &SigilDoc,
    mut children: Option<&mut dyn CanonicalSubProvider>,
    cancel: &AtomicBool,
) -> Result<SigilDoc, String> {
    check(cancel)?;
    let mut result = doc.clone();
    let Some(children) = children.as_mut() else {
        return Ok(result);
    };
    let mut aliases = BTreeMap::new();
    for shape in &mut result.shapes {
        check(cancel)?;
        if shape.prim != "sub" {
            continue;
        }
        let original_did = value(&shape.p, "did");
        let child = children.sub_data(original_did, cancel)?;
        let did = *aliases.get(&child.identity).unwrap_or(&original_did);
        if !shape.guide {
            aliases.insert(child.identity, did);
        }
        let order = child.geometry_order.or(child.symmetry).unwrap_or(1.0);
        let rot = normalized_rotation(shape.p.get("rot").copied().unwrap_or(0.0), order);
        if did != original_did || shape.p.get("rot").is_none_or(|old| *old != rot) {
            shape.p.insert("did".into(), did);
            shape.p.insert("rot".into(), rot);
        }
    }
    Ok(result)
}
pub fn compress_sub_quality(q: f64, reference: f64) -> f64 {
    if q <= reference {
        q
    } else {
        reference * (1.0 + js_ln(q / reference))
    }
}

/// Global geometry includes finite child bodies; progression caps belong to the
/// caller's reward rules and are independent of these geometric facts.
pub fn global_rotation_order(
    sources: &[ShapeDef],
    ctx: &SymmetryContext,
    geometry: Option<&SymmetryGeometry>,
    engine: &mut SymmetryEngine,
    cancel: &AtomicBool,
) -> Result<f64, String> {
    check(cancel)?;
    if let Some(geometry) = geometry {
        return Ok(geometry.order);
    }
    let mut work = GeometryWork::new(Some(cancel), usize::MAX);
    Ok(engine.build(sources, ctx, None, None, &mut work)?.order)
}
pub fn global_mirror_axis(
    sources: &[ShapeDef],
    ctx: &SymmetryContext,
    geometry: Option<&SymmetryGeometry>,
    engine: &mut SymmetryEngine,
    cancel: &AtomicBool,
) -> Result<Option<f64>, String> {
    check(cancel)?;
    if let Some(geometry) = geometry {
        return Ok(geometry.axis);
    }
    let mut work = GeometryWork::new(Some(cancel), usize::MAX);
    Ok(engine.build(sources, ctx, None, None, &mut work)?.axis)
}
/// The independent frame contains only this layer's ordinary definitions.
pub fn nest_frame_rotation_order(
    sources: &[ShapeDef],
    geometry: Option<&SymmetryGeometry>,
    engine: &mut SymmetryEngine,
    cancel: &AtomicBool,
) -> Result<f64, String> {
    check(cancel)?;
    let mut work = GeometryWork::new(Some(cancel), usize::MAX);
    if let Some(geometry) = geometry {
        let frame = SymmetryGeometry::from_shapes(
            geometry
                .shapes
                .iter()
                .filter(|shape| shape.prim != "sub")
                .cloned()
                .collect(),
        );
        engine.rotation_order(&frame, &mut work)
    } else {
        let shapes = sources
            .iter()
            .filter(|shape| shape.prim != "sub" && !shape.guide)
            .cloned()
            .collect::<Vec<_>>();
        Ok(engine
            .build(&shapes, &SymmetryContext::default(), None, None, &mut work)?
            .order)
    }
}
