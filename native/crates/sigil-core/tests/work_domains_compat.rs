use serde_json::Value;
use sigil_core::{
    contour::GeometryWork,
    document::SigilDoc,
    features::{FeatureContext, build_features},
    ink::shape_paths,
    regions::region_geometry,
    symmetry::SymmetryEngine,
    work_domains::{WorkDomain, WorkOutline, domain_geometry, interweaves, outlines_for},
};
use std::{collections::BTreeSet, sync::atomic::AtomicBool};
fn equivalent(a: &Value, b: &Value, path: &str) {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            assert!(
                (a - b).abs() <= 2e-10 * a.abs().max(b.abs()).max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "array length {path}");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                equivalent(a, b, &format!("{path}/{i}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "object size {path}");
            for (k, b) in b {
                equivalent(a.get(k).unwrap_or(&Value::Null), b, &format!("{path}/{k}"));
            }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}
// Contact curve objects are physical sets. Their JS reference multiplicity is
// intentionally normalized like region_compat; source/edge provenance stays exact.
fn physical_value(value: impl serde::Serialize) -> Value {
    let mut v = serde_json::to_value(value).unwrap();
    for o in v["g"]["outlines"].as_array_mut().unwrap() {
        o["geom"].as_object_mut().unwrap().remove("star_inner");
        let curves = o["contactCurves"].as_array().unwrap();
        let mut unique = Vec::new();
        for c in curves {
            if !unique.contains(c) {
                unique.push(c.clone());
            }
        }
        o["contactCurves"] = serde_json::json!(unique);
    }
    v
}
#[test]
fn complete_processing_domains_and_interweave_yield_match_current_web() {
    let fixture: Value = serde_json::from_str(include_str!("work_domains_vectors.json")).unwrap();
    let mut total_pairs = 0;
    for row in fixture["rows"].as_array().unwrap() {
        let label = row["label"].as_str().unwrap();
        let doc: SigilDoc = serde_json::from_value(row["doc"].clone()).unwrap();
        let cancel = AtomicBool::new(false);
        let mut work = GeometryWork::new(Some(&cancel), 100_000_000);
        let f = build_features(&doc, &FeatureContext::default(), 0.001, &cancel).unwrap();
        let active: BTreeSet<String> = f
            .active_shapes()
            .flat_map(|s| {
                f.aliases
                    .get(&s.id)
                    .cloned()
                    .unwrap_or_else(|| vec![s.id.clone()])
            })
            .collect();
        let outlines = outlines_for(&doc, &active, &mut work).unwrap();
        let expected: Vec<WorkOutline> = serde_json::from_value(row["outlines"].clone()).unwrap();
        equivalent(
            &serde_json::to_value(&outlines).unwrap(),
            &serde_json::to_value(expected).unwrap(),
            &format!("{label}/outlines"),
        );
        let mut paths = Vec::new();
        let mut seen = BTreeSet::new();
        for s in f.active_shapes() {
            for id in f
                .aliases
                .get(&s.id)
                .cloned()
                .unwrap_or_else(|| vec![s.id.clone()])
            {
                if seen.insert(id.clone()) {
                    paths.extend(
                        shape_paths(f.paint.get(&id).or_else(|| f.src.get(&id)).unwrap()).unwrap(),
                    );
                }
            }
        }
        let axes = SymmetryEngine::default()
            .reflection_axes(f.geometry.as_ref().unwrap(), &mut work)
            .unwrap();
        let physical =
            region_geometry(&paths, f.boundaries.outlines.clone(), &axes, &cancel).unwrap();
        let domain = domain_geometry(&physical, outlines, &mut work).unwrap();
        let expected: WorkDomain = serde_json::from_value(row["domain"].clone()).unwrap();
        equivalent(
            &physical_value(&domain),
            &physical_value(expected),
            &format!("{label}/domain"),
        );
        let pairs = interweaves(&domain, &cancel).unwrap();
        total_pairs += pairs.len();
        equivalent(
            &serde_json::to_value(pairs).unwrap(),
            &row["interweaves"],
            &format!("{label}/interweaves"),
        );
    }
    assert!(total_pairs > 20);
}
#[test]
fn processing_work_is_cancellable_and_original_domain_limits_apply() {
    let cancel = AtomicBool::new(true);
    assert!(
        outlines_for(
            &SigilDoc::default(),
            &BTreeSet::new(),
            &mut GeometryWork::new(Some(&cancel), 100)
        )
        .is_err()
    );
    let native = sigil_core::regions::RegionGeometry {
        warning: Some("limit".into()),
        ..Default::default()
    };
    let domain = domain_geometry(&native, vec![], &mut GeometryWork::new(None, 10)).unwrap();
    assert_eq!(domain.g.warning.as_deref(), Some("limit"));
    assert!(
        interweaves(&domain, &AtomicBool::new(false))
            .unwrap()
            .is_empty()
    );
}
