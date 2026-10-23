use serde_json::Value;
use sigil_core::ley::{LeyAnalysis, LeyContext, LeyPoint, LeyState, analyze_ley, build_ley_model};
use sigil_core::ley::{
    incidence::{LeyPattern, ley_witnesses},
    support::{LeyEvidence, settle_ley},
};
use std::sync::atomic::AtomicBool;

fn compare(actual: &Value, expected: &Value, path: &str) {
    match (actual, expected) {
        (Value::Number(a), Value::Number(b)) => {
            let a = a.as_f64().unwrap();
            let b = b.as_f64().unwrap();
            assert!(
                (a - b).abs() <= 1e-10 * b.abs().max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(
                a.len(),
                b.len(),
                "{path}: object keys {:?} != {:?}",
                a.keys().collect::<Vec<_>>(),
                b.keys().collect::<Vec<_>>()
            );
            for (key, value) in b {
                compare(
                    a.get(key)
                        .unwrap_or_else(|| panic!("{path}: missing key {key}")),
                    value,
                    &format!("{path}/{key}"),
                );
            }
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "{path}: array lengths differ");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                compare(a, b, &format!("{path}/{i}"));
            }
        }
        _ => assert_eq!(actual, expected, "{path}"),
    }
}
fn cases() -> Value {
    serde_json::from_str(include_str!("ley_vectors.json")).unwrap()
}
#[test]
fn whole_ley_geometry_multipliers_occupancy_named_proofs_and_spellcraft_match_typescript() {
    let fixtures = cases();
    let rows = fixtures["rows"].as_array().unwrap();
    assert_eq!(rows.len(), fixtures["count"].as_u64().unwrap() as usize);
    assert!(rows.len() > 200);
    let cancel = AtomicBool::new(false);
    for (index, row) in rows.iter().enumerate() {
        let state: LeyState = serde_json::from_value(row["state"].clone()).unwrap();
        let points: Vec<LeyPoint> = serde_json::from_value(row["points"].clone()).unwrap();
        let ctx: LeyContext = serde_json::from_value(row["ctx"].clone()).unwrap();
        let analysis = analyze_ley(&state, &points, &ctx, &cancel).unwrap();
        let actual = serde_json::to_value(&analysis).unwrap();
        compare(
            &actual,
            &row["expected"],
            &format!("case{index}:{}", row["id"]),
        );
        let preview = sigil_core::ley::spellcraft::analyze_spellcraft(
            &points,
            &state.lines,
            ctx.spellcraft.as_ref(),
            &cancel,
        )
        .unwrap();
        compare(
            &serde_json::to_value(preview).unwrap(),
            &row["previewExpected"],
            &format!("preview{index}:{}", row["id"]),
        );
        for point in &points {
            let attributed = analysis
                .by_family
                .values()
                .map(|family| family[&point.id])
                .sum::<f64>();
            assert!(
                (attributed - (analysis.mul[&point.id] - 1.0)).abs() < 1e-9,
                "bonus conservation {}",
                point.id
            );
        }
    }
}
#[test]
fn atom_competition_ties_and_diminishing_returns_match_typescript() {
    let fixtures = cases();
    let cancel = AtomicBool::new(false);
    for (index, row) in fixtures["settleRows"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
    {
        let points: Vec<LeyPoint> = serde_json::from_value(row["points"].clone()).unwrap();
        let evidence: Vec<LeyEvidence> = serde_json::from_value(row["evidence"].clone()).unwrap();
        let actual = settle_ley(&points, &evidence, &points, &cancel).unwrap();
        compare(
            &serde_json::to_value(actual).unwrap(),
            &row["expected"],
            &format!("settlement{index}"),
        );
    }
}
#[test]
fn exact_induced_incidence_witnesses_and_false_positives_match_typescript() {
    let fixtures = cases();
    let cancel = AtomicBool::new(false);
    for row in fixtures["incidenceRows"].as_array().unwrap() {
        let pattern: LeyPattern = serde_json::from_value(row["pattern"].clone()).unwrap();
        let memberships: Vec<Vec<usize>> =
            serde_json::from_value(row["memberships"].clone()).unwrap();
        let actual = ley_witnesses(
            &pattern,
            row["pointCount"].as_u64().unwrap() as usize,
            &memberships,
            &cancel,
        )
        .unwrap();
        compare(
            &serde_json::to_value(actual).unwrap(),
            &row["expected"],
            &format!("incidence{}", row["id"]),
        );
    }
}
#[test]
fn cancellation_and_invalid_points_return_errors() {
    let state = LeyState::default();
    let ctx = LeyContext::default();
    assert!(analyze_ley(&state, &[], &ctx, &AtomicBool::new(true)).is_err());
    let points = vec![LeyPoint {
        id: "broken".into(),
        x: f64::NAN,
        y: 0.0,
        generator: true,
    }];
    assert!(build_ley_model(&points, &[], &ctx, &AtomicBool::new(false)).is_err());
    let _: Option<LeyAnalysis> = None;
}
