use serde_json::{Value, json};
use sigil_core::{
    contour::GeometryWork,
    document::{Params, SigilDoc},
    features::{FeatureContext, SubFeatureContext, anchored_shapes, build_features, on_any_curve},
    geometry::Point,
    symmetry::{SubGeometry, SymmetryContext, SymmetryEngine},
};
use std::sync::atomic::AtomicBool;
struct ResolvedSub {
    context: SymmetryContext,
    loads: Vec<(Params, f64)>,
}
impl SubFeatureContext for ResolvedSub {
    fn load(&self, p: &Params) -> Result<f64, String> {
        self.loads
            .iter()
            .find(|(params, _)| params == p)
            .map(|(_, load)| *load)
            .ok_or("missing caller-resolved load".into())
    }
    fn same_geometry(&self, a: &Params, b: &Params, tol: f64) -> Result<bool, String> {
        SymmetryEngine::default().same_sub_geometry(
            a,
            b,
            &self.context,
            tol,
            &mut GeometryWork::new(None, 20_000_000),
        )
    }
    fn symmetry(&self, did: u64) -> Result<Option<SubGeometry>, String> {
        Ok(self.context.sub.get(&did).cloned())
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
fn close(a: &Value, b: &Value, path: &str) {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            assert!(
                (a - b).abs() <= 5e-11 * a.abs().max(b.abs()).max(1.0),
                "{path}: {a} != {b}"
            );
        }
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "arraylen {path}");
            for (i, (a, b)) in a.iter().zip(b).enumerate() {
                close(a, b, &format!("{path}/{i}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            assert_eq!(a.len(), b.len(), "objectkeys {path}");
            for (k, b) in b {
                close(&a[k], b, &format!("{path}/{k}"));
            }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}
#[test]
fn ordinary_features_match_typescript_topology_contacts_and_support() {
    let f: Value = serde_json::from_str(include_str!("features_vectors.json")).unwrap();
    assert!(f["rows"].as_array().unwrap().len() >= 200);
    for row in f["rows"].as_array().unwrap() {
        let doc: SigilDoc = serde_json::from_value(row["doc"].clone()).unwrap();
        let provider = row.get("sub").map(|sub| {
            let mut context = SymmetryContext::default();
            for (did, info) in sub.as_object().unwrap() {
                context.sub.insert(
                    did.parse().unwrap(),
                    SubGeometry {
                        geometry: None,
                        sym: info["sym"].as_f64().unwrap(),
                    },
                );
            }
            let loads = row["resolvedLoads"]
                .as_array()
                .unwrap()
                .iter()
                .map(|r| {
                    (
                        serde_json::from_value::<Params>(r["p"].clone()).unwrap(),
                        r["load"].as_f64().unwrap(),
                    )
                })
                .collect();
            ResolvedSub { context, loads }
        });
        let ctx = FeatureContext {
            precision: row["precision"].as_f64().unwrap(),
            sub: provider.as_ref().map(|p| p as &dyn SubFeatureContext),
        };
        let f = build_features(
            &doc,
            &ctx,
            row["tol"].as_f64().unwrap(),
            &AtomicBool::new(false),
        )
        .unwrap_or_else(|e| panic!("{}: {e}", row["label"]));
        let shapes:Vec<_>=f.shapes.iter().map(|s|{
            let mut v=json!({"id":s.id,"seq":s.seq,"prim":s.prim,"family":s.family,"load":s.load,"weight":s.weight,"active":s.active});
            if let Some(reason)=s.reason{v["reason"]=serde_json::to_value(reason).unwrap();}v
        }).collect();
        let active: Vec<_> = f.active_shapes().map(|s| s.id.clone()).collect();
        let aliases: Vec<_> = f
            .active_shapes()
            .filter_map(|s| f.aliases.get(&s.id).map(|ids| json!([s.id, ids])))
            .collect();
        let support: Vec<_> = row["queries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|q| {
                on_any_curve(
                    serde_json::from_value::<Point>(q["p"].clone()).unwrap(),
                    &f,
                    q["exceptId"].as_str().unwrap(),
                )
            })
            .collect();
        let geometry = f
            .geometry
            .as_ref()
            .map(|g| json!({"order":number(g.order),"axis":g.axis.map(number)}));
        let actual = json!({"shapes":shapes,"active":active,"circles":f.circles,"points":f.points,"aliases":aliases,
            "src":f.source_order,"paint":f.paint_order,"byId":f.shapes.iter().map(|s|s.id.clone()).collect::<Vec<_>>(),
            "anchors":anchored_shapes(&f).iter().map(|s|s.id.clone()).collect::<Vec<_>>(),"support":support,
            "boundaryIds":f.boundaries.outlines.iter().map(|e|json!({"id":e.id,"sourceIds":e.source_ids,"directIds":e.direct_ids})).collect::<Vec<_>>(),
            "geometry":geometry});
        close(&actual, &row["expected"], row["label"].as_str().unwrap());
    }
}
