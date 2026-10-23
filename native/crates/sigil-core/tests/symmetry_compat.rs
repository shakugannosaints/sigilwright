use serde::Deserialize;
use serde_json::Value;
use sigil_core::{
    contour::GeometryWork,
    document::{Params, ShapeDef},
    symmetry::{SubGeometry, SymmetryContext, SymmetryEngine, SymmetryGeometry, primitive_same},
};
use std::{
    collections::BTreeMap,
    sync::{Arc, atomic::AtomicBool},
};

#[derive(Deserialize)]
struct Spec {
    shapes: Vec<ShapeDef>,
    #[serde(default)]
    children: BTreeMap<u64, Child>,
}
#[derive(Deserialize)]
struct Child {
    body: Option<Spec>,
    sym: Option<f64>,
}
#[derive(Deserialize)]
struct Query {
    angle: f64,
    mirror: bool,
    tol: f64,
    expected: bool,
}
#[derive(Deserialize)]
struct Standalone {
    cap: usize,
    order: usize,
    axis: Option<f64>,
}
#[derive(Deserialize)]
struct BodyRow {
    label: String,
    spec: Spec,
    expected: Value,
    axes: Vec<f64>,
    matches: Vec<Query>,
    standalone: Standalone,
}
#[derive(Deserialize)]
struct PairRow {
    label: String,
    a: Spec,
    b: Spec,
    queries: Vec<Query>,
}
#[derive(Deserialize)]
struct Equality {
    label: String,
    prim: String,
    a: Params,
    b: Params,
    tol: f64,
    expected: bool,
}
#[derive(Deserialize)]
struct SubTest {
    a: Params,
    b: Params,
    tol: f64,
    expected: bool,
}
#[derive(Deserialize)]
struct Orbit {
    seed: ShapeDef,
    shapes: Vec<ShapeDef>,
    children: BTreeMap<u64, Child>,
    n: f64,
    tol: f64,
    expected: Vec<String>,
}
#[derive(Deserialize)]
struct Fixture {
    bodies: Vec<BodyRow>,
    pairs: Vec<PairRow>,
    equalities: Vec<Equality>,
    children: BTreeMap<u64, Child>,
    #[serde(rename = "subTests")]
    sub_tests: Vec<SubTest>,
    orbit: Orbit,
}
fn fixture() -> Fixture {
    serde_json::from_str(include_str!("symmetry_vectors.json")).unwrap()
}
fn context(
    engine: &mut SymmetryEngine,
    children: &BTreeMap<u64, Child>,
    work: &mut GeometryWork<'_>,
) -> SymmetryContext {
    SymmetryContext {
        sub: children
            .iter()
            .map(|(&did, child)| {
                let geometry = child.body.as_ref().map(|s| build(engine, s, work));
                let sym = geometry
                    .as_ref()
                    .map_or(child.sym.unwrap_or(f64::INFINITY), |g| g.order);
                (did, SubGeometry { geometry, sym })
            })
            .collect(),
    }
}
fn build(
    engine: &mut SymmetryEngine,
    spec: &Spec,
    work: &mut GeometryWork<'_>,
) -> Arc<SymmetryGeometry> {
    let ctx = context(engine, &spec.children, work);
    engine
        .build_uncached(&spec.shapes, &ctx, None, work)
        .unwrap()
}
fn equivalent(actual: &Value, expected: &Value, path: &str) {
    match (actual, expected) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            assert!(
                (a - b).abs() <= 5e-11 * a.abs().max(b.abs()).max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "{path} array length");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                equivalent(a, b, &format!("{path}/{i}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "{path} object keys");
            for (k, v) in b {
                equivalent(&a[k], v, &format!("{path}/{k}"));
            }
        }
        _ => assert_eq!(actual, expected, "{path}"),
    }
}

