//! Existing web interchange envelopes. Decoding preserves unknown game fields.
use crate::document::SigilDoc;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use flate2::{Compression, read::ZlibDecoder, write::ZlibEncoder};
use serde_json::{Value, json};
use std::io::{Read, Write};

pub const TEXT_LIMIT: usize = 32 * 1024 * 1024;

pub fn pack(prefix: &str, value: &Value) -> Result<String, String> {
    let raw = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    if raw.len() > TEXT_LIMIT {
        return Err("交换数据超过 32 MiB".into());
    }
    let mut z = ZlibEncoder::new(Vec::new(), Compression::best());
    z.write_all(&raw).map_err(|e| e.to_string())?;
    let bytes = z.finish().map_err(|e| e.to_string())?;
    Ok(format!("{prefix}{}", URL_SAFE_NO_PAD.encode(bytes)))
}

pub fn unpack(prefix: &str, code: &str) -> Result<Value, String> {
    if code.len() > TEXT_LIMIT {
        return Err("交换文本超过 32 MiB".into());
    }
    let payload = code.trim().strip_prefix(prefix).ok_or("分享格式不匹配")?;
    let bytes = URL_SAFE_NO_PAD
        .decode(payload.trim_end_matches('='))
        .map_err(|e| e.to_string())?;
    let mut raw = Vec::new();
    ZlibDecoder::new(bytes.as_slice())
        .take((TEXT_LIMIT + 1) as u64)
        .read_to_end(&mut raw)
        .map_err(|e| e.to_string())?;
    if raw.len() > TEXT_LIMIT {
        return Err("解压数据超过 32 MiB".into());
    }
    serde_json::from_slice(&raw).map_err(|e| e.to_string())
}

#[derive(Debug)]
pub struct Imported {
    pub source: Value,
    pub documents: Vec<(String, String, SigilDoc)>,
    pub draft: Option<SigilDoc>,
    pub kind: &'static str,
}

