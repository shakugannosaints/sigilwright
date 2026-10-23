//! Shared finite reference semantics from sigil/reference-program.ts.
//! Builders request children lazily. Resolver snapshots contain resolved bodies,
//! rather than retaining an editable document transaction or recursive callback.
use crate::{
    contour::GeometryWork,
    document::{Params, SigilDoc},
    ordering::{json_stringify, number_string, utf16_compare},
};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    sync::Arc,
};

const MEMO_LIMIT: usize = 1024;
const BYTE_LIMIT: usize = 32 * 1024 * 1024;
pub const MAX_REFERENCE_DEPTH: i32 = 32;

/// Raw property order belongs to exact closure keys; typed data belongs to the
/// builder. Both representations are replaced atomically when a draft changes.
#[derive(Clone, Debug)]
pub struct ReferenceDocument {
    doc: Arc<SigilDoc>,
    raw: Arc<Value>,
}
impl ReferenceDocument {
    pub fn from_value(raw: Value) -> Result<Self, String> {
        let doc =
            serde_json::from_value(raw.clone()).map_err(|e| format!("reference document: {e}"))?;
        Ok(Self {
            doc: Arc::new(doc),
            raw: Arc::new(raw),
        })
    }
    pub fn from_doc(doc: SigilDoc) -> Result<Self, String> {
        let raw = serde_json::to_value(&doc).map_err(|e| e.to_string())?;
        Ok(Self {
            doc: Arc::new(doc),
            raw: Arc::new(raw),
        })
    }
    pub fn doc(&self) -> &SigilDoc {
        &self.doc
    }
    pub fn raw(&self) -> &Value {
        &self.raw
    }
    fn local_leaf(&self) -> Self {
        let mut doc = (*self.doc).clone();
        for shape in &mut doc.shapes {
            if shape.prim == "sub" {
                shape.prim = "circle".into();
                shape.p = ["cx", "cy", "r"]
                    .into_iter()
                    .filter_map(|key| shape.p.get(key).map(|&value| (key.to_owned(), value)))
                    .collect::<Params>();
                shape.bind = None;
            }
        }
        let mut raw = (*self.raw).clone();
        if let Some(shapes) = raw.get_mut("shapes").and_then(Value::as_array_mut) {
            for shape in shapes {
                if shape.get("prim").and_then(Value::as_str) != Some("sub") {
                    continue;
                }
                if let Some(object) = shape.as_object_mut() {
                    let mut p = serde_json::Map::new();
                    for key in ["cx", "cy", "r"] {
                        if let Some(value) = object.get("p").and_then(|p| p.get(key)).cloned() {
                            p.insert(key.into(), value);
                        }
                    }
                    object.insert("prim".into(), Value::String("circle".into()));
                    object.insert("p".into(), Value::Object(p));
                    // Object spread retains all surviving property positions.
                    // preserve_order Map::remove uses swap_remove instead.
                    object.shift_remove("bind");
                }
            }
        }
        Self {
            doc: Arc::new(doc),
            raw: Arc::new(raw),
        }
    }
}

/// Entries preserve the caller's Object.entries order. Duplicate IDs update the
/// existing slot, just like Object.fromEntries overwriting an existing property.
#[derive(Clone, Debug, Default)]
pub struct ReferenceDocuments {
    entries: Vec<(String, ReferenceDocument)>,
    indices: BTreeMap<String, usize>,
}
impl ReferenceDocuments {
    pub fn new(entries: impl IntoIterator<Item = (String, ReferenceDocument)>) -> Self {
        let mut docs = Self::default();
        for (id, doc) in entries {
            docs.insert(id, doc);
        }
        docs
    }
    pub fn from_docs(
        entries: impl IntoIterator<Item = (String, SigilDoc)>,
    ) -> Result<Self, String> {
        let mut docs = Self::default();
        for (id, doc) in entries {
            docs.insert(id, ReferenceDocument::from_doc(doc)?);
        }
        Ok(docs)
    }
    pub fn from_values(entries: impl IntoIterator<Item = (String, Value)>) -> Result<Self, String> {
        let mut docs = Self::default();
        for (id, doc) in entries {
            docs.insert(id, ReferenceDocument::from_value(doc)?);
        }
        Ok(docs)
    }
    pub fn get(&self, id: &str) -> Option<&ReferenceDocument> {
        self.indices.get(id).map(|&i| &self.entries[i].1)
    }
    pub fn entries(&self) -> &[(String, ReferenceDocument)] {
        &self.entries
    }
    pub fn insert(&mut self, id: String, doc: ReferenceDocument) {
        if let Some(&i) = self.indices.get(&id) {
            self.entries[i].1 = doc;
        } else {
            self.indices.insert(id.clone(), self.entries.len());
            self.entries.push((id, doc));
        }
    }
}

