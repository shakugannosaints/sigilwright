use serde_json::Value;
use sigil_core::number::LayeredNumber as N;
use std::cmp::Ordering;

fn scalar(value: &Value) -> f64 {
    if let Some(number) = value.as_f64() {
        number
    } else {
        match value.as_str().unwrap() {
            "NaN" => f64::NAN,
            "Infinity" => f64::INFINITY,
            "-Infinity" => f64::NEG_INFINITY,
            other => panic!("unexpected {other}"),
        }
    }
}
fn close(actual: f64, expected: f64) -> bool {
    actual == expected
        || (actual.is_nan() && expected.is_nan())
        || (actual.is_finite()
            && expected.is_finite()
            && (actual - expected).abs() <= 2e-12 * expected.abs().max(1.0))
}

#[test]
fn matches_break_eternity_arithmetic_vectors() {
    let data: Value = serde_json::from_str(include_str!("number_vectors.json")).unwrap();
    let rows = data["rows"].as_array().unwrap();
    assert_eq!(data["count"].as_u64().unwrap() as usize, rows.len());
    assert!(rows.len() > 9000);
    for row in rows {
        let a = N::parse(row["a"].as_str().unwrap()).unwrap();
        let b = row["b"].as_str().map(|value| N::parse(value).unwrap());
        let result = match row["op"].as_str().unwrap() {
            "parse" => a,
            "add" => a.add(b.unwrap()),
            "sub" => a.sub(b.unwrap()),
            "mul" => a.mul(b.unwrap()),
            "div" => a.div(b.unwrap()),
            "pow" => a.pow(b.unwrap()),
            "log10" => a.log10(),
            "pow10" => a.pow10(),
            "sqrt" => a.sqrt(),
            "floor" => a.floor(),
            "ceil" => a.ceil(),
            "cmp" => {
                let expected = match row["value"].as_i64().unwrap() {
                    -1 => Ordering::Less,
                    0 => Ordering::Equal,
                    1 => Ordering::Greater,
                    _ => unreachable!(),
                };
                assert_eq!(a.partial_cmp(&b.unwrap()), Some(expected), "{row}");
                continue;
            }
            other => panic!("unknown operation {other}"),
        };
        let expected = row["value"].as_array().unwrap();
        assert!(
            close(result.sign, scalar(&expected[0]))
                && close(result.layer, scalar(&expected[1]))
                && close(result.mag, scalar(&expected[2])),
            "{row}: actual {result:?}"
        );
    }
}

#[test]
fn exchange_and_serde_round_trip_all_fixture_values() {
    let data: Value = serde_json::from_str(include_str!("number_vectors.json")).unwrap();
    for row in data["rows"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|row| row["op"] == "parse")
    {
        let value = N::parse(row["a"].as_str().unwrap()).unwrap();
        let json = serde_json::to_string(&value).unwrap();
        let read: N = serde_json::from_str(&json).unwrap();
        assert!(
            close(read.sign, value.sign)
                && close(read.layer, value.layer)
                && close(read.mag, value.mag),
            "{json}"
        );
    }
    assert_eq!(serde_json::from_str::<N>("42").unwrap(), N::from_f64(42.0));
    assert_eq!(
        serde_json::from_str::<N>(r#"{"sign":1,"layer":1,"mag":1000}"#).unwrap(),
        N::parse("1e1000").unwrap()
    );
    for invalid in [
        r#"{"sign":2,"layer":0,"mag":5}"#,
        r#"{"sign":1,"layer":0.5,"mag":5}"#,
    ] {
        assert!(serde_json::from_str::<N>(invalid).is_err());
    }
}

#[test]
fn rejects_unsupported_or_malformed_numbers_explicitly() {
    for invalid in [
        "",
        "foo",
        "1.2junk",
        "1e",
        "1e+",
        "1eNaN",
        "ehello",
        "10^^4",
        "2^^^3",
        "(e^1.5)20",
        "(e^-1)20",
        "(e^Infinity)10",
        "(e^3)junk",
        "(e^3",
        "1^2^3",
    ] {
        assert!(N::parse(invalid).is_err(), "accepted {invalid}");
    }
    assert!(N::NAN.partial_cmp(&N::ONE).is_none());
    assert!(N::ONE > N::ZERO);
    assert_eq!(N::from_f64(-0.0), N::ZERO);
}
