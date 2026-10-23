//! Diagnostic counts characterize platform libm; fixed ports use exact-bit gates.
use serde_json::Value;
use std::collections::BTreeMap;
fn value(v: &Value) -> f64 {
    f64::from_bits(u64::from_str_radix(v.as_str().unwrap(), 16).unwrap())
}
#[test]
fn diagnose_elementary_functions_and_verify_existing_v8_ports() {
    let f: Value = serde_json::from_str(include_str!("elementary_vectors.json")).unwrap();
    let mut counts: BTreeMap<String, (usize, usize, usize)> = BTreeMap::new();
    let mut samples: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut ported_mismatch = Vec::new();
    for row in f["rows"].as_array().unwrap() {
        let op = row["op"].as_str().unwrap();
        let x = value(&row["x"]);
        let expected = value(&row["expected"]);
        let (native, portable, fixed) = match op {
            "log1p" => (x.ln_1p(), libm::log1p(x), Some(sigil_core::math::log1p(x))),
            "expm1" => (x.exp_m1(), libm::expm1(x), Some(sigil_core::math::expm1(x))),
            "log" => (x.ln(), libm::log(x), Some(sigil_core::math::ln(x))),
            "exp" => (x.exp(), libm::exp(x), Some(sigil_core::math::exp(x))),
            "sqrt" => (x.sqrt(), libm::sqrt(x), Some(sigil_core::math::sqrt(x))),
            "acos" => (x.acos(), libm::acos(x), Some(sigil_core::math::acos(x))),
            "asin" => (x.asin(), libm::asin(x), Some(sigil_core::math::asin(x))),
            "atan" => (x.atan(), libm::atan(x), Some(sigil_core::math::atan(x))),
            _ => unreachable!(),
        };
        let same = |v: f64| v.to_bits() == expected.to_bits() || (v.is_nan() && expected.is_nan());
        let counts = counts.entry(op.into()).or_default();
        counts.0 += 1;
        if !same(native) {
            counts.1 += 1;
        }
        if !same(portable) {
            counts.2 += 1;
        }
        if !same(native) || !same(portable) {
            let sample = samples.entry(op.into()).or_default();
            if sample.len() < 4 {
                sample.push(format!(
                    "x={x:?} native={native:?} libm={portable:?} V8={expected:?} bits={}",
                    row["x"]
                ));
            }
        }
        if let Some(fixed) = fixed
            && !same(fixed)
        {
            ported_mismatch.push(format!("{row}: fixed={fixed:?} expected={expected:?}"));
        }
    }
    for (op, (n, std, portable)) in counts {
        eprintln!("{op}: {n} inputs, std mismatches={std}, libm mismatches={portable}");
        for sample in samples.get(&op).into_iter().flatten() {
            eprintln!("  {sample}");
        }
    }
    assert_eq!(
        f["rows"].as_array().unwrap().len(),
        f["inputs"].as_u64().unwrap() as usize * 8
    );
    assert_eq!(f["inputs"].as_u64().unwrap(), 926);
    assert!(
        ported_mismatch.is_empty(),
        "Existing V8 port mismatches: {}\n{}",
        ported_mismatch.len(),
        ported_mismatch.join("\n")
    );
}
