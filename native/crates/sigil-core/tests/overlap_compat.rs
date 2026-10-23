use serde_json::Value;
use sigil_core::{
    features::Core,
    overlap::{core_overlap, overlap_highlights},
};
use std::sync::atomic::AtomicBool;
#[test]
fn physical_overlap_taxes_and_ordered_counterparts_match_actual_web() {
    let fixture: Value = serde_json::from_str(include_str!("overlap_vectors.json")).unwrap();
    for row in fixture["rows"].as_array().unwrap() {
        let cores: Vec<Core> = serde_json::from_value(row["cores"].clone()).unwrap();
        let actual =
            serde_json::to_value(core_overlap(&cores, &AtomicBool::new(false)).unwrap()).unwrap();
        assert_eq!(
            sigil_core::ordering::json_stringify(&actual),
            sigil_core::ordering::json_stringify(&row["expected"]),
            "{}",
            row["label"]
        );
        for q in row["queries"].as_array().unwrap() {
            let ids = serde_json::from_value::<Vec<String>>(q["ids"].clone()).unwrap();
            assert_eq!(
                serde_json::to_value(
                    overlap_highlights(&cores, &ids, &AtomicBool::new(false)).unwrap()
                )
                .unwrap(),
                q["expected"],
                "{}",
                row["label"]
            );
        }
    }
}
#[test]
fn overlap_cancellation_returns_no_partial_tax() {
    assert!(core_overlap(&[], &AtomicBool::new(true)).is_err());
    assert!(overlap_highlights(&[], &[], &AtomicBool::new(true)).is_err());
}
