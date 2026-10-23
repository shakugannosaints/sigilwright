//! Browser document interchange. Presentation and future fields survive edits.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub type Params = BTreeMap<String, f64>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Binding {
    pub construct: String,
    pub source: String,
    pub args: Params,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ShapeDef {
    pub id: String,
    pub seq: u64,
    pub prim: String,
    pub p: Params,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub guide: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bind: Option<Binding>,
    /// Includes ink, paint and extensions; geometric edits retain these bytes' values.
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl ShapeDef {
    pub fn new(seq: u64, prim: impl Into<String>, p: Params) -> Self {
        Self {
            id: format!("s{seq}"),
            seq,
            prim: prim.into(),
            p,
            guide: false,
            name: None,
            bind: None,
            extra: BTreeMap::new(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SigilDoc {
    pub shapes: Vec<ShapeDef>,
    #[serde(rename = "nextSeq")]
    pub next_seq: u64,
    /// Includes purpose, inscription, boundary paint and area paint.
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl Default for SigilDoc {
    fn default() -> Self {
        Self {
            shapes: Vec::new(),
            next_seq: 1,
            extra: BTreeMap::new(),
        }
    }
}

impl SigilDoc {
    /// Structural validation is deliberately independent of gameplay unlocks.
    pub fn validate(&self) -> Result<(), String> {
        if self.shapes.len() > 100_000 {
            return Err("document shape budget exceeded".into());
        }
        if self.next_seq == 0 || self.next_seq > 9_007_199_254_740_991 {
            return Err("nextSeq must be positive".into());
        }
        if self
            .extra
            .get("dimension")
            .is_some_and(|v| v.as_u64() != Some(2))
        {
            return Err("unsupported document dimension; retain the original archive".into());
        }
        if self
            .extra
            .get("spatial")
            .and_then(|v| v.get("objects"))
            .and_then(Value::as_array)
            .is_some_and(|v| !v.is_empty())
        {
            return Err("unsupported spatial objects; retain the original archive".into());
        }
        let mut ids = BTreeSet::new();
        let mut sequences = BTreeSet::new();
        for shape in &self.shapes {
            if shape.id.is_empty() || shape.id.len() > 1024 || !ids.insert(&shape.id) {
                return Err(format!("invalid or duplicate shape id: {}", shape.id));
            }
            if shape.seq >= self.next_seq || shape.seq == 0 || !sequences.insert(shape.seq) {
                return Err(format!("shape {} has an invalid sequence", shape.id));
            }
            if shape.prim.is_empty() || shape.prim.len() > 128 || shape.p.len() > 128 {
                return Err(format!("shape {} exceeds parameter limits", shape.id));
            }
            if shape.p.values().any(|v| !v.is_finite()) {
                return Err(format!("shape {} has a non-finite parameter", shape.id));
            }
            if let Some(binding) = &shape.bind
                && (binding.args.len() > 128 || binding.args.values().any(|v| !v.is_finite()))
            {
                return Err(format!("shape {} has invalid binding arguments", shape.id));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_fields_survive_round_trip_and_parameter_edits() {
        let original: Value = serde_json::json!({"shapes":[{"id":"s1","seq":1,"prim":"circle",
            "p":{"cx":0,"cy":0,"r":0.5},"paint":[{"from":0,"to":1,"color":"fire"}],
            "future":{"v":4}}],"nextSeq":2,"ins":{"text":"试验"},"areaPaint":{"fills":[]}});
        let doc: SigilDoc = serde_json::from_value(original.clone()).unwrap();
        doc.validate().unwrap();
        let roundtrip: SigilDoc =
            serde_json::from_value(serde_json::to_value(&doc).unwrap()).unwrap();
        assert_eq!(roundtrip, doc);
        assert_eq!(doc.shapes[0].extra["paint"], original["shapes"][0]["paint"]);
        assert_eq!(doc.extra["areaPaint"], original["areaPaint"]);
        let mut next = doc;
        next.shapes[0].p.insert("r".into(), 0.4);
        assert_eq!(
            next.shapes[0].extra["future"],
            original["shapes"][0]["future"]
        );
        assert_eq!(next.extra["ins"], original["ins"]);
    }

    #[test]
    fn rejects_ambiguous_ids_and_exhausted_sequences() {
        let mut doc = SigilDoc {
            shapes: vec![ShapeDef::new(1, "circle", Params::new())],
            next_seq: 2,
            ..Default::default()
        };
        doc.shapes.push(doc.shapes[0].clone());
        assert!(doc.validate().is_err());
        doc.shapes.pop();
        doc.next_seq = 1;
        assert!(doc.validate().is_err());
    }
}
