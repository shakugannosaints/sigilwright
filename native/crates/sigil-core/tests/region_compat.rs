use serde_json::{Value, json};
use sigil_core::{
    contour::ShapeSource,
    document::ShapeDef,
    entities::{BoundaryEntity, boundary_index},
    geometry::{Point, shape_geometry},
    ink::shape_paths,
    regions::{bounded_faces, region_geometry, region_rotations},
};
use std::{collections::BTreeMap, sync::atomic::AtomicBool};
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
            assert_eq!(a.len(), b.len(), "array size {path}");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                equivalent(a, b, &format!("{path}/{i}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            for (k, b) in b {
                equivalent(a.get(k).unwrap_or(&Value::Null), b, &format!("{path}/{k}"));
            }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}
fn normalize_entity(entity: &BoundaryEntity) -> Value {
    let mut v = serde_json::to_value(entity).unwrap();
    let geom = v["geom"].as_object_mut().unwrap();
    let anchors = geom.remove("anchor_points").unwrap();
    geom.insert("anchorPoints".into(), anchors);
    geom.remove("star_inner");
    let curves = v["contactCurves"].as_array().unwrap();
    let mut unique = Vec::new();
    for c in curves {
        if !unique.contains(c) {
            unique.push(c.clone());
        }
    }
    v["contactCurves"] = json!(unique);
    v
}
fn normalize_geometry(value: impl serde::Serialize) -> Value {
    let mut v = serde_json::to_value(value).unwrap();
    if let Some(outlines) = v["outlines"].as_array_mut() {
        for e in outlines {
            let entity: BoundaryEntity = serde_json::from_value(e.clone()).unwrap();
            *e = normalize_entity(&entity);
        }
    }
    v
}

#[test]
fn boundaries_faces_relations_and_rotations_match_web() {
    let fixture: Value = serde_json::from_str(include_str!("region_vectors.json")).unwrap();
    let rows = fixture["rows"].as_array().unwrap();
    assert!(rows.len() >= 45);
    for row in rows {
        let input = &row["input"];
        let label = input["label"].as_str().unwrap();
        let shapes: Vec<ShapeDef> = serde_json::from_value(input["shapes"].clone()).unwrap();
        let aliases: BTreeMap<String, Vec<String>> =
            serde_json::from_value::<Vec<(String, Vec<String>)>>(input["aliases"].clone())
                .unwrap()
                .into_iter()
                .collect();
        let by_id = shapes
            .iter()
            .map(|s| (s.id.clone(), shape_geometry(s).unwrap()))
            .collect::<BTreeMap<_, _>>();
        let active = shapes
            .iter()
            .filter(|s| {
                !aliases
                    .iter()
                    .any(|(owner, ids)| owner != &s.id && ids.contains(&s.id))
            })
            .map(|s| ShapeSource {
                id: s.id.clone(),
                geom: by_id[&s.id].clone(),
                nested: s.prim == "sub",
            })
            .collect::<Vec<_>>();
        let cancel = AtomicBool::new(false);
        let tol = input["tol"].as_f64().unwrap();
        let index = boundary_index(&active, &aliases, &by_id, tol, &cancel).unwrap();
        let mut ids = shapes.iter().map(|s| s.id.clone()).collect::<Vec<_>>();
        for id in index
            .strokes
            .iter()
            .map(|s| &s.id)
            .chain(index.outlines.iter().map(|s| &s.id))
        {
            if !ids.contains(id) {
                ids.push(id.clone());
            }
        }
        equivalent(
            &json!(
                index
                    .outlines
                    .iter()
                    .map(normalize_entity)
                    .collect::<Vec<_>>()
            ),
            &row["boundary"]["outlines"],
            &format!("{label}/outlines"),
        );
        equivalent(
            &json!(
                index
                    .polygons
                    .iter()
                    .map(|i| &index.outlines[*i].id)
                    .collect::<Vec<_>>()
            ),
            &row["boundary"]["polygons"],
            &format!("{label}/polygons"),
        );
        equivalent(
            &json!(
                index
                    .stars
                    .iter()
                    .map(|i| &index.outlines[*i].id)
                    .collect::<Vec<_>>()
            ),
            &row["boundary"]["stars"],
            &format!("{label}/stars"),
        );
        let owner_expected = row["boundary"]["owners"].as_array().unwrap();
        for o in owner_expected {
            assert_eq!(
                json!(index.owners.get(o[0].as_str().unwrap()).unwrap()),
                o[1],
                "{label}/owners"
            );
        }
        equivalent(
            &serde_json::to_value(&index.strokes).unwrap(),
            &row["boundary"]["strokes"],
            &format!("{label}/strokes"),
        );
        // Circular shared facts use Rust field spelling; decode TS fields explicitly.
        let mut circles = serde_json::to_value(&index.circular).unwrap();
        for c in circles.as_array_mut().unwrap() {
            let v = c.as_object_mut().unwrap().remove("source_ids").unwrap();
            c["sourceIds"] = v;
        }
        equivalent(
            &circles,
            &row["boundary"]["circular"],
            &format!("{label}/circular"),
        );
        equivalent(
            &json!(index.highlights(&ids)),
            &row["boundary"]["highlights"],
            &format!("{label}/highlights"),
        );
        for q in row["boundary"]["queries"].as_array().unwrap() {
            let p: Point = serde_json::from_value(q["p"].clone()).unwrap();
            let ids: Vec<String> = serde_json::from_value(q["ids"].clone()).unwrap();
            equivalent(
                &json!(index.membership(p, &ids, tol)),
                &q["expected"],
                &format!("{label}/membership"),
            );
        }
        let mut paths = Vec::new();
        let mut seen = Vec::new();
        for source in &active {
            for id in aliases
                .get(&source.id)
                .cloned()
                .unwrap_or_else(|| vec![source.id.clone()])
            {
                if seen.contains(&id) {
                    continue;
                }
                seen.push(id.clone());
                paths.extend(shape_paths(shapes.iter().find(|s| s.id == id).unwrap()).unwrap());
            }
        }
        let bounded = bounded_faces(&paths, &cancel).unwrap();
        equivalent(
            &normalize_geometry(bounded),
            &row["bounded"],
            &format!("{label}/bounded"),
        );
        let physical = region_geometry(&paths, index.outlines, &[], &cancel).unwrap();
        equivalent(
            &normalize_geometry(&physical),
            &row["physical"],
            &format!("{label}/physical"),
        );
        equivalent(
            &serde_json::to_value(region_rotations(&physical, &cancel).unwrap()).unwrap(),
            &row["rotations"],
            &format!("{label}/rotations"),
        );
    }
}
#[test]
fn face_limits_and_cancellation_are_explicit() {
    let shape = ShapeDef::new(
        1,
        "circle",
        [("cx".into(), 0.0), ("cy".into(), 0.0), ("r".into(), 0.5)]
            .into_iter()
            .collect(),
    );
    let paths = shape_paths(&shape).unwrap();
    assert!(bounded_faces(&paths, &AtomicBool::new(true)).is_err());
    let heavy = vec![paths[0].clone(); 1601];
    let limited = bounded_faces(&heavy, &AtomicBool::new(false)).unwrap();
    assert_eq!(limited.warning.as_deref(), Some("limit"));
    assert!(limited.regions.is_empty());
}

