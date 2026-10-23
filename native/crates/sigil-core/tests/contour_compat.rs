//! Reproducible oracle from the actual TypeScript geometry modules.
use serde::Deserialize;
use serde_json::Value;
use sigil_core::{
    circular::{CircularPath, circular_paths, circular_paths_checked, covers_circular_arc},
    contour::{
        ContourIndex, GeometryWork, ShapeSource, contour, covered, covered_checked, same_contour,
        same_contour_checked,
    },
    geometry::{Curve, Point},
    straight::{
        ClosedStraightPath, StraightContact, StraightSpan, closed_straight_paths,
        closed_straight_paths_checked, independent_supports, span_arms, span_sources,
        straight_contacts, straight_spans, straight_spans_checked,
    },
};
use std::{collections::BTreeMap, sync::atomic::AtomicBool};

#[derive(Deserialize)]
struct ContourRow {
    label: String,
    a: Vec<Curve>,
    b: Vec<Curve>,
    tol: f64,
    expected: bool,
}
#[derive(Deserialize)]
struct CoverageRow {
    label: String,
    piece: Curve,
    targets: Vec<Curve>,
    tol: f64,
    expected: bool,
}
#[derive(Deserialize)]
struct IndexRow {
    curves: Vec<Curve>,
    expected: i64,
}
#[derive(Deserialize)]
struct ContactRow {
    point: Point,
    tol: f64,
    expected: Vec<StraightContact>,
    supports: Vec<bool>,
}
#[derive(Deserialize)]
struct PortionRow {
    ids: Vec<String>,
    middle_ids: Vec<String>,
    arms: Vec<Point>,
}
#[derive(Deserialize)]
struct StraightRow {
    label: String,
    sources: Vec<ShapeSource>,
    spans: Vec<StraightSpan>,
    closed: Vec<ClosedStraightPath>,
    contacts: Vec<ContactRow>,
    portions: Vec<PortionRow>,
}
#[derive(Deserialize)]
struct ArcQuery {
    index: usize,
    center: Point,
    p: Point,
    q: Point,
    tol: f64,
    expected: bool,
}
#[derive(Deserialize)]
struct CircularRow {
    label: String,
    sources: Vec<ShapeSource>,
    aliases: BTreeMap<String, Vec<String>>,
    expected: Vec<CircularPath>,
    queries: Vec<ArcQuery>,
}
#[derive(Deserialize)]
struct Fixture {
    contour: Vec<ContourRow>,
    coverage: Vec<CoverageRow>,
    index: Vec<IndexRow>,
    straight: Vec<StraightRow>,
    circular: Vec<CircularRow>,
}
fn fixture() -> Fixture {
    serde_json::from_str(include_str!("contour_vectors.json")).unwrap()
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
fn values<T: serde::Serialize>(actual: &T, expected: &T, label: &str) {
    equivalent(
        &serde_json::to_value(actual).unwrap(),
        &serde_json::to_value(expected).unwrap(),
        label,
    );
}

#[test]
fn physical_ink_coverage_and_identity_match_typescript_exact_predicates() {
    let f = fixture();
    assert!(f.contour.len() >= 14);
    for row in f.contour {
        assert_eq!(
            same_contour(&contour(&row.a), &contour(&row.b), row.tol),
            row.expected,
            "{}",
            row.label
        );
    }
    for row in f.coverage {
        assert_eq!(
            covered(&row.piece, &row.targets, row.tol),
            row.expected,
            "{}",
            row.label
        );
    }
    let mut index = ContourIndex::new();
    for (i, row) in f.index.into_iter().enumerate() {
        let ink = contour(&row.curves);
        assert_eq!(
            index.find(&ink).map(|i| i as i64).unwrap_or(-1),
            row.expected,
            "index insertion {i}"
        );
        index.add(ink);
    }
}

#[test]
fn actual_straight_ink_paths_contacts_and_provenance_match_typescript() {
    let f = fixture();
    assert!(f.straight.len() >= 11);
    for row in f.straight {
        let spans = straight_spans(&row.sources);
        values(&spans, &row.spans, &format!("{}/spans", row.label));
        values(
            &closed_straight_paths(&spans),
            &row.closed,
            &format!("{}/closed", row.label),
        );
        for query in row.contacts {
            let contacts = straight_contacts(query.point, &row.sources, query.tol);
            values(
                &contacts,
                &query.expected,
                &format!("{}/contacts", row.label),
            );
            for (i, expected) in query.supports.into_iter().enumerate() {
                assert_eq!(
                    independent_supports(&contacts, i + 1),
                    expected,
                    "{} supports {}",
                    row.label,
                    i + 1
                );
            }
        }
        for (span, expected) in spans.iter().zip(row.portions) {
            let middle = Point {
                x: (span.a.x + span.b.x) / 2.0,
                y: (span.a.y + span.b.y) / 2.0,
            };
            assert_eq!(
                span_sources(span, None, None),
                expected.ids,
                "{}/sources",
                row.label
            );
            assert_eq!(
                span_sources(span, Some(middle), Some(span.b)),
                expected.middle_ids,
                "{}/middle sources",
                row.label
            );
            values(
                &span_arms(span, middle, 1e-6),
                &expected.arms,
                &format!("{}/arms", row.label),
            );
        }
    }
}

#[test]
fn reconstructed_circular_ink_and_arc_coverage_match_typescript() {
    let f = fixture();
    assert!(f.circular.len() >= 15);
    for row in f.circular {
        let paths = circular_paths(&row.sources, Some(&row.aliases));
        values(&paths, &row.expected, &format!("{}/paths", row.label));
        for q in row.queries {
            assert_eq!(
                covers_circular_arc(&paths[q.index], q.center, q.p, q.q, q.tol),
                q.expected,
                "{}/arc query {}",
                row.label,
                q.index
            );
        }
    }
}

#[test]
fn bounded_computation_reports_cancellation_or_exhaustion_without_partial_facts() {
    let f = fixture();
    let row = &f.straight[0];
    let cancelled = AtomicBool::new(true);
    assert!(
        straight_spans_checked(
            &row.sources,
            &mut GeometryWork::new(Some(&cancelled), usize::MAX)
        )
        .unwrap_err()
        .contains("cancelled")
    );
    assert!(
        straight_spans_checked(&row.sources, &mut GeometryWork::new(None, 0))
            .unwrap_err()
            .contains("budget")
    );
    let spans = straight_spans(&row.sources);
    assert!(
        closed_straight_paths_checked(&spans, &mut GeometryWork::new(None, 0))
            .unwrap_err()
            .contains("budget")
    );
    let row = &f.circular[0];
    assert!(
        circular_paths_checked(
            &row.sources,
            Some(&row.aliases),
            &mut GeometryWork::new(Some(&cancelled), usize::MAX)
        )
        .unwrap_err()
        .contains("cancelled")
    );
    let c = contour(&row.sources[0].geom.curves);
    assert!(
        same_contour_checked(&c, &c, 1e-6, &mut GeometryWork::new(None, 0))
            .unwrap_err()
            .contains("budget")
    );
    assert!(
        covered_checked(
            &c.curves[0],
            &c.curves,
            1e-6,
            &mut GeometryWork::new(Some(&cancelled), usize::MAX)
        )
        .unwrap_err()
        .contains("cancelled")
    );
}