#[test]
fn recursive_assembled_symmetry_and_all_proved_axes_match_actual_typescript() {
    let fixture = fixture();
    assert!(fixture.bodies.len() >= 20);
    for row in fixture.bodies {
        let mut engine = SymmetryEngine::default();
        let mut work = GeometryWork::new(None, 50_000_000);
        let body = build(&mut engine, &row.spec, &mut work);
        equivalent(
            &serde_json::to_value(&body).unwrap(),
            &row.expected,
            &row.label,
        );
        equivalent(
            &serde_json::to_value(engine.reflection_axes(&body, &mut work).unwrap()).unwrap(),
            &serde_json::to_value(row.axes).unwrap(),
            &format!("{}/axes", row.label),
        );
        for q in row.matches {
            assert_eq!(
                engine
                    .geometry_matches(&body, &body, q.angle, q.mirror, q.tol, &mut work)
                    .unwrap(),
                q.expected,
                "{}/match {} {}",
                row.label,
                q.angle,
                q.mirror
            );
        }
        assert_eq!(
            engine
                .rotational_order(&row.spec.shapes, row.standalone.cap, &mut work)
                .unwrap(),
            row.standalone.order,
            "{}/standalone order",
            row.label
        );
        equivalent(
            &serde_json::to_value(engine.mirror_axis(&row.spec.shapes, &mut work).unwrap())
                .unwrap(),
            &serde_json::to_value(row.standalone.axis).unwrap(),
            &format!("{}/standalone mirror", row.label),
        );
    }
}
#[test]
fn bijective_cross_body_matching_uses_exact_child_geometry_and_opaque_identity() {
    for row in fixture().pairs {
        let mut engine = SymmetryEngine::default();
        let mut work = GeometryWork::new(None, 20_000_000);
        let a = build(&mut engine, &row.a, &mut work);
        let b = build(&mut engine, &row.b, &mut work);
        for q in row.queries {
            assert_eq!(
                engine
                    .geometry_matches(&a, &b, q.angle, q.mirror, q.tol, &mut work)
                    .unwrap(),
                q.expected,
                "{}/match {} {}",
                row.label,
                q.angle,
                q.mirror
            );
        }
    }
}
#[test]
fn every_primitive_parameter_predicate_matches_original_tolerance_branches() {
    let rows = fixture().equalities;
    assert!(rows.len() >= 315);
    for row in rows {
        assert_eq!(
            primitive_same(&row.prim, &row.a, &row.b, row.tol),
            row.expected,
            "{}",
            row.label
        );
    }
}
#[test]
fn reference_duplicates_aliases_and_orbits_match_typescript() {
    let f = fixture();
    let mut engine = SymmetryEngine::default();
    let mut work = GeometryWork::new(None, 20_000_000);
    let ctx = context(&mut engine, &f.children, &mut work);
    for (i, q) in f.sub_tests.into_iter().enumerate() {
        assert_eq!(
            engine
                .same_sub_geometry(&q.a, &q.b, &ctx, q.tol, &mut work)
                .unwrap(),
            q.expected,
            "sub query {i}"
        );
    }
    let orbit = f.orbit;
    let ctx = context(&mut engine, &orbit.children, &mut work);
    assert_eq!(
        engine
            .sub_orbit_members(
                &orbit.seed,
                &orbit.shapes,
                &ctx,
                orbit.n,
                orbit.tol,
                &mut work
            )
            .unwrap(),
        orbit.expected
    );
}
#[test]
fn cached_bodies_preserve_the_uncached_proof_and_cancel_in_recursive_work() {
    let f = fixture();
    let spec = &f.bodies[11].spec;
    let mut engine = SymmetryEngine::default();
    let mut work = GeometryWork::new(None, 20_000_000);
    let ctx = context(&mut engine, &spec.children, &mut work);
    let a = engine
        .build(&spec.shapes, &ctx, None, None, &mut work)
        .unwrap();
    let b = engine
        .build(&spec.shapes, &ctx, None, None, &mut work)
        .unwrap();
    equivalent(
        &serde_json::to_value(&a).unwrap(),
        &serde_json::to_value(&b).unwrap(),
        "cached body",
    );
    let cancelled = AtomicBool::new(true);
    assert!(
        engine
            .geometry_matches(
                &a,
                &b,
                0.0,
                false,
                0.002,
                &mut GeometryWork::new(Some(&cancelled), usize::MAX)
            )
            .unwrap_err()
            .contains("cancelled")
    );
    assert!(
        engine
            .build(
                &spec.shapes,
                &ctx,
                None,
                None,
                &mut GeometryWork::new(None, 0)
            )
            .unwrap_err()
            .contains("budget")
    );
}