pub fn import_text(raw: &str) -> Result<Imported, String> {
    if raw.len() > TEXT_LIMIT {
        return Err("导入超过 32 MiB".into());
    }
    let raw = raw.trim();
    let (kind, source) = if raw.starts_with("SW1.") {
        ("save", unpack("SW1.", raw)?)
    } else if raw.starts_with("SWD1.") {
        ("design", unpack("SWD1.", raw)?)
    } else if raw.starts_with("SWDP1.") {
        ("package", unpack("SWDP1.", raw)?)
    } else if raw.starts_with("SWL1.") {
        ("ley", unpack("SWL1.", raw)?)
    } else if raw.starts_with("SWL2.") {
        ("ley", unpack("SWL2.", raw)?)
    } else {
        (
            "json",
            serde_json::from_str(raw).map_err(|e| format!("导入 JSON: {e}"))?,
        )
    };
    let mut documents = Vec::new();
    let mut draft: Option<SigilDoc> = None;
    if kind == "design" {
        let shapes = source
            .get("s")
            .and_then(Value::as_array)
            .ok_or("SWD1 缺少图元")?;
        let mut next = 1;
        let shapes: Vec<Value> = shapes
            .iter()
            .map(|s| {
                let seq = s["i"].as_u64().unwrap_or(next);
                next = next.max(seq.saturating_add(1));
                let mut v = json!({"id":format!("s{seq}"),"seq":seq,"prim":s["p"],"p":s["v"]});
                for (short, full) in [("n", "name"), ("b", "bind"), ("k", "ink"), ("q", "paint")] {
                    if let Some(x) = s.get(short) {
                        v[full] = x.clone();
                    }
                }
                if s["g"].as_u64() == Some(1) {
                    v["guide"] = true.into();
                }
                v
            })
            .collect();
        let mut doc = json!({"shapes":shapes,"nextSeq":next});
        for (short, full) in [
            ("a", "areaPaint"),
            ("q", "paint"),
            ("u", "purpose"),
            ("w", "ins"),
        ] {
            if let Some(v) = source.get(short) {
                doc[full] = v.clone();
            }
        }
        let doc = serde_json::from_value(doc).map_err(|e| format!("图稿格式: {e}"))?;
        documents.push((
            "d1".into(),
            source["n"].as_str().unwrap_or("导入图稿").into(),
            doc,
        ));
    } else if kind == "package" {
        if source["version"].as_u64() != Some(1)
            || !matches!(source["kind"].as_str(), Some("design" | "folder"))
            || !source["name"].is_string()
        {
            return Err("SWDP1 元数据无效".into());
        }
        let list = source["designs"].as_array().ok_or("SWDP1 缺少 designs")?;
        if list.len() > 2000 {
            return Err("图稿包超过 2000 份图稿".into());
        }
        let roots = source["roots"].as_array().ok_or("SWDP1 缺少 roots")?;
        let mut ids = std::collections::BTreeSet::new();
        let mut shape_count = 0usize;
        for item in list {
            let n = item["id"]
                .as_u64()
                .filter(|n| *n > 0 && *n <= 9_007_199_254_740_991)
                .ok_or("图稿包 ID 无效")?;
            if !ids.insert(n) {
                return Err("图稿包 ID 重复".into());
            }
            let id = format!("d{n}");
            let doc: SigilDoc = serde_json::from_value(item["doc"].clone())
                .map_err(|e| format!("图稿 {id}: {e}"))?;
            doc.validate()?;
            shape_count += doc.shapes.len();
            if shape_count > 100_000 {
                return Err("图稿包图元总数超过 100000".into());
            }
            documents.push((id, item["name"].as_str().unwrap_or("导入图稿").into(), doc));
        }
        let root_ids: Vec<u64> = roots
            .iter()
            .map(|v| {
                v.as_u64()
                    .filter(|n| ids.contains(n))
                    .ok_or("图稿包根引用不存在")
            })
            .collect::<Result<_, _>>()?;
        if root_ids
            .iter()
            .collect::<std::collections::BTreeSet<_>>()
            .len()
            != root_ids.len()
            || source["kind"] == "design" && root_ids.len() != 1
        {
            return Err("图稿包根引用无效".into());
        }
        let docs: std::collections::BTreeMap<_, _> = documents
            .iter()
            .map(|(id, _, doc)| (id.as_str(), doc))
            .collect();
        let mut stack: Vec<String> = root_ids.iter().map(|n| format!("d{n}")).collect();
        let mut reached = std::collections::BTreeSet::new();
        while let Some(id) = stack.pop() {
            if !reached.insert(id.clone()) {
                continue;
            }
            let doc = docs.get(id.as_str()).ok_or("图稿包缺少子阵引用")?;
            for shape in &doc.shapes {
                if shape.prim == "sub" {
                    let did = shape.p.get("did").copied().ok_or("子阵缺少 did")?;
                    if did < 1.0 || did.fract() != 0.0 || did > 9_007_199_254_740_991.0 {
                        return Err("子阵引用编号无效".into());
                    }
                    stack.push(format!("d{}", did as u64));
                }
            }
        }
        if reached.len() != documents.len() {
            return Err("图稿包存在游离图稿".into());
        }
        if let Some(root) = root_ids.first() {
            let first = format!("d{root}");
            let index = documents.iter().position(|d| d.0 == first).unwrap();
            documents.swap(0, index);
        }
    } else if kind != "ley" {
        if source.get("shapes").is_some() {
            documents.push((
                "d1".into(),
                "导入图稿".into(),
                serde_json::from_value(source.clone()).map_err(|e| format!("图稿: {e}"))?,
            ));
        } else {
            let schema = source["schema"]
                .as_u64()
                .ok_or("缺少存档 schema 或图稿 shapes")?;
            if schema > crate::SAVE_SCHEMA {
                return Err(format!("存档 schema {schema} 需要更新的原生版本"));
            }
            let designs = source["designs"].as_object().ok_or("存档缺少 designs")?;
            for (id, item) in designs {
                let doc = serde_json::from_value(item["doc"].clone())
                    .map_err(|e| format!("图稿 {id}: {e}"))?;
                documents.push((id.clone(), item["name"].as_str().unwrap_or(id).into(), doc));
            }
            if let Some(doc) = source.pointer("/studioDraft/doc") {
                draft =
                    Some(serde_json::from_value(doc.clone()).map_err(|e| format!("草稿: {e}"))?);
            }
        }
    }
    if kind == "ley" {
        return Err("阵位图分享已成功解码；原生阵位编辑器在迁移队列中，请保留原分享码".into());
    }
    for (_, _, doc) in &documents {
        doc.validate()?;
    }
    if let Some(doc) = &draft {
        doc.validate()?;
    }
    Ok(Imported {
        source,
        documents,
        draft,
        kind,
    })
}

pub fn export_design(name: &str, doc: &SigilDoc) -> Result<String, String> {
    doc.validate()?;
    let full = serde_json::to_value(doc).map_err(|e| e.to_string())?;
    let shapes: Vec<Value> = doc
        .shapes
        .iter()
        .map(|s| {
            let source = serde_json::to_value(s).unwrap();
            let rounded: serde_json::Map<String, Value> =
                s.p.iter()
                    .map(|(k, v)| (k.clone(), json!(crate::math::js_round(v * 1e6) / 1e6)))
                    .collect();
            let mut o = json!({"i":s.seq,"p":s.prim,"v":rounded});
            for (a, b) in [("name", "n"), ("bind", "b"), ("ink", "k"), ("paint", "q")] {
                if let Some(v) = source.get(a)
                    && !v.is_null()
                {
                    o[b] = v.clone();
                }
            }
            if s.guide {
                o["g"] = 1.into();
            }
            o
        })
        .collect();
    let mut out = json!({"n":name,"s":shapes});
    for (a, b) in [
        ("areaPaint", "a"),
        ("paint", "q"),
        ("purpose", "u"),
        ("ins", "w"),
    ] {
        if let Some(v) = full.get(a)
            && !v.is_null()
        {
            out[b] = v.clone();
        }
    }
    pack("SWD1.", &out)
}