/// Weight is the retained analysis portion, corresponding to analysisBytes in
/// the TypeScript implementation. The program adds key and entry overhead.
pub trait ReferenceBody: Send + Sync + 'static {
    fn analysis_bytes(&self) -> usize;
}
pub trait ReferenceBuilder<B: ReferenceBody>: Send + Sync + 'static {
    fn build(
        &self,
        doc: &SigilDoc,
        resolver: &mut ReferenceResolver<'_, '_, B>,
        outer: bool,
        step: &ReferenceStep,
        key: &str,
    ) -> Result<B, String>;
}
#[derive(Clone, Debug)]
pub struct ReferenceStep {
    pub id: String,
    pub remaining: i32,
    pub source: ReferenceDocument,
}

/// JS Map<number,...> insertion order, including memoized missing children.
pub struct ReferenceChildren<B: ReferenceBody> {
    entries: Vec<(f64, Option<Arc<B>>)>,
    indices: BTreeMap<u64, usize>,
}
impl<B: ReferenceBody> Default for ReferenceChildren<B> {
    fn default() -> Self {
        Self {
            entries: Vec::new(),
            indices: BTreeMap::new(),
        }
    }
}
impl<B: ReferenceBody> Clone for ReferenceChildren<B> {
    fn clone(&self) -> Self {
        Self {
            entries: self.entries.clone(),
            indices: self.indices.clone(),
        }
    }
}
fn number_key(value: f64) -> u64 {
    if value == 0.0 {
        0
    } else if value.is_nan() {
        f64::NAN.to_bits()
    } else {
        value.to_bits()
    }
}
impl<B: ReferenceBody> ReferenceChildren<B> {
    pub fn get(&self, did: f64) -> Option<&Option<Arc<B>>> {
        self.indices
            .get(&number_key(did))
            .map(|&index| &self.entries[index].1)
    }
    pub fn entries(&self) -> &[(f64, Option<Arc<B>>)] {
        &self.entries
    }
    fn insert(&mut self, did: f64, value: Option<Arc<B>>) {
        let key = number_key(did);
        if let Some(&index) = self.indices.get(&key) {
            self.entries[index].1 = value;
        } else {
            self.indices.insert(key, self.entries.len());
            self.entries
                .push((if did == 0.0 { 0.0 } else { did }, value));
        }
    }
}

#[derive(Clone)]
struct References {
    key: String,
    ids: BTreeSet<String>,
}
struct EvaluationProgram {
    docs: Arc<ReferenceDocuments>,
    references: BTreeMap<String, References>,
}

