use serde::Deserialize;
use serde_json::Value;
use sigil_core::{
    document::{ShapeDef, SigilDoc},
    geometry::{ShapeGeometry, resolve_document, shape_geometry},
};
use std::sync::atomic::AtomicBool;

#[derive(Deserialize)]
struct PrimitiveRow {
    label: String,
    shape: ShapeDef,
    expected: ShapeGeometry,
}
#[derive(Deserialize)]
struct BindingRow {
    label: String,
    doc: SigilDoc,
    expected: ShapeDef,
}
#[derive(Deserialize)]
struct Fixture {
    primitives: Vec<PrimitiveRow>,
    bindings: Vec<BindingRow>,
}

fn equivalent(actual: &Value, expected: &Value, path: &str) {
    match (actual, expected) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            let tolerance = 5e-12 * a.abs().max(b.abs()).max(1.0);
            assert!(
                (a - b).abs() <= tolerance,
                "{path}: {a} != {b} (tolerance {tolerance})"
            );
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "array length {path}");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                equivalent(a, b, &format!("{path}/{i}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "object keys {path}");
            for (key, value) in b {
                equivalent(&a[key], value, &format!("{path}/{key}"));
            }
        }
        _ => assert_eq!(actual, expected, "{path}"),
    }
}

#[test]
fn primitive_facts_match_current_typescript_definitions() {
    let fixture: Fixture = serde_json::from_str(include_str!("geometry_vectors.json")).unwrap();
    assert!(fixture.primitives.len() >= 50);
    for row in fixture.primitives {
        let actual = shape_geometry(&row.shape).unwrap_or_else(|e| panic!("{}: {e}", row.label));
        equivalent(
            &serde_json::to_value(actual).unwrap(),
            &serde_json::to_value(row.expected).unwrap(),
            &row.label,
        );
    }
}

#[test]
fn every_construction_derives_the_same_parameters_as_typescript() {
    let fixture: Fixture = serde_json::from_str(include_str!("geometry_vectors.json")).unwrap();
    assert!(fixture.bindings.len() >= 40);
    for row in fixture.bindings {
        let resolved = resolve_document(&row.doc, &AtomicBool::new(false))
            .unwrap_or_else(|e| panic!("{}: {e}", row.label));
        equivalent(
            &serde_json::to_value(resolved.shapes.last().unwrap()).unwrap(),
            &serde_json::to_value(row.expected).unwrap(),
            &row.label,
        );
    }
}
