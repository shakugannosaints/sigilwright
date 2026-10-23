use serde_json::{Value, json};
use sigil_core::{
    facts::{self, CircleFacts, PolygonFacts, PolygonSource},
    geometry::{Curve, Point},
    intersections::{self, TaggedPoint},
    math,
};

fn fixture() -> Value {
    serde_json::from_str(include_str!("geometry_math_vectors.json")).unwrap()
}
fn scalar(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| match v.as_str().unwrap() {
        "NaN" => f64::NAN,
        "Infinity" => f64::INFINITY,
        "-Infinity" => f64::NEG_INFINITY,
        other => panic!("invalid scalar {other}"),
    })
}
fn point(v: &Value) -> Point {
    Point {
        x: scalar(&v["x"]),
        y: scalar(&v["y"]),
    }
}
fn curve(v: &Value) -> Curve {
    match v["t"].as_str().unwrap() {
        "circle" => Curve::Circle {
            c: point(&v["c"]),
            r: scalar(&v["r"]),
        },
        "seg" => Curve::Segment {
            a: point(&v["a"]),
            b: point(&v["b"]),
        },
        "ray" => Curve::Ray {
            o: point(&v["o"]),
            d: point(&v["d"]),
        },
        other => panic!("invalid curve {other}"),
    }
}
fn number(x: f64) -> Value {
    if x.is_finite() {
        json!(x)
    } else if x.is_nan() {
        json!("NaN")
    } else if x > 0.0 {
        json!("Infinity")
    } else {
        json!("-Infinity")
    }
}
fn encoded(p: Point) -> Value {
    json!({"x":number(p.x),"y":number(p.y)})
}
fn close(a: &Value, b: &Value, path: &str) {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            assert!(
                (a - b).abs() <= 5e-12 * a.abs().max(b.abs()).max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "array length {path}");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                close(a, b, &format!("{path}/{i}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "object keys {path}");
            for (k, v) in b {
                close(&a[k], v, &format!("{path}/{k}"));
            }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}

#[test]
fn intersections_nearest_and_piece_membership_match_typescript() {
    let f = fixture();
    assert_eq!(f["intersections"].as_array().unwrap().len(), 2116);
    for (index, row) in f["intersections"].as_array().unwrap().iter().enumerate() {
        let out =
            intersections::intersect(&curve(&row["a"]), &curve(&row["b"]), scalar(&row["tol"]));
        let actual: Vec<_> = out.into_iter().map(encoded).collect();
        close(
            &json!(actual),
            &row["expected"],
            &format!("intersect{index}: {row}"),
        );
    }
    for (index, row) in f["nearest"].as_array().unwrap().iter().enumerate() {
        let (p, c) = (point(&row["p"]), curve(&row["c"]));
        close(
            &encoded(intersections::closest_on_curve(p, &c)),
            &row["point"],
            &format!("nearest{index}"),
        );
        close(
            &number(intersections::dist_to_curve(p, &c)),
            &row["distance"],
            &format!("distance{index}"),
        );
    }
    for row in f["pieces"].as_array().unwrap() {
        assert_eq!(
            intersections::on_piece(&curve(&row["c"]), scalar(&row["t"]), scalar(&row["tol"])),
            row["expected"].as_bool().unwrap(),
            "{row}"
        );
    }
}

#[test]
fn ordered_clustering_matches_typescript_including_unsafe_grid_fallback() {
    let f = fixture();
    assert_eq!(f["clusters"].as_array().unwrap().len(), 29);
    for (index, row) in f["clusters"].as_array().unwrap().iter().enumerate() {
        let points: Vec<TaggedPoint<usize>> = row["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|it| TaggedPoint {
                p: point(&it["p"]),
                tag: it["tag"].as_u64().unwrap() as usize,
            })
            .collect();
        let actual = intersections::cluster_points(&points, scalar(&row["tol"]));
        let actual: Vec<_> = actual
            .into_iter()
            .map(|c| json!({"p":encoded(c.p),"tags":c.tags}))
            .collect();
        close(&json!(actual), &row["expected"], &format!("cluster{index}"));
    }
}

#[test]
fn vector_operations_match_typescript() {
    let f = fixture();
    for (index, row) in f["vectors"].as_array().unwrap().iter().enumerate() {
        let op = row["op"].as_str().unwrap();
        let actual = match op {
            "add" => encoded(math::add(point(&row["a"]), point(&row["b"]))),
            "sub" => encoded(math::sub(point(&row["a"]), point(&row["b"]))),
            "dot" => number(math::dot(point(&row["a"]), point(&row["b"]))),
            "cross" => number(math::cross(point(&row["a"]), point(&row["b"]))),
            "dist" => number(math::dist(point(&row["a"]), point(&row["b"]))),
            "len" => number(math::len(point(&row["a"]))),
            "angleOf" => number(math::angle_of(point(&row["a"]))),
            "norm" => encoded(math::norm(point(&row["a"]))),
            "scale" => encoded(math::scale(point(&row["a"]), scalar(&row["s"]))),
            "polar" => encoded(math::polar(scalar(&row["s"]), scalar(&row["a"]["x"]))),
            "reflect" => encoded(math::reflect(point(&row["a"]), scalar(&row["s"]))),
            "rotate" => encoded(math::rotate(
                point(&row["a"]),
                scalar(&row["s"]),
                point(&row["b"]),
            )),
            "lerp" => encoded(math::lerp(
                point(&row["a"]),
                point(&row["b"]),
                scalar(&row["s"]),
            )),
            "closestOnSegment" => {
                let q =
                    math::closest_on_segment(point(&row["p"]), point(&row["a"]), point(&row["b"]));
                json!({"point":encoded(q.point),"t":number(q.t)})
            }
            "round" => number(math::round(
                scalar(&row["x"]),
                row["digits"].as_i64().unwrap() as i32,
            )),
            "modAngle" => number(math::mod_angle(scalar(&row["x"]), scalar(&row["period"]))),
            other => panic!("unhandled vector op {other}"),
        };
        close(&actual, &row["expected"], &format!("vec{index}:{op}"));
    }
}

#[test]
fn polygon_facts_incircles_hexagrams_and_keys_match_typescript() {
    let f = fixture();
    assert_eq!(f["facts"].as_array().unwrap().len(), 444);
    for (index, row) in f["facts"].as_array().unwrap().iter().enumerate() {
        let boundary = &row["boundary"];
        let vertices: Vec<Point> = boundary["vertices"]
            .as_array()
            .unwrap()
            .iter()
            .map(point)
            .collect();
        let curves: Vec<Curve> = boundary["curves"]
            .as_array()
            .unwrap()
            .iter()
            .map(curve)
            .collect();
        let actual = facts::polygon_facts_from_boundary(&vertices, &curves, scalar(&row["tol"]));
        let expected: Option<PolygonFacts> =
            serde_json::from_value(row["expected"].clone()).unwrap();
        close(
            &serde_json::to_value(actual).unwrap(),
            &serde_json::to_value(expected).unwrap(),
            &format!("polygon{index}"),
        );
    }
    for row in f["incircles"].as_array().unwrap() {
        let polygon: PolygonFacts = serde_json::from_value(row["polygon"].clone()).unwrap();
        let circle: CircleFacts = serde_json::from_value(row["circle"].clone()).unwrap();
        assert_eq!(
            facts::is_polygon_incircle(&polygon, &circle, scalar(&row["tol"])),
            row["expected"].as_bool().unwrap(),
            "{row}"
        );
    }
    for (index, row) in f["hexagrams"].as_array().unwrap().iter().enumerate() {
        let shapes: Vec<PolygonSource> = serde_json::from_value(row["shapes"].clone()).unwrap();
        close(
            &serde_json::to_value(facts::hexagram_pairs(&shapes, scalar(&row["tol"]))).unwrap(),
            &row["expected"],
            &format!("hexagram{index}"),
        );
    }
    for row in f["keys"].as_array().unwrap() {
        let c = &row["core"];
        let vertices: Vec<Point> = c["vertices"]
            .as_array()
            .unwrap()
            .iter()
            .map(point)
            .collect();
        assert_eq!(
            facts::core_geometry_key(
                point(&c["center"]),
                &vertices,
                c["element"].as_str().unwrap(),
                c["kind"].as_str().unwrap(),
                c["rule"].as_str().unwrap()
            ),
            row["expected"].as_str().unwrap()
        );
    }
}
