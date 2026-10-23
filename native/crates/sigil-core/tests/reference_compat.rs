use serde_json::{Value, json};
use sigil_core::{
    contour::GeometryWork,
    document::SigilDoc,
    ordering::json_stringify,
    reference_program::{
        ReferenceBody, ReferenceBuilder, ReferenceChildren, ReferenceDocument, ReferenceDocuments,
        ReferenceProgram, ReferenceResolver, ReferenceStep,
    },
};
use std::sync::{Arc, Mutex, atomic::AtomicBool};

#[derive(Debug)]
struct Body {
    identity: String,
    serial: usize,
}
impl ReferenceBody for Body {
    fn analysis_bytes(&self) -> usize {
        256
    }
}
#[derive(Default)]
struct Builder {
    log: Mutex<Vec<Value>>,
}
impl ReferenceBuilder<Body> for Builder {
    fn build(
        &self,
        doc: &SigilDoc,
        resolver: &mut ReferenceResolver<'_, '_, Body>,
        outer: bool,
        step: &ReferenceStep,
        key: &str,
    ) -> Result<Body, String> {
        let raw = resolver.document().raw().clone();
        let requests = if let Some(requests) = raw.get("requests").and_then(Value::as_array) {
            requests
                .iter()
                .map(|v| v.as_f64().unwrap())
                .collect::<Vec<_>>()
        } else if raw.get("mode").and_then(Value::as_str) == Some("none") {
            Vec::new()
        } else {
            doc.shapes
                .iter()
                .filter(|s| s.prim == "sub")
                .map(|s| s.p["did"])
                .collect()
        };
        for did in requests {
            resolver.child(did)?;
        }
        let resolved = resolver
            .children()
            .entries()
            .iter()
            .map(|(did, body)| json!([did, body.as_ref().map(|b| &b.identity)]))
            .collect::<Vec<_>>();
        let signature = if let Some(length) = raw.get("internLength").and_then(Value::as_u64) {
            "L".repeat(length as usize)
        } else {
            json_stringify(&json!([raw, resolved]))
        };
        let identity = resolver.intern(signature)?;
        if raw.get("fail").and_then(Value::as_bool) == Some(true) {
            return Err("intentional fixture failure".into());
        }
        let children = resolver
            .children()
            .entries()
            .iter()
            .map(|(did, b)| json!([did, b.as_ref().map(|b| b.serial)]))
            .collect::<Vec<_>>();
        let mut log = self.log.lock().unwrap();
        let serial = log.len() + 1;
        log.push(json!({"id":step.id,"remaining":step.remaining,"source":step.source.raw(),"doc":raw,"outer":outer,"key":key,"identity":identity,"serial":serial,"children":children}));
        Ok(Body { identity, serial })
    }
}
fn documents(value: &Value) -> ReferenceDocuments {
    let entries: Vec<(String, Value)> = serde_json::from_value(value.clone()).unwrap();
    ReferenceDocuments::from_values(entries).unwrap()
}
fn summary(body: Option<&Arc<Body>>) -> Value {
    body.map(|b| json!({"identity":b.identity,"serial":b.serial}))
        .unwrap_or(Value::Null)
}
fn children(children: &ReferenceChildren<Body>) -> Value {
    json!(
        children
            .entries()
            .iter()
            .map(|(did, b)| json!([did, summary(b.as_ref())]))
            .collect::<Vec<_>>()
    )
}
fn optional_document(value: Option<&Value>) -> Option<ReferenceDocument> {
    value.map(|v| ReferenceDocument::from_value(v.clone()).unwrap())
}
fn canonical(value: &Value) -> Value {
    serde_json::from_str(&json_stringify(value)).unwrap()
}

