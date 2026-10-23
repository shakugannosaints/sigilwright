use serde_json::Value;
use sigil_core::{
    amplifier_structure::{AmplifierStructureContext, StructureLaw, amplifier_structure},
    entities::BoundaryIndex,
    geometry::{Curve, Point},
};
use std::collections::BTreeMap;
use std::sync::atomic::AtomicBool;
fn compare(actual: &Value, expected: &Value, path: &str) {
    match (actual, expected) {
        (Value::Number(a), Value::Number(b)) => {
            let a = a.as_f64().unwrap();
            let b = b.as_f64().unwrap();
            assert!(
                (a - b).abs() <= 1e-10 * a.abs().max(b.abs()).max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "{path}: object keys");
            for (key, value) in b {
                compare(
                    a.get(key)
                        .unwrap_or_else(|| panic!("{path}: missing {key}")),
                    value,
                    &format!("{path}/{key}"),
                );
            }
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "{path}: array lengths");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                compare(a, b, &format!("{path}/{i}"));
            }
        }
        _ => assert_eq!(actual, expected, "{path}"),
    }
}
#[test]
fn complete_physical_wheels_proofs_and_research_shares_match_typescript() {
    let fixture: Value =
        serde_json::from_str(include_str!("amplifier_structure_vectors.json")).unwrap();
    let rows = fixture["rows"].as_array().unwrap();
    assert_eq!(rows.len(), fixture["count"].as_u64().unwrap() as usize);
    assert!(rows.len() > 45);
    let cancel = AtomicBool::new(false);
    let mut law_cases = BTreeMap::<String, usize>::new();
    for row in rows {
        let ctx: AmplifierStructureContext = serde_json::from_value(row["ctx"].clone()).unwrap();
        let index = BoundaryIndex {
            outlines: serde_json::from_value(row["outlines"].clone()).unwrap(),
            ..Default::default()
        };
        let actual = amplifier_structure(&index, &ctx, &cancel).unwrap();
        compare(
            &serde_json::to_value(&actual).unwrap(),
            &row["expected"],
            row["id"].as_str().unwrap(),
        );
        for law in row["expected"]["proofs"].as_object().unwrap().keys() {
            *law_cases.entry(law.clone()).or_default() += 1;
        }
        for share in row["shares"].as_array().unwrap() {
            let law: StructureLaw = serde_json::from_value(share["law"].clone()).unwrap();
            let strength = share["strength"].as_f64().unwrap();
            compare(
                &serde_json::to_value(actual.proof_shares(law, strength)).unwrap(),
                &share["expected"],
                &format!("shares/{}/{}", row["id"], share["law"]),
            );
        }
    }
    for law in ["wheel", "petals", "tangent", "align", "outlets"] {
        assert!(law_cases[law] > 0, "fixtures must exercise {law}");
    }
}
#[test]
fn cancelled_structure_analysis_returns_error_before_publishing_partial_facts() {
    let ctx = AmplifierStructureContext {
        tol: 0.001,
        active: Vec::new(),
        aliases: Default::default(),
        by_id_costs: Default::default(),
    };
    assert!(amplifier_structure(&BoundaryIndex::default(), &ctx, &AtomicBool::new(true)).is_err());
}

#[test]
fn nonfinite_intruding_curve_fails_the_same_clearance_comparison_as_javascript() {
    let fixture: Value =
        serde_json::from_str(include_str!("amplifier_structure_vectors.json")).unwrap();
    let row = fixture["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["id"] == "wheel")
        .unwrap();
    let mut ctx: AmplifierStructureContext = serde_json::from_value(row["ctx"].clone()).unwrap();
    let index = BoundaryIndex {
        outlines: serde_json::from_value(row["outlines"].clone()).unwrap(),
        ..Default::default()
    };
    let mut intrusion = ctx.active[0].clone();
    intrusion.id = "nonfiniteIntrusion".into();
    intrusion.family = "segment".into();
    intrusion.geom.curves = vec![Curve::Segment {
        a: Point::new(f64::NAN, 0.0),
        b: Point::new(f64::NAN, 1.0),
    }];
    ctx.active.push(intrusion);
    let result = amplifier_structure(&index, &ctx, &AtomicBool::new(false)).unwrap();
    assert!(result.wheels.is_empty());
    assert!(result.proofs.is_empty());
}
