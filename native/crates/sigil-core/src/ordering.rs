//! Stable ordering for the migration baseline's JavaScript comparisons.
//! Default Array.sort compares UTF-16 units; localeCompare uses the captured
//! zh-CN ICU collation. Keeping them separate preserves tolerant first matches.
use icu_collator::{Collator, CollatorBorrowed, options::CollatorOptions};
use std::{cmp::Ordering, sync::OnceLock};

pub const BASELINE_LOCALE: &str = "zh-CN";

pub fn locale_compare(a: &str, b: &str) -> Ordering {
    static COLLATOR: OnceLock<CollatorBorrowed<'static>> = OnceLock::new();
    COLLATOR
        .get_or_init(|| {
            let locale: icu_locale::Locale = BASELINE_LOCALE.parse().expect("constant locale");
            Collator::try_new(locale.into(), CollatorOptions::default())
                .expect("compiled zh-CN collation data")
        })
        .compare(a, b)
}

pub fn utf16_compare(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// ECMAScript Number::toString spelling, including signed zero and exponents.
pub fn number_string(value: f64) -> String {
    ryu_js::Buffer::new().format(value).to_owned()
}

/// JSON.stringify's number spelling and object insertion order at exchange keys.
pub fn json_stringify(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Number(n) => n
            .as_f64()
            .map(number_string)
            .unwrap_or_else(|| n.to_string()),
        serde_json::Value::Array(v) => format!(
            "[{}]",
            v.iter().map(json_stringify).collect::<Vec<_>>().join(",")
        ),
        serde_json::Value::Object(v) => {
            let array_index = |key: &str| {
                key.parse::<u32>()
                    .ok()
                    .filter(|n| *n < u32::MAX && n.to_string() == key)
            };
            let mut keys = v.keys().collect::<Vec<_>>();
            keys.sort_by(|a, b| match (array_index(a), array_index(b)) {
                (Some(a), Some(b)) => a.cmp(&b),
                (Some(_), None) => Ordering::Less,
                (None, Some(_)) => Ordering::Greater,
                _ => Ordering::Equal,
            });
            format!(
                "{{{}}}",
                keys.iter()
                    .map(|k| format!(
                        "{}:{}",
                        serde_json::to_string(k).expect("JSON key"),
                        json_stringify(&v[*k])
                    ))
                    .collect::<Vec<_>>()
                    .join(",")
            )
        }
        _ => value.to_string(),
    }
}