#[test]
fn lazy_finite_reference_keys_identity_reuse_and_transactions_match_actual_typescript() {
    let fixture: Value = serde_json::from_str(include_str!("reference_vectors.json")).unwrap();
    let suites = fixture["suites"].as_array().unwrap();
    assert!(suites.len() >= 13);
    for suite in suites {
        let label = suite["label"].as_str().unwrap();
        let builder = Arc::new(Builder::default());
        let mut programs = vec![
            ReferenceProgram::new(
                documents(&suite["docs"]),
                suite["depth"].as_i64().unwrap() as i32,
                suite["cycles"].as_bool().unwrap(),
                builder.clone(),
            )
            .unwrap(),
        ];
        let mut active = 0;
        for (index, action) in suite["actions"].as_array().unwrap().iter().enumerate() {
            let mut work = GeometryWork::new(None, 50_000_000);
            let result = (|| -> Result<Value, String> {
                match action["kind"].as_str().unwrap() {
                    "evaluate" => {
                        let ancestors = action
                            .get("ancestors")
                            .map(|v| serde_json::from_value::<Vec<String>>(v.clone()).unwrap())
                            .unwrap_or_default();
                        let remaining = action.get("remaining").map(|v| v.as_i64().unwrap() as i32);
                        let body = programs[active].evaluate(
                            action["id"].as_str().unwrap(),
                            optional_document(action.get("draft")),
                            remaining,
                            &ancestors,
                            &mut work,
                        )?;
                        Ok(summary(body.as_ref()))
                    }
                    "resolve" => Ok(children(&programs[active].resolve_children(
                        action["id"].as_str().unwrap(),
                        ReferenceDocument::from_value(action["doc"].clone())?,
                        &mut work,
                    )?)),
                    "update" => {
                        programs[active].update_documents(documents(&action["docs"]));
                        Ok(Value::Null)
                    }
                    "spawn" => {
                        let mut next = ReferenceProgram::new(
                            documents(&action["docs"]),
                            action["depth"].as_i64().unwrap() as i32,
                            action["cycles"].as_bool().unwrap(),
                            builder.clone(),
                        )?;
                        if let Some(previous) = action.get("reuse").and_then(Value::as_u64) {
                            next.reuse(&programs[previous as usize]);
                        }
                        programs.push(next);
                        active = programs.len() - 1;
                        Ok(Value::Null)
                    }
                    "fillResolve" => {
                        let count = action["count"].as_u64().unwrap();
                        let docs = (1..=count)
                            .map(|i| (format!("d{i}"), json!({"shapes":[],"nextSeq":1})))
                            .collect::<Vec<_>>();
                        programs[active].update_documents(ReferenceDocuments::from_values(docs)?);
                        let shapes=(1..=count).map(|i|json!({"id":format!("s{i}"),"seq":i,"prim":"sub","p":{"cx":0,"cy":0,"r":0.5,"rot":0,"did":i}})).collect::<Vec<_>>();
                        Ok(children(&programs[active].resolve_children(
                            "root",
                            ReferenceDocument::from_value(
                                json!({"shapes":shapes,"nextSeq":count+1}),
                            )?,
                            &mut work,
                        )?))
                    }
                    other => panic!("unknown action {other}"),
                }
            })();
            let (error, result) = match result {
                Ok(value) => (None, value),
                Err(error) => (Some(error), Value::Null),
            };
            let actual = json!({"result":result,"error":error,"builds":builder.log.lock().unwrap().len(),"stats":programs[active].stats(),"memo_keys":programs[active].memo_keys()});
            assert_eq!(
                canonical(&actual),
                canonical(&suite["observations"][index]),
                "{label} action {index}"
            );
        }
        assert_eq!(
            canonical(&json!(*builder.log.lock().unwrap())),
            canonical(&suite["log"]),
            "{label} full lazy build trace"
        );
    }
}

#[test]
fn cancelled_or_exhausted_transactions_preserve_their_explicit_error() {
    let docs =
        ReferenceDocuments::from_values(vec![("d0".into(), json!({"shapes":[],"nextSeq":1}))])
            .unwrap();
    let mut program = ReferenceProgram::new(docs, 2, false, Arc::new(Builder::default())).unwrap();
    let cancelled = AtomicBool::new(true);
    assert!(
        program
            .evaluate(
                "d0",
                None,
                None,
                &[],
                &mut GeometryWork::new(Some(&cancelled), usize::MAX)
            )
            .unwrap_err()
            .contains("cancelled")
    );
    assert!(
        program
            .evaluate("d0", None, None, &[], &mut GeometryWork::new(None, 0))
            .unwrap_err()
            .contains("budget")
    );
    assert_eq!(program.stats().memo_entries, 0);
    assert!(
        program
            .evaluate(
                "d0",
                None,
                Some(33),
                &[],
                &mut GeometryWork::new(None, 1000)
            )
            .unwrap_err()
            .contains("depth")
    );
}

#[test]
fn resolved_children_own_only_the_resolved_bodies_and_remember_missing_values() {
    let raw = json!({"shapes":[{"id":"s1","seq":1,"prim":"sub","p":{"cx":0,"cy":0,"r":0.5,"rot":0,"did":99}}],"nextSeq":2});
    let mut program = ReferenceProgram::new(
        ReferenceDocuments::default(),
        1,
        false,
        Arc::new(Builder::default()),
    )
    .unwrap();
    let snapshot = program
        .resolve_children(
            "draft",
            ReferenceDocument::from_value(raw).unwrap(),
            &mut GeometryWork::new(None, 1000),
        )
        .unwrap();
    drop(program);
    assert!(snapshot.get(99.0).is_some_and(Option::is_none));
    assert!(snapshot.get(1.0).is_none());
}
