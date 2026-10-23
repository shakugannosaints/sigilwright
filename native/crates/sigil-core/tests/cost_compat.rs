use serde_json::Value;
use sigil_core::{cost::*, number::LayeredNumber as Number};

fn scalar(value: &Value) -> f64 {
    value
        .as_f64()
        .unwrap_or_else(|| match value.as_str().unwrap() {
            "NaN" => f64::NAN,
            "Infinity" => f64::INFINITY,
            "-Infinity" => f64::NEG_INFINITY,
            _ => unreachable!(),
        })
}
fn close(actual: f64, expected: f64) -> bool {
    actual == expected
        || (actual.is_nan() && expected.is_nan())
        || (actual.is_finite()
            && expected.is_finite()
            && (actual - expected).abs() <= 2e-12 * expected.abs().max(1.0))
}
#[test]
fn curve_bills_and_affordability_match_actual_typescript() {
    let fixture: Value = serde_json::from_str(include_str!("cost_vectors.json")).unwrap();
    let rows = fixture["rows"].as_array().unwrap();
    assert_eq!(rows.len(), fixture["count"].as_u64().unwrap() as usize);
    assert!(rows.len() > 800);
    for row in rows {
        let curve: CostCurve = serde_json::from_value(row["curve"].clone()).unwrap();
        let mut price = |level| curve_cost(&curve, level);
        let actual = match row["op"].as_str().unwrap() {
            "curve" => price(row["level"].as_u64().unwrap()).unwrap(),
            "sum" => sum_costs(
                &mut price,
                row["start"].as_u64().unwrap(),
                row["count"].as_u64().unwrap(),
            )
            .unwrap(),
            "afford" => {
                let result = affordable_count(
                    &mut price,
                    row["start"].as_u64().unwrap(),
                    Number::parse(row["have"].as_str().unwrap()).unwrap(),
                    row["room"].as_u64(),
                )
                .unwrap();
                assert_eq!(
                    result.k,
                    row["k"].as_u64().unwrap(),
                    "purchase boundary: {row}"
                );
                result.cost
            }
            other => panic!("unknown {other}"),
        };
        let expected = row["expected"].as_array().unwrap();
        assert!(
            close(actual.sign, scalar(&expected[0]))
                && close(actual.layer, scalar(&expected[1]))
                && close(actual.mag, scalar(&expected[2])),
            "{actual:?}: {row}"
        );
    }
}

#[test]
fn rejects_invalid_prices_counts_and_propagates_quote_failures() {
    let curve = CostCurve {
        base: Number::from_f64(-1.0),
        linear: 1.0,
        quadratic: None,
        slopes: vec![],
    };
    assert_eq!(curve_cost(&curve, 0), Err(CostError::InvalidPrice));
    let curve = CostCurve {
        base: Number::ONE,
        linear: f64::NAN,
        quadratic: None,
        slopes: vec![],
    };
    assert_eq!(curve_cost(&curve, 1), Err(CostError::Overflow));
    assert_eq!(
        curve_cost(&curve, MAX_SAFE_INTEGER + 1),
        Err(CostError::InvalidPrice)
    );
    assert_eq!(
        sum_costs(&mut |_| Ok(Number::ONE), 0, MAX_SAFE_INTEGER + 1),
        Err(CostError::InvalidCount)
    );
    assert_eq!(
        sum_costs(&mut |_| Ok(Number::ONE), MAX_SAFE_INTEGER, 2),
        Err(CostError::InvalidRange)
    );
    assert_eq!(
        affordable_count(
            &mut |_| Err(CostError::InvalidPrice),
            0,
            Number::ONE,
            Some(1)
        ),
        Err(CostError::InvalidPrice)
    );
}

#[test]
fn constant_large_bill_is_bounded_and_caches_are_per_quote() {
    let mut calls = 0;
    let sum = sum_costs(
        &mut |_| {
            calls += 1;
            Ok(Number::from_f64(3.0))
        },
        0,
        1_000_000,
    )
    .unwrap();
    assert_eq!(calls, 2);
    assert_eq!(sum, Number::from_f64(3_000_000.0));
    let first = affordable_count(
        &mut |_| Ok(Number::from_f64(3.0)),
        0,
        Number::from_f64(30.0),
        Some(20),
    )
    .unwrap();
    let second = affordable_count(
        &mut |_| Ok(Number::from_f64(5.0)),
        0,
        Number::from_f64(30.0),
        Some(20),
    )
    .unwrap();
    assert_eq!((first.k, second.k), (10, 6));
}