/// Package the authored reference closure, including finite cyclic programs.
pub fn export_package(
    name: &str,
    root: &str,
    library: &std::collections::BTreeMap<String, SigilDoc>,
    names: &std::collections::BTreeMap<String, String>,
) -> Result<String, String> {
    let mut stack = vec![root.to_owned()];
    let mut order = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    while let Some(id) = stack.pop() {
        if !seen.insert(id.clone()) {
            continue;
        }
        let doc = library
            .get(&id)
            .ok_or_else(|| format!("子阵 {id} 缺少正文"))?;
        doc.validate()?;
        let mut refs = Vec::new();
        for shape in &doc.shapes {
            if shape.prim == "sub" {
                let did = shape.p.get("did").copied().ok_or("子阵缺少 did")?;
                if did < 1.0 || did.fract() != 0.0 || did > 9_007_199_254_740_991.0 {
                    return Err("子阵编号无效".into());
                }
                refs.push(format!("d{}", did as u64));
            }
        }
        order.push(id);
        stack.extend(refs.into_iter().rev());
        if order.len() > 2000 {
            return Err("图稿包超过 2000 份图稿".into());
        }
    }
    let map: std::collections::BTreeMap<_, _> = order
        .iter()
        .enumerate()
        .map(|(i, id)| (id.clone(), i + 1))
        .collect();
    let mut designs = Vec::new();
    for id in &order {
        let mut doc = library[id].clone();
        for shape in &mut doc.shapes {
            if shape.prim == "sub" {
                let key = format!("d{}", shape.p["did"] as u64);
                shape.p.insert("did".into(), map[&key] as f64);
            }
        }
        designs.push(
            json!({"id":map[id],"name":names.get(id).map(String::as_str).unwrap_or(id),"doc":doc}),
        );
    }
    let code = pack(
        "SWDP1.",
        &json!({"version":1,"name":name,"kind":"design","roots":[map[root]],"designs":designs}),
    )?;
    import_text(&code)?;
    Ok(code)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unicode_roundtrip() {
        let v = json!({"name":"七重炎阵","unknown":{"x":true}});
        assert_eq!(unpack("SW1.", &pack("SW1.", &v).unwrap()).unwrap(), v);
    }
    #[test]
    fn decompression_is_bounded() {
        let mut z = ZlibEncoder::new(Vec::new(), Compression::best());
        let chunk = vec![b'x'; 1024 * 1024];
        for _ in 0..33 {
            z.write_all(&chunk).unwrap();
        }
        let code = format!("SW1.{}", URL_SAFE_NO_PAD.encode(z.finish().unwrap()));
        assert!(unpack("SW1.", &code).unwrap_err().contains("32 MiB"));
    }
    #[test]
    fn future_saves_fail_without_mutation() {
        assert!(
            import_text(r#"{"schema":19,"designs":{}}"#)
                .unwrap_err()
                .contains("schema 19")
        );
    }
    #[test]
    fn actual_web_package_selects_the_declared_root() {
        let code = include_str!("../../../fixtures/nested.swdp");
        let imported = import_text(code).unwrap();
        assert_eq!(imported.documents[0].0, "d2");
        assert_eq!(imported.documents.len(), 2);
        let library = imported
            .documents
            .iter()
            .map(|(id, _, doc)| (id.clone(), doc.clone()))
            .collect();
        let names = imported
            .documents
            .iter()
            .map(|(id, name, _)| (id.clone(), name.clone()))
            .collect();
        let exported = export_package("六重子阵", "d2", &library, &names).unwrap();
        let result = import_text(&exported).unwrap();
        assert_eq!(result.documents.len(), 2);
        assert_eq!(result.documents[0].1, "六重子阵");
        let mut value = unpack("SWDP1.", code).unwrap();
        value["designs"][1]["id"] = 1.into();
        assert!(
            import_text(&pack("SWDP1.", &value).unwrap())
                .unwrap_err()
                .contains("ID 重复")
        );
    }
    #[test]
    fn package_missing_dependencies_and_orphan_documents_are_rejected() {
        let code = include_str!("../../../fixtures/nested.swdp");
        let mut value = unpack("SWDP1.", code).unwrap();
        value["designs"][1]["doc"]["shapes"][0]["p"]["did"] = 99.into();
        assert!(import_text(&pack("SWDP1.", &value).unwrap()).is_err());
        let mut value = unpack("SWDP1.", code).unwrap();
        value["roots"] = json!([1]);
        assert!(
            import_text(&pack("SWDP1.", &value).unwrap())
                .unwrap_err()
                .contains("游离")
        );
    }
    #[test]
    fn actual_web_share_and_save_decode_preserves_document_metadata() {
        let imported = import_text(include_str!("../../../fixtures/triangle.swd")).unwrap();
        let exported = export_design(&imported.documents[0].1, &imported.documents[0].2).unwrap();
        assert_eq!(
            import_text(&exported).unwrap().documents,
            imported.documents
        );
        let save = import_text(include_str!("../../../fixtures/fresh-save.sw1")).unwrap();
        assert_eq!(save.source["schema"], 18);
        assert_eq!(save.documents.len(), 2);
    }
}
