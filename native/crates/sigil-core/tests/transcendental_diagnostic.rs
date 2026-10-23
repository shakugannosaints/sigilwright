use serde_json::Value;
fn value(v: &Value) -> f64 {
    f64::from_bits(u64::from_str_radix(v.as_str().unwrap(), 16).unwrap())
}
#[test]
fn exact_bit_v8_transcendental_compatibility() {
    let f: Value = serde_json::from_str(include_str!("transcendental_vectors.json")).unwrap();
    let mut native_mismatch = 0;
    let mut libm_mismatch = 0;
    let mut fixed_mismatch = Vec::new();
    let mut printed = 0;
    for row in f["rows"].as_array().unwrap() {
        let x = value(&row["x"]);
        let op = row["op"].as_str().unwrap();
        let (native, portable) = match op {
            "sin" => (x.sin(), libm::sin(x)),
            "cos" => (x.cos(), libm::cos(x)),
            "atan2" => {
                let y = value(&row["y"]);
                (y.atan2(x), libm::atan2(y, x))
            }
            _ => unreachable!(),
        };
        let expected = value(&row["expected"]);
        let fixed = match op {
            "sin" => sigil_core::math::sin(x),
            "cos" => sigil_core::math::cos(x),
            "atan2" => sigil_core::math::atan2(value(&row["y"]), x),
            _ => unreachable!(),
        };
        let same = |v: f64| v.to_bits() == expected.to_bits() || (v.is_nan() && expected.is_nan());
        if !same(fixed) {
            fixed_mismatch.push(format!("{row}: fixed={fixed:?} expected={expected:?}"));
        }
        if !same(native) {
            native_mismatch += 1;
        }
        if !same(portable) {
            libm_mismatch += 1;
            if printed < 12 {
                eprintln!(
                    "libm mismatch {op} x={x:?} native={native:?} libm={portable:?} expected={expected:?} input={row}"
                );
                printed += 1;
            }
        }
    }
    eprintln!(
        "V8 {}: native mismatches={native_mismatch}, libm mismatches={libm_mismatch}, probes={}",
        f["v8"],
        f["rows"].as_array().unwrap().len()
    );
    assert_eq!(f["rows"].as_array().unwrap().len(), 2771);
    assert!(
        fixed_mismatch.is_empty(),
        "V8 exact-bit mismatches: {}\n{}",
        fixed_mismatch.len(),
        fixed_mismatch.join("\n")
    );
}
