use serde::Deserialize;
use serde_json::Value;
use sigil_core::{
    document::SigilDoc,
    fresh_chain::{FreshChainError, fresh_triangle_chain},
    number::LayeredNumber,
};

#[derive(Deserialize)]
struct Row {
    label: String,
    doc: SigilDoc,
    seconds: f64,
    expected: Value,
}

#[test]
fn triangle_condenser_rates_match_actual_fresh_typescript_game() {
    let fixture: Value = serde_json::from_str(include_str!("fresh_chain_vectors.json")).unwrap();
    let rows: Vec<Row> = serde_json::from_value(fixture["rows"].clone()).unwrap();
    assert_eq!(rows.len(), 198);
    let mut supported = 0;
    let mut explicit_transition = 0;
    for row in rows {
        let result = fresh_triangle_chain(&row.doc, row.seconds);
        if row.doc.shapes[0].p["R"] == 0.999 && !row.doc.shapes[0].guide {
            assert!(
                matches!(result, Err(FreshChainError::Unsupported(_))),
                "{}",
                row.label
            );
            explicit_transition += 1;
            continue;
        }
        let result = result.unwrap_or_else(|e| panic!("{}: {e}", row.label));
        assert_eq!(
            result.active,
            row.expected["active"].as_bool().unwrap(),
            "{}",
            row.label
        );
        for (key, actual) in [
            ("geometric_fire", result.geometric_fire),
            ("geometric_total", result.geometric_total),
            ("global_multiplier", result.global_multiplier),
            ("eta", result.eta),
            ("capacity", result.capacity),
            ("precision", result.precision),
        ] {
            let expected = row.expected[key].as_f64().unwrap();
            assert!(
                (actual - expected).abs() < 2e-12,
                "{} {key}: {actual} != {expected}",
                row.label
            );
        }
        for (key, actual) in [
            ("mana_per_second", result.mana_per_second),
            ("mana_gain", result.mana_gain),
        ] {
            let expected = LayeredNumber::parse(row.expected[key].as_str().unwrap()).unwrap();
            assert_eq!(actual.layer, expected.layer, "{} {key} layer", row.label);
            assert!(
                (actual.mag - expected.mag).abs() < 2e-12 * expected.mag.max(1.0),
                "{} {key}: {actual} != {expected}",
                row.label
            );
        }
        supported += 1;
    }
    assert_eq!(supported, 189);
    assert_eq!(explicit_transition, 9);
}
