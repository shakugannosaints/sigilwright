use serde_json::Value;
use sigil_core::ordering::{json_stringify, locale_compare, number_string, utf16_compare};
#[test]
fn javascript_collation_numeric_spelling_and_property_order_match_baseline() {
    let fixture: Value = serde_json::from_str(include_str!("ordering_vectors.json")).unwrap();
    assert_eq!(fixture["locale"]["locale"], "zh-CN");
    let sign = |o: std::cmp::Ordering| match o {
        std::cmp::Ordering::Less => -1,
        std::cmp::Ordering::Equal => 0,
        std::cmp::Ordering::Greater => 1,
    };
    for row in fixture["comparisons"].as_array().unwrap() {
        let a = row["a"].as_str().unwrap();
        let b = row["b"].as_str().unwrap();
        assert_eq!(
            sign(locale_compare(a, b)),
            row["locale"].as_i64().unwrap(),
            "locale {a:?} {b:?}"
        );
        assert_eq!(
            sign(utf16_compare(a, b)),
            row["utf16"].as_i64().unwrap(),
            "utf16 {a:?} {b:?}"
        );
    }
    for row in fixture["numbers"].as_array().unwrap() {
        assert_eq!(
            number_string(row["n"].as_f64().unwrap()),
            row["expected"].as_str().unwrap()
        );
    }
    for row in fixture["objects"].as_array().unwrap() {
        assert_eq!(
            json_stringify(&row["value"]),
            row["expected"].as_str().unwrap()
        );
    }
}
