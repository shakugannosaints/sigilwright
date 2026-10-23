use serde_json::{Value, json};
use sigil_core::{
    contour::GeometryWork,
    document::SigilDoc,
    geometry::resolve_document,
    ordering::number_string,
    sub_contract::{
        CanonicalSubData, CanonicalSubProvider, IdentityMode, OrderedDesignLibrary,
        SubIdentityProvider, canonical_sub_doc, compress_sub_quality, content_key,
        design_identities, global_mirror_axis, global_rotation_order, identity_rotation_order,
        nest_frame_rotation_order,
    },
    symmetry::{SubGeometry, SymmetryContext, SymmetryEngine, SymmetryGeometry},
};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
fn fixture() -> Value {
    serde_json::from_str(include_str!("sub_contract_vectors.json")).unwrap()
}
fn number(value: &Value) -> f64 {
    if let Some(number) = value.as_f64() {
        number
    } else {
        match value.as_str().unwrap() {
            "Infinity" => f64::INFINITY,
            "-Infinity" => f64::NEG_INFINITY,
            "NaN" => f64::NAN,
            value => panic!("unexpected number {value}"),
        }
    }
}
fn encoded(value: f64) -> Value {
    if value.is_finite() {
        json!(value)
    } else {
        json!(number_string(value))
    }
}
fn compare(actual: &Value, expected: &Value, path: &str) {
    match (actual, expected) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            assert!(
                (a - b).abs() <= 2e-13 * a.abs().max(b.abs()).max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "{path}: keys");
            for (key, value) in b {
                compare(
                    a.get(key).unwrap_or_else(|| panic!("{path}: {key}")),
                    value,
                    &format!("{path}/{key}"),
                );
            }
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "{path}: length");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                compare(a, b, &format!("{path}/{i}"));
            }
        }
        _ => assert_eq!(actual, expected, "{path}"),
    }
}
struct Children(Vec<Value>);
impl Children {
    fn new(value: &Value) -> Self {
        Self(value.as_array().unwrap().clone())
    }
    fn find(&self, did: f64) -> Option<&Value> {
        self.0.iter().find(|row| row["did"].as_f64() == Some(did))
    }
}
impl SubIdentityProvider for Children {
    fn identity(&mut self, did: f64, _: &AtomicBool) -> Result<String, String> {
        Ok(self
            .find(did)
            .map(|row| row["identity"].as_str().unwrap().to_owned())
            .unwrap_or_else(|| format!("missing:{}", number_string(did))))
    }
    fn rotation_order(&mut self, did: f64, _: &AtomicBool) -> Result<f64, String> {
        Ok(self.find(did).map_or(1.0, |row| number(&row["order"])))
    }
}
impl CanonicalSubProvider for Children {
    fn sub_data(&mut self, did: f64, _: &AtomicBool) -> Result<CanonicalSubData, String> {
        let row = self.find(did);
        Ok(CanonicalSubData {
            identity: row
                .map(|row| row["identity"].as_str().unwrap().to_owned())
                .unwrap_or_else(|| format!("missing:{}", number_string(did))),
            geometry_order: row
                .map(|row| &row["geometryOrder"])
                .filter(|value| !value.is_null())
                .map(number),
            symmetry: row
                .map(|row| &row["symmetry"])
                .filter(|value| !value.is_null())
                .map(number),
        })
    }
}
#[test]
fn content_keys_and_identity_rotation_match_typescript_exactly() {
    let fixture = fixture();
    let rows = fixture["contents"].as_array().unwrap();
    assert!(rows.len() >= 30);
    let cancel = AtomicBool::new(false);
    let mut engine = SymmetryEngine::default();
    for row in rows {
        let doc: SigilDoc = serde_json::from_value(row["doc"].clone()).unwrap();
        let mut children = Children::new(&row["children"]);
        let actual = content_key(&doc, &mut children, &cancel)
            .unwrap_or_else(|error| panic!("{}: {error}", row["id"]));
        assert_eq!(actual, row["expected"].as_str().unwrap(), "{}", row["id"]);
        let shapes = resolve_document(&doc, &cancel)
            .unwrap()
            .shapes
            .into_iter()
            .filter(|shape| !shape.guide)
            .collect::<Vec<_>>();
        let actual = identity_rotation_order(&shapes, &mut children, &mut engine, &cancel).unwrap();
        compare(&encoded(actual), &row["order"], row["id"].as_str().unwrap());
    }
}
#[test]
fn library_alias_tokens_preserve_entry_and_lazy_finite_query_order() {
    let fixture = fixture();
    let rows = fixture["libraries"].as_array().unwrap();
    assert!(rows.len() >= 12);
    let cancel = AtomicBool::new(false);
    for row in rows {
        let entries: Vec<(String, SigilDoc)> =
            serde_json::from_value(row["entries"].clone()).unwrap();
        let library = OrderedDesignLibrary::new(entries).unwrap();
        let mut index = design_identities(library, &cancel).unwrap();
        if row["bounded"] == true {
            assert_eq!(index.mode(), IdentityMode::Bounded, "{}", row["id"]);
        }
        for query in row["queries"].as_array().unwrap() {
            let did = number(&query["did"]);
            let actual = if query["op"] == "identity" {
                json!(index.identity(did, &cancel).unwrap())
            } else {
                encoded(index.rotation_order(did, &cancel).unwrap())
            };
            compare(
                &actual,
                &query["expected"],
                &format!("{}/{}/{}", row["id"], query["op"], did),
            );
        }
    }
}
#[test]
fn canonical_aliases_preserve_metadata_guides_and_geometry_precedence() {
    let fixture = fixture();
    let cancel = AtomicBool::new(false);
    for row in fixture["canonicals"].as_array().unwrap() {
        let doc: SigilDoc = serde_json::from_value(row["doc"].clone()).unwrap();
        let before = doc.clone();
        let mut children = Children::new(&row["children"]);
        let provider = if row["enabled"] == true {
            Some(&mut children as &mut dyn CanonicalSubProvider)
        } else {
            None
        };
        let actual = canonical_sub_doc(&doc, provider, &cancel).unwrap();
        assert_eq!(doc, before, "input document is immutable");
        compare(
            &serde_json::to_value(actual).unwrap(),
            &row["expected"],
            row["id"].as_str().unwrap(),
        );
    }
}
#[test]
fn global_and_independent_frame_policy_match_actual_geometry() {
    let fixture = fixture();
    let cancel = AtomicBool::new(false);
    for row in fixture["policies"].as_array().unwrap() {
        let doc: SigilDoc = serde_json::from_value(row["doc"].clone()).unwrap();
        let shapes = resolve_document(&doc, &cancel).unwrap().shapes;
        let mut engine = SymmetryEngine::default();
        let mut context = SymmetryContext::default();
        for child in row["children"].as_array().unwrap() {
            let order = number(&child["order"]);
            let geometry = if child["doc"].is_object() {
                let doc: SigilDoc = serde_json::from_value(child["doc"].clone()).unwrap();
                let mut work = GeometryWork::new(Some(&cancel), usize::MAX);
                engine
                    .build(
                        &resolve_document(&doc, &cancel).unwrap().shapes,
                        &SymmetryContext::default(),
                        None,
                        None,
                        &mut work,
                    )
                    .unwrap()
            } else {
                let mut geometry = SymmetryGeometry::opaque(order, number(&child["token"]));
                Arc::get_mut(&mut geometry).unwrap().axis = child["axis"].as_f64();
                geometry
            };
            context.sub.insert(
                child["did"].as_u64().unwrap(),
                SubGeometry {
                    geometry: Some(geometry),
                    sym: order,
                },
            );
        }
        let provided = if row["provided"] == true {
            let mut work = GeometryWork::new(Some(&cancel), usize::MAX);
            let mut geometry = engine
                .build(&shapes, &context, None, None, &mut work)
                .unwrap();
            if let Some(order) = row["override"]["order"].as_f64() {
                Arc::make_mut(&mut geometry).order = order;
            }
            if let Some(axis) = row["override"]["axis"].as_f64() {
                Arc::make_mut(&mut geometry).axis = Some(axis);
            }
            Some(geometry)
        } else {
            None
        };
        let actual = json!({
            "globalOrder": encoded(global_rotation_order(&shapes, &context, provided.as_deref(), &mut engine, &cancel).unwrap()),
            "globalAxis": global_mirror_axis(&shapes, &context, provided.as_deref(), &mut engine, &cancel).unwrap().map(encoded),
            "frameOrder": encoded(nest_frame_rotation_order(&shapes, provided.as_deref(), &mut engine, &cancel).unwrap()),
        });
        compare(&actual, &row["expected"], row["id"].as_str().unwrap());
    }
}
#[test]
fn logarithmic_quality_compression_matches_v8_boundaries() {
    let fixture = fixture();
    for row in fixture["qualities"].as_array().unwrap() {
        let (q, reference) = (number(&row["q"]), number(&row["reference"]));
        let actual = compress_sub_quality(q, reference);
        compare(
            &encoded(actual),
            &row["expected"],
            &format!("{q}/{reference}"),
        );
        if actual.is_finite() && q >= 0.0 && reference > 0.0 {
            assert!(actual <= q || (actual - q).abs() <= q * 1e-15);
        }
    }
}
#[test]
fn cancellation_rejects_requests_and_leaves_immutable_library_available() {
    let cancel = AtomicBool::new(true);
    let library = OrderedDesignLibrary::new(Vec::new()).unwrap();
    assert!(design_identities(library.clone(), &cancel).is_err());
    cancel.store(false, Ordering::Relaxed);
    let mut index = design_identities(library, &cancel).unwrap();
    cancel.store(true, Ordering::Relaxed);
    assert!(index.identity(1.0, &cancel).is_err());
    assert!(index.rotation_order(1.0, &cancel).is_err());
    cancel.store(false, Ordering::Relaxed);
    assert_eq!(index.identity(1.0, &cancel).unwrap(), "missing:d1");
    assert_eq!(index.rotation_order(1.0, &cancel).unwrap(), 1.0);
    assert!(index.library().entries().is_empty());
    assert!(
        OrderedDesignLibrary::new(vec![
            ("d1".into(), SigilDoc::default()),
            ("d1".into(), SigilDoc::default())
        ])
        .is_err()
    );
}
