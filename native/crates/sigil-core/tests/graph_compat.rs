use serde_json::Value;
use sigil_core::{graph::*, number::LayeredNumber as Number};

fn element(value: &Value) -> Element {
    serde_json::from_value(value.clone()).unwrap()
}
fn number(value: &Value) -> Number {
    serde_json::from_value(value.clone()).unwrap()
}
fn amount(value: &Value) -> FlowAmount {
    if value.is_number() {
        FlowAmount::Small(value.as_f64().unwrap())
    } else {
        FlowAmount::Layered(number(value))
    }
}
fn channels(value: &Value) -> Channels {
    let mut out = Channels::default();
    for (key, value) in value.as_object().unwrap() {
        out[element(&Value::String(key.clone()))] = amount(value);
    }
    out
}
fn input(value: &Value) -> Flow {
    Flow::layered(
        value
            .as_array()
            .unwrap()
            .iter()
            .map(|row| (row[0].as_u64().unwrap() as u32, channels(&row[1]))),
    )
}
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
            && (actual - expected).abs() <= 2e-11 * expected.abs().max(1e-300))
}
fn assert_channels(actual: Channels, expected: &Value, row: &Value) {
    for (i, value) in expected.as_array().unwrap().iter().enumerate() {
        match (actual.0[i], value.get("small")) {
            (FlowAmount::Small(n), Some(expected)) => assert!(
                close(n, scalar(expected)),
                "channel {i}: {n} != {expected}: {row}"
            ),
            (FlowAmount::Layered(n), None) => {
                let v = value["layered"].as_array().unwrap();
                assert!(
                    close(n.sign, scalar(&v[0]))
                        && close(n.layer, scalar(&v[1]))
                        && close(n.mag, scalar(&v[2])),
                    "channel {i}: {n:?} != {v:?}: {row}"
                );
            }
            (actual, _) => {
                panic!("amount representation differs at channel {i}: {actual:?} != {value}: {row}")
            }
        }
    }
}
fn assert_flow(actual: &Flow, expected: &Value, row: &Value) {
    assert_channels(actual.amounts, &expected["channels"], row);
    let actual_layers = actual.depths();
    let expected_layers = expected["layers"].as_array().unwrap();
    assert_eq!(actual_layers.len(), expected_layers.len(), "{row}");
    for ((n, amounts), expected) in actual_layers.iter().zip(expected_layers) {
        assert_eq!(
            *n as u64,
            expected[0].as_u64().unwrap(),
            "insertion order: {row}"
        );
        assert_channels(*amounts, &expected[1], row);
    }
}

#[test]
fn flow_arithmetic_provenance_attenuation_and_fusion_match_typescript() {
    let data: Value = serde_json::from_str(include_str!("graph_vectors.json")).unwrap();
    let rows = data["rows"].as_array().unwrap();
    assert_eq!(rows.len(), data["count"].as_u64().unwrap() as usize);
    assert!(rows.len() > 800);
    for row in rows {
        let flow = input(&row["input"]);
        let actual = match row["op"].as_str().unwrap() {
            "identity" => flow,
            "add" => flow.add(&input(&row["other"])),
            "scale" => flow.scale(amount(&row["scale"])),
            "pick" => flow.element(element(&row["element"])),
            "fuse" => fuse_flow(
                &flow,
                Element::Fire,
                Element::Water,
                Element::Steam,
                number(&row["multiplier"]),
            ),
            "recipe" => {
                let ingredients: Vec<_> = row["ingredients"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|x| Ingredient {
                        element: element(&x["element"]),
                        amount: x["amount"].as_f64().unwrap(),
                    })
                    .collect();
                fuse_recipe_flow(
                    &flow,
                    &ingredients,
                    Element::FireEarthWater,
                    Number::from_f64(3.0),
                )
            }
            "amplify" => {
                let a = &row["attenuation"];
                let mut calls = 0;
                let result = amplify_flow(
                    &flow,
                    row["limit"].as_u64().unwrap() as u32,
                    |eligible| {
                        calls += 1;
                        eligible
                            .scale(3.0.into())
                            .add(Channels::single(Element::Fire, 40.0))
                    },
                    Some(Attenuation {
                        efficiency: a["efficiency"].as_f64().unwrap(),
                        full_depth: a["fullDepth"].as_f64().unwrap(),
                    }),
                );
                assert_eq!(calls, 1, "one shared capacity budget");
                assert_channels(result.eligible, &row["eligible"], row);
                assert_channels(result.blocked, &row["blocked"], row);
                assert_eq!(result.depth as u64, row["depth"].as_u64().unwrap());
                result.flow
            }
            other => panic!("unknown {other}"),
        };
        assert_flow(&actual, &row["expected"], row);
    }
}

#[test]
fn routing_order_and_cycle_protection_match_typescript() {
    let data: Value = serde_json::from_str(include_str!("graph_vectors.json")).unwrap();
    for route in data["routes"].as_array().unwrap() {
        let blueprint: Blueprint = serde_json::from_value(route["bp"].clone()).unwrap();
        let order: Vec<_> = topo_order(&blueprint)
            .iter()
            .map(|n| n.id.as_str())
            .collect();
        assert_eq!(serde_json::to_value(order).unwrap(), route["order"]);
        for cycle in route["cycles"].as_array().unwrap() {
            assert_eq!(
                would_cycle(
                    &blueprint,
                    cycle["from"].as_str().unwrap(),
                    cycle["to"].as_str().unwrap()
                ),
                cycle["result"].as_bool().unwrap(),
                "{cycle}"
            );
        }
    }
}

#[test]
fn small_fast_path_keeps_subnormal_products_and_layered_underflow() {
    let tiny = FlowAmount::Small(1e-300).times(FlowAmount::Small(1e-300));
    assert!(matches!(tiny, FlowAmount::Layered(_)));
    assert_eq!(tiny.number(), Number::parse("1e-600").unwrap());
    assert!(
        matches!(FlowAmount::Small(1e-160).times(FlowAmount::Small(1e-160)), FlowAmount::Small(n) if n > 0.0)
    );
    assert!(matches!(
        FlowAmount::Small(1e300).plus(FlowAmount::Small(1e300)),
        FlowAmount::Small(_)
    ));
}