pub struct ReferenceResolver<'a, 'cancel, B: ReferenceBody> {
    owner: &'a mut ReferenceProgram<B>,
    transaction: &'a mut EvaluationProgram,
    id: String,
    remaining: i32,
    ancestors: Vec<String>,
    children: ReferenceChildren<B>,
    document: ReferenceDocument,
    work: &'a mut GeometryWork<'cancel>,
}
impl<'cancel, B: ReferenceBody> ReferenceResolver<'_, 'cancel, B> {
    pub fn child(&mut self, did: f64) -> Result<Option<Arc<B>>, String> {
        self.work.step()?;
        if let Some(value) = self.children.get(did) {
            return Ok(value.clone());
        }
        let value = if self.remaining > 0 {
            let mut ancestors = self.ancestors.clone();
            ancestors.push(self.id.clone());
            self.owner.body(
                &format!("d{}", number_string(did)),
                self.remaining - 1,
                ancestors,
                self.transaction,
                self.work,
            )?
        } else {
            None
        };
        self.children.insert(did, value.clone());
        Ok(value)
    }
    pub fn intern(&mut self, signature: impl Into<String>) -> Result<String, String> {
        self.work.step()?;
        Ok(self.owner.intern(signature.into()))
    }
    pub fn children(&self) -> &ReferenceChildren<B> {
        &self.children
    }
    pub fn resolved_children(&self) -> ReferenceChildren<B> {
        self.children.clone()
    }
    pub fn document(&self) -> &ReferenceDocument {
        &self.document
    }
    pub fn work(&mut self) -> &mut GeometryWork<'cancel> {
        self.work
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct ReferenceStats {
    pub memo_entries: usize,
    pub memo_bytes: usize,
    pub identities: usize,
    pub identity_bytes: usize,
    pub next_identity: u64,
}
pub struct ReferenceProgram<B: ReferenceBody> {
    docs: Arc<ReferenceDocuments>,
    depth: i32,
    cycles: bool,
    builder: Arc<dyn ReferenceBuilder<B>>,
    memo: BTreeMap<String, Arc<B>>,
    memo_windows: VecDeque<String>,
    memo_bytes: usize,
    identities: BTreeMap<String, String>,
    identity_bytes: usize,
    next_identity: u64,
}
impl<B: ReferenceBody> ReferenceProgram<B> {
    pub fn depth(&self) -> i32 {
        self.depth
    }
    pub fn new(
        docs: ReferenceDocuments,
        depth: i32,
        cycles: bool,
        builder: Arc<dyn ReferenceBuilder<B>>,
    ) -> Result<Self, String> {
        if depth > MAX_REFERENCE_DEPTH {
            return Err(format!("reference depth exceeds {MAX_REFERENCE_DEPTH}"));
        }
        Ok(Self {
            docs: Arc::new(docs),
            depth,
            cycles,
            builder,
            memo: BTreeMap::new(),
            memo_windows: VecDeque::new(),
            memo_bytes: 0,
            identities: BTreeMap::new(),
            identity_bytes: 0,
            next_identity: 0,
        })
    }
    pub fn update_documents(&mut self, docs: ReferenceDocuments) {
        self.docs = Arc::new(docs);
    }
    pub fn intern(&mut self, signature: String) -> String {
        if let Some(identity) = self.identities.get(&signature) {
            return identity.clone();
        }
        let identity = format!("reference:{}", self.next_identity);
        self.next_identity += 1;
        self.identity_bytes = self.identity_bytes.saturating_add(
            signature
                .encode_utf16()
                .count()
                .saturating_mul(2)
                .saturating_add(64),
        );
        self.identities.insert(signature, identity.clone());
        identity
    }
    /// Context equivalence is a caller precondition, as in the source. Content
    /// closure keys still protect drafts and replacements with equal revisions.
    pub fn reuse(&mut self, previous: &Self) {
        if self.depth != previous.depth || self.cycles != previous.cycles {
            return;
        }
        self.memo = previous.memo.clone();
        self.memo_windows = previous.memo_windows.clone();
        self.memo_bytes = previous.memo_bytes;
        self.identities = previous.identities.clone();
        self.identity_bytes = previous.identity_bytes;
        self.next_identity = previous.next_identity;
    }
    pub fn stats(&self) -> ReferenceStats {
        ReferenceStats {
            memo_entries: self.memo.len(),
            memo_bytes: self.memo_bytes,
            identities: self.identities.len(),
            identity_bytes: self.identity_bytes,
            next_identity: self.next_identity,
        }
    }
    pub fn memo_keys(&self) -> Vec<&str> {
        self.memo_windows.iter().map(String::as_str).collect()
    }
    pub fn evaluate(
        &mut self,
        id: &str,
        draft: Option<ReferenceDocument>,
        remaining: Option<i32>,
        ancestors: &[String],
        work: &mut GeometryWork<'_>,
    ) -> Result<Option<Arc<B>>, String> {
        let remaining = remaining.unwrap_or(self.depth);
        if remaining < 0 {
            return Ok(None);
        }
        if remaining > MAX_REFERENCE_DEPTH {
            return Err(format!("reference depth exceeds {MAX_REFERENCE_DEPTH}"));
        }
        let mut docs = self.docs.clone();
        if let Some(draft) = draft {
            Arc::make_mut(&mut docs).insert(id.to_owned(), draft);
        }
        let mut transaction = EvaluationProgram {
            docs,
            references: BTreeMap::new(),
        };
        let result = self.body(id, remaining, ancestors.to_vec(), &mut transaction, work);
        self.trim();
        result
    }
    pub fn resolve_children(
        &mut self,
        id: &str,
        doc: ReferenceDocument,
        work: &mut GeometryWork<'_>,
    ) -> Result<ReferenceChildren<B>, String> {
        let mut docs = self.docs.clone();
        Arc::make_mut(&mut docs).insert(id.to_owned(), doc.clone());
        let mut transaction = EvaluationProgram {
            docs,
            references: BTreeMap::new(),
        };
        let mut children = ReferenceChildren::default();
        let result = (|| {
            for shape in &doc.doc().shapes {
                work.step()?;
                if shape.prim != "sub" {
                    continue;
                }
                let did = shape.p.get("did").copied().unwrap_or(f64::NAN);
                if children.get(did).is_some() {
                    continue;
                }
                let child = if self.depth > 0 {
                    self.body(
                        &format!("d{}", number_string(did)),
                        self.depth - 1,
                        vec![id.to_owned()],
                        &mut transaction,
                        work,
                    )?
                } else {
                    None
                };
                children.insert(did, child);
            }
            Ok(children)
        })();
        self.trim();
        result
    }
    fn trim(&mut self) {
        if self.memo.len() > MEMO_LIMIT
            || self.memo_bytes.saturating_add(self.identity_bytes) > BYTE_LIMIT
        {
            self.memo.clear();
            self.memo_windows.clear();
            self.identities.clear();
            self.memo_bytes = 0;
            self.identity_bytes = 0;
        }
    }
    fn references(
        &self,
        id: &str,
        transaction: &mut EvaluationProgram,
        work: &mut GeometryWork<'_>,
    ) -> Result<References, String> {
        if let Some(value) = transaction.references.get(id) {
            return Ok(value.clone());
        }
        let mut ids = BTreeSet::new();
        let mut pending = vec![id.to_owned()];
        let mut at = 0;
        while at < pending.len() {
            work.step()?;
            let current = pending[at].clone();
            at += 1;
            if !ids.insert(current.clone()) {
                continue;
            }
            if let Some(doc) = transaction.docs.get(&current) {
                for shape in &doc.doc().shapes {
                    work.step()?;
                    if shape.prim == "sub" {
                        let did = shape
                            .p
                            .get("did")
                            .map(|&did| number_string(did))
                            .unwrap_or_else(|| "undefined".into());
                        pending.push(format!("d{did}"));
                    }
                }
            }
        }
        let mut ordered = ids.iter().cloned().collect::<Vec<_>>();
        ordered.sort_by(|a, b| utf16_compare(a, b));
        let entries = ordered
            .into_iter()
            .map(|child| {
                let source = transaction.docs.get(&child).map(|d| d.raw().clone());
                json!([child, source])
            })
            .collect::<Vec<_>>();
        let result = References {
            key: json_stringify(&Value::Array(entries)),
            ids,
        };
        transaction.references.insert(id.to_owned(), result.clone());
        Ok(result)
    }
    fn body(
        &mut self,
        id: &str,
        remaining: i32,
        ancestors: Vec<String>,
        transaction: &mut EvaluationProgram,
        work: &mut GeometryWork<'_>,
    ) -> Result<Option<Arc<B>>, String> {
        work.step()?;
        let Some(saved) = transaction.docs.get(id).cloned() else {
            return Ok(None);
        };
        if !self.cycles && ancestors.iter().any(|parent| parent == id) {
            return Ok(None);
        }
        let refs = self.references(id, transaction, work)?;
        let retained = if self.cycles {
            Vec::new()
        } else {
            ancestors
                .iter()
                .filter(|parent| refs.ids.contains(*parent))
                .cloned()
                .collect()
        };
        let key = json_stringify(&json!([id, remaining, retained, refs.key]));
        if let Some(cached) = self.memo.get(&key).cloned() {
            self.memo_windows.retain(|old| old != &key);
            self.memo_windows.push_back(key);
            return Ok(Some(cached));
        }
        let doc = if remaining == 0 {
            saved.local_leaf()
        } else {
            saved.clone()
        };
        let builder = self.builder.clone();
        let outer = remaining == self.depth;
        let step = ReferenceStep {
            id: id.to_owned(),
            remaining,
            source: saved,
        };
        let result = {
            let mut resolver = ReferenceResolver {
                owner: self,
                transaction,
                id: id.to_owned(),
                remaining,
                ancestors,
                children: ReferenceChildren::default(),
                document: doc.clone(),
                work,
            };
            builder.build(doc.doc(), &mut resolver, outer, &step, &key)
        }?;
        self.memo_bytes = self
            .memo_bytes
            .saturating_add(key.encode_utf16().count().saturating_mul(2))
            .saturating_add(result.analysis_bytes())
            .saturating_add(512);
        let result = Arc::new(result);
        self.memo.insert(key.clone(), result.clone());
        self.memo_windows.push_back(key);
        Ok(Some(result))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Body;
    impl ReferenceBody for Body {
        fn analysis_bytes(&self) -> usize {
            0
        }
    }

    #[test]
    fn child_map_preserves_same_value_zero_and_first_insertion_order() {
        let mut children = ReferenceChildren::<Body>::default();
        children.insert(-0.0, None);
        children.insert(3.0, None);
        children.insert(0.0, Some(Arc::new(Body)));
        children.insert(f64::NAN, None);
        children.insert(f64::from_bits(0x7ff8_0000_0000_0001), Some(Arc::new(Body)));
        assert_eq!(children.entries.len(), 3);
        assert_eq!(children.entries[0].0.to_bits(), 0);
        assert_eq!(children.entries[1].0, 3.0);
        assert!(children.get(-0.0).is_some_and(Option::is_some));
        assert!(children.get(f64::NAN).is_some_and(Option::is_some));
    }
}