#[test]
fn settled_features_and_all_symmetry_axes_feed_the_same_physical_analysis() {
    use sigil_core::{
        contour::GeometryWork,
        document::SigilDoc,
        features::{FeatureContext, build_features},
        symmetry::SymmetryEngine,
    };
    let fixture: Value = serde_json::from_str(include_str!("region_vectors.json")).unwrap();
    for row in fixture["rows"].as_array().unwrap() {
        let label = row["input"]["label"].as_str().unwrap();
        let shapes: Vec<ShapeDef> = serde_json::from_value(row["input"]["shapes"].clone()).unwrap();
        let next_seq = shapes.iter().map(|s| s.seq).max().unwrap_or(0) + 1;
        let doc = SigilDoc {
            shapes,
            next_seq,
            ..Default::default()
        };
        let cancel = AtomicBool::new(false);
        let f = build_features(&doc, &FeatureContext::default(), 0.001, &cancel).unwrap();
        let mut paths = Vec::new();
        let mut seen = Vec::new();
        for source in f.active_shapes() {
            for id in f
                .aliases
                .get(&source.id)
                .cloned()
                .unwrap_or_else(|| vec![source.id.clone()])
            {
                if seen.contains(&id) {
                    continue;
                }
                seen.push(id.clone());
                paths.extend(
                    shape_paths(f.paint.get(&id).or_else(|| f.src.get(&id)).unwrap()).unwrap(),
                );
            }
        }
        let axes = SymmetryEngine::default()
            .reflection_axes(
                f.geometry.as_ref().unwrap(),
                &mut GeometryWork::new(Some(&cancel), 20_000_000),
            )
            .unwrap();
        let g = region_geometry(&paths, f.boundaries.outlines.clone(), &axes, &cancel).unwrap();
        equivalent(
            &normalize_geometry(&g),
            &row["gamePhysical"],
            &format!("{label}/gamePhysical"),
        );
        equivalent(
            &serde_json::to_value(region_rotations(&g, &cancel).unwrap()).unwrap(),
            &row["gameRotations"],
            &format!("{label}/gameRotations"),
        );
    }
}
