//! Layered numbers compatible with the arithmetic used by Sigilwright's web core.
//!
//! Ported from break_eternity.js 2.1.3 (Patashu / Timothy Stiles).
//! Supports ordinary/scientific, repeated-e, `(e^N)X`, and `A^B` input. Hyper-
//! operators, fractional/negative layer counts and malformed inputs return errors.
//! Like the web library, this is approximate floating-point arithmetic, not decimal
//! accounting. `Display` is a round-trippable exchange representation; UI notation
//! and JS's exact shortest-number spelling are separate concerns.
//!
//! MIT License
//! Copyright (c) 2019 Timothy Stiles
//!
//! Permission is hereby granted, free of charge, to any person obtaining a copy
//! of this software and associated documentation files (the "Software"), to deal
//! in the Software without restriction, including without limitation the rights
//! to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//! copies of the Software, and to permit persons to whom the Software is
//! furnished to do so, subject to the following conditions:
//!
//! The above copyright notice and this permission notice shall be included in all
//! copies or substantial portions of the Software.
//!
//! THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//! IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//! FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//! AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//! LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//! OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//! SOFTWARE.

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};
use std::{cmp::Ordering, fmt, str::FromStr};

const EXP_LIMIT: f64 = 9e15;
const FIRST_NEG_LAYER: f64 = 1.0 / EXP_LIMIT;
const SIGNIFICANT_DIGITS: f64 = 17.0;

/// Value is `sign * 10^(10^(...mag))`, with `layer` powers of ten.
/// Negative magnitude at positive layers denotes a reciprocal-sized value.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct LayeredNumber {
    pub sign: f64,
    pub layer: f64,
    pub mag: f64,
}

impl LayeredNumber {
    pub const ZERO: Self = Self {
        sign: 0.0,
        layer: 0.0,
        mag: 0.0,
    };
    pub const ONE: Self = Self {
        sign: 1.0,
        layer: 0.0,
        mag: 1.0,
    };
    pub const NAN: Self = Self {
        sign: f64::NAN,
        layer: f64::NAN,
        mag: f64::NAN,
    };
    pub const INFINITY: Self = Self {
        sign: 1.0,
        layer: f64::INFINITY,
        mag: f64::INFINITY,
    };

    pub fn from_f64(value: f64) -> Self {
        Self::from_components(js_sign(value), 0.0, value.abs())
    }

    pub fn from_components(sign: f64, layer: f64, mag: f64) -> Self {
        Self { sign, layer, mag }.normalize()
    }

    /// Normalizes components with the same layer boundaries as break_eternity.
    pub fn normalize(mut self) -> Self {
        if self.sign == 0.0
            || (self.mag == 0.0 && self.layer == 0.0)
            || (self.mag == f64::NEG_INFINITY && self.layer > 0.0 && self.layer.is_finite())
        {
            return Self::ZERO;
        }
        if self.layer == 0.0 && self.mag < 0.0 {
            self.mag = -self.mag;
            self.sign = -self.sign;
        }
        if self.mag.is_infinite() || self.layer.is_infinite() {
            self.mag = f64::INFINITY;
            self.layer = f64::INFINITY;
            return self;
        }
        if self.layer == 0.0 && self.mag < FIRST_NEG_LAYER {
            self.layer += 1.0;
            self.mag = js_log10(self.mag);
            return self;
        }
        let mut absolute = self.mag.abs();
        let mut sign = js_sign(self.mag);
        if absolute >= EXP_LIMIT {
            self.layer += 1.0;
            self.mag = sign * js_log10(absolute);
            return self;
        }
        while absolute < js_log10(EXP_LIMIT) && self.layer > 0.0 {
            self.layer -= 1.0;
            if self.layer == 0.0 {
                self.mag = pow10_f64(self.mag);
            } else {
                self.mag = sign * pow10_f64(absolute);
                absolute = self.mag.abs();
                sign = js_sign(self.mag);
            }
        }
        if self.layer == 0.0 {
            if self.mag < 0.0 {
                self.mag = -self.mag;
                self.sign = -self.sign;
            } else if self.mag == 0.0 {
                self.sign = 0.0;
            }
        }
        if self.is_nan() { Self::NAN } else { self }
    }

    pub fn parse(input: &str) -> Result<Self, String> {
        let value = input.trim().replace(',', "").to_ascii_lowercase();
        match value.as_str() {
            "nan" => return Ok(Self::NAN),
            "infinity" | "+infinity" => return Ok(Self::INFINITY),
            "-infinity" => return Ok(Self::INFINITY.neg()),
            "" => return Err("number is empty".into()),
            _ => {}
        }
        if value.contains("^^") || value.contains(';') || value.contains('p') || value.contains('f')
        {
            return Err("hyper-operator notation is not supported".into());
        }
        if let Some(rest) = value
            .strip_prefix("(e^")
            .or_else(|| value.strip_prefix("-(e^"))
            .or_else(|| value.strip_prefix("+(e^"))
        {
            let (layer, magnitude) = rest.split_once(')').ok_or("unclosed layer notation")?;
            let layer = finite(layer)?;
            if layer < 0.0 || layer.fract() != 0.0 {
                return Err("layer count must be a nonnegative finite integer".into());
            }
            return Ok(Self::from_components(
                if value.starts_with('-') { -1.0 } else { 1.0 },
                layer,
                finite(magnitude)?,
            ));
        }
        if let Some((base, exponent)) = value.split_once('^') {
            return Ok(Self::from_f64(finite(base)?).pow(Self::from_f64(finite(exponent)?)));
        }
        let parts: Vec<_> = value.split('e').collect();
        let count = parts.len() - 1;
        if count == 0 {
            return Ok(Self::from_f64(finite(&value)?));
        }
        if count == 1
            && let Some(number) = numeric_attempt(&value, &parts)
            && number.is_finite()
            && number.abs() > 1e-307
        {
            return Ok(Self::from_f64(number));
        }
        let exponent = finite(parts[count])?;
        let mut exponent = exponent;
        if count >= 2
            && !parts[count - 1].is_empty()
            && parts[count - 1] != "-"
            && parts[count - 1] != "+"
        {
            let middle = finite(parts[count - 1])?;
            exponent = exponent * js_sign(middle) + js_sign(middle) * js_log10(middle.abs());
        }
        // Inner repeated-e fields may be empty or a sign, but never junk.
        for part in parts.iter().skip(1).take(count.saturating_sub(2)) {
            if !part.is_empty() && *part != "-" && *part != "+" {
                finite(part)?;
            }
        }
        let mantissa = match parts[0] {
            "" | "+" => None,
            "-" => None,
            x => Some(finite(x)?),
        };
        match mantissa {
            None => Ok(Self::from_components(
                if parts[0] == "-" { -1.0 } else { 1.0 },
                count as f64,
                exponent,
            )),
            Some(0.0) => Ok(Self::ZERO),
            Some(m) if count == 1 => Ok(Self::from_components(
                js_sign(m),
                1.0,
                exponent + js_log10(m.abs()),
            )),
            Some(m) if count == 2 => {
                Ok(Self::from_components(1.0, 2.0, exponent).mul(Self::from_f64(m)))
            }
            Some(m) => Ok(Self::from_components(js_sign(m), count as f64, exponent)),
        }
    }

    pub fn to_f64(self) -> f64 {
        if self.mag == f64::INFINITY && self.layer == f64::INFINITY {
            return self.sign * f64::INFINITY;
        }
        if !self.layer.is_finite() {
            return f64::NAN;
        }
        if self.layer == 0.0 {
            self.sign * self.mag
        } else if self.layer == 1.0 {
            self.sign * pow10_f64(self.mag)
        } else if self.mag > 0.0 {
            self.sign * f64::INFINITY
        } else {
            0.0
        }
    }

    pub fn is_nan(self) -> bool {
        self.sign.is_nan() || self.layer.is_nan() || self.mag.is_nan()
    }
    pub fn is_finite(self) -> bool {
        self.sign.is_finite() && self.layer.is_finite() && self.mag.is_finite()
    }
    pub fn abs(self) -> Self {
        Self {
            sign: if self.sign == 0.0 { 0.0 } else { 1.0 },
            ..self
        }
    }
    #[allow(clippy::should_implement_trait)]
    pub fn neg(self) -> Self {
        Self {
            sign: -self.sign,
            ..self
        }
    }

    pub fn cmp_abs(self, other: Self) -> Option<Ordering> {
        if self.is_nan() || other.is_nan() {
            return None;
        }
        let a = if self.mag > 0.0 {
            self.layer
        } else {
            -self.layer
        };
        let b = if other.mag > 0.0 {
            other.layer
        } else {
            -other.layer
        };
        match a.partial_cmp(&b)? {
            Ordering::Equal => self.mag.partial_cmp(&other.mag),
            result => Some(result),
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn add(self, other: Self) -> Self {
        if self.layer.is_infinite() && other.layer.is_infinite() && self.sign == -other.sign {
            return Self::NAN;
        }
        if !self.layer.is_finite() {
            return self;
        }
        if !other.layer.is_finite() {
            return other;
        }
        if self.sign == 0.0 {
            return other;
        }
        if other.sign == 0.0 {
            return self;
        }
        if self.sign == -other.sign && self.layer == other.layer && self.mag == other.mag {
            return Self::ZERO;
        }
        let (a, b) = if self.cmp_abs(other) == Some(Ordering::Greater) {
            (self, other)
        } else {
            (other, self)
        };
        if self.layer >= 2.0 || other.layer >= 2.0 {
            return a;
        }
        if a.layer == 0.0 && b.layer == 0.0 {
            return Self::from_f64(a.sign * a.mag + b.sign * b.mag);
        }
        let la = a.layer * js_sign(a.mag);
        let lb = b.layer * js_sign(b.mag);
        if la - lb >= 2.0 {
            return a;
        }
        let (large, small) = if la == 0.0 && lb == -1.0 {
            (js_log10(a.mag), b.mag)
        } else if la == 1.0 && lb == 0.0 {
            (a.mag, js_log10(b.mag))
        } else {
            (a.mag, b.mag)
        };
        if (large - small).abs() > SIGNIFICANT_DIGITS {
            return a;
        }
        let mantissa = b.sign + a.sign * pow10_f64(large - small);
        Self::from_components(js_sign(mantissa), 1.0, small + js_log10(mantissa.abs()))
    }

    #[allow(clippy::should_implement_trait)]
    pub fn sub(self, other: Self) -> Self {
        self.add(other.neg())
    }

    #[allow(clippy::should_implement_trait)]
    pub fn mul(self, other: Self) -> Self {
        // Keep the upstream order of special cases, including nonfinite values.
        if self.layer.is_infinite() && other.layer.is_infinite() {
            return Self {
                sign: self.sign * other.sign,
                ..Self::INFINITY
            };
        }
        if self.mag == f64::INFINITY && other == Self::ZERO {
            return Self::NAN;
        }
        if !self.layer.is_finite() {
            return self;
        }
        if !other.layer.is_finite() {
            return other;
        }
        if self.sign == 0.0 || other.sign == 0.0 {
            return Self::ZERO;
        }
        if self.layer == other.layer && self.mag == -other.mag {
            return Self {
                sign: self.sign * other.sign,
                ..Self::ONE
            };
        }
        let (a, b) = if self.layer > other.layer
            || (self.layer == other.layer && self.mag.abs() > other.mag.abs())
        {
            (self, other)
        } else {
            (other, self)
        };
        let sign = a.sign * b.sign;
        if a.layer == 0.0 && b.layer == 0.0 {
            return Self::from_f64(sign * a.mag * b.mag);
        }
        if a.layer >= 3.0 || a.layer - b.layer >= 2.0 {
            return Self::from_components(sign, a.layer, a.mag);
        }
        if a.layer == 1.0 && b.layer == 0.0 {
            return Self::from_components(sign, 1.0, a.mag + js_log10(b.mag));
        }
        if a.layer == 1.0 && b.layer == 1.0 {
            return Self::from_components(sign, 1.0, a.mag + b.mag);
        }
        if a.layer == 2.0 && (b.layer == 1.0 || b.layer == 2.0) {
            let mag = Self::from_components(js_sign(a.mag), a.layer - 1.0, a.mag.abs()).add(
                Self::from_components(js_sign(b.mag), b.layer - 1.0, b.mag.abs()),
            );
            return Self::from_components(sign, mag.layer + 1.0, mag.sign * mag.mag);
        }
        Self::NAN
    }

    pub fn recip(self) -> Self {
        if self.mag == 0.0 {
            Self::NAN
        } else if self.mag == f64::INFINITY {
            Self::ZERO
        } else if self.layer == 0.0 {
            Self::from_components(self.sign, 0.0, 1.0 / self.mag)
        } else {
            Self::from_components(self.sign, self.layer, -self.mag)
        }
    }
    #[allow(clippy::should_implement_trait)]
    pub fn div(self, other: Self) -> Self {
        self.mul(other.recip())
    }

    pub fn log10(self) -> Self {
        if self.sign <= 0.0 {
            Self::NAN
        } else if self.layer > 0.0 {
            Self::from_components(js_sign(self.mag), self.layer - 1.0, self.mag.abs())
        } else {
            Self::from_components(self.sign, 0.0, js_log10(self.mag))
        }
    }
    pub fn pow(self, exponent: Self) -> Self {
        if self.sign == 0.0 {
            return if exponent == Self::ZERO {
                Self::ONE
            } else {
                self
            };
        }
        if self == Self::ONE {
            return self;
        }
        if exponent.sign == 0.0 {
            return Self::ONE;
        }
        if exponent == Self::ONE {
            return self;
        }
        let result = self.abs().log10().mul(exponent).pow10();
        if self.sign == -1.0 {
            match (exponent.to_f64() % 2.0).abs() {
                1.0 => result.neg(),
                0.0 => result,
                _ => Self::NAN,
            }
        } else {
            result
        }
    }
    pub fn pow10(mut self) -> Self {
        if self == Self::INFINITY {
            return self;
        }
        if self == Self::INFINITY.neg() {
            return Self::ZERO;
        }
        if !self.layer.is_finite() || !self.mag.is_finite() {
            return Self::NAN;
        }
        if self.layer == 0.0 {
            let mag = pow10_f64(self.sign * self.mag);
            if mag.is_finite() && mag.abs() >= 0.1 {
                return Self::from_components(1.0, 0.0, mag);
            }
            if self.sign == 0.0 {
                return Self::ONE;
            }
            self.layer += 1.0;
            self.mag = js_log10(self.mag);
        }
        if self.sign > 0.0 && self.mag >= 0.0 {
            Self::from_components(self.sign, self.layer + 1.0, self.mag)
        } else if self.sign < 0.0 && self.mag >= 0.0 {
            Self::from_components(-self.sign, self.layer + 1.0, -self.mag)
        } else {
            Self::ONE
        }
    }
    pub fn sqrt(self) -> Self {
        if self.layer == 0.0 {
            Self::from_f64((self.sign * self.mag).sqrt())
        } else if self.layer == 1.0 {
            Self::from_components(1.0, 2.0, js_log10(self.mag) - std::f64::consts::LOG10_2)
        } else {
            let reduced = Self {
                layer: self.layer - 1.0,
                ..self
            }
            .div(Self::from_f64(2.0));
            Self {
                layer: reduced.layer + 1.0,
                ..reduced
            }
            .normalize()
        }
    }
    pub fn floor(self) -> Self {
        if self.mag < 0.0 {
            return if self.sign == -1.0 {
                Self::ONE.neg()
            } else {
                Self::ZERO
            };
        }
        if self.sign == -1.0 {
            return self.neg().ceil().neg();
        }
        if self.layer == 0.0 {
            Self::from_components(self.sign, 0.0, self.mag.floor())
        } else {
            self
        }
    }
    pub fn ceil(self) -> Self {
        if self.mag < 0.0 {
            return if self.sign == 1.0 {
                Self::ONE
            } else {
                Self::ZERO
            };
        }
        if self.sign == -1.0 {
            return self.neg().floor().neg();
        }
        if self.layer == 0.0 {
            Self::from_components(self.sign, 0.0, self.mag.ceil())
        } else {
            self
        }
    }
}

fn js_sign(value: f64) -> f64 {
    if value == 0.0 { value } else { value.signum() }
}

// Deterministic fdlibm log/log10 operations used by V8 13.6. Platform CRT
// logarithms differ by an ulp, which can change exact bulk-purchase boundaries.
// Reference: https://github.com/v8/v8/blob/13.6.233/src/base/ieee754.cc
// Copyright (C) 1993 Sun Microsystems, Inc. All rights reserved.
// Developed at SunSoft, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this software is freely
// granted, provided that this notice is preserved.
// V8 modifications: Copyright 2016 the V8 project authors. All rights reserved.
fn js_log10(mut x: f64) -> f64 {
    if x == 0.0 {
        return f64::NEG_INFINITY;
    }
    if x < 0.0 {
        return f64::NAN;
    }
    if !x.is_finite() {
        return x;
    }
    if x == 1.0 {
        return 0.0;
    }
    let mut k = 0;
    if x < f64::MIN_POSITIVE {
        x *= 18014398509481984.0;
        k -= 54;
    }
    let bits = x.to_bits();
    k += ((bits >> 52) as i32) - 1023;
    let i = if k < 0 { 1 } else { 0 };
    x = f64::from_bits((bits & ((1_u64 << 52) - 1)) | (((1023 - i) as u64) << 52));
    let y = (k + i) as f64;
    let z = y * f64::from_bits(0x3d59fef311f12b36) + f64::from_bits(0x3fdbcb7b1526e50e) * js_ln(x);
    z + y * f64::from_bits(0x3fd34413509f6000)
}

pub(crate) fn js_ln(mut x: f64) -> f64 {
    if x == 0.0 {
        return f64::NEG_INFINITY;
    }
    if x < 0.0 {
        return f64::NAN;
    }
    if !x.is_finite() {
        return x;
    }
    let ln2_hi = f64::from_bits(0x3fe62e42fee00000);
    let ln2_lo = f64::from_bits(0x3dea39ef35793c76);
    let mut k = 0;
    if x < f64::MIN_POSITIVE {
        x *= 18014398509481984.0;
        k -= 54;
    }
    let bits = x.to_bits();
    let mut hx = (bits >> 32) as i32;
    k += (hx >> 20) - 1023;
    hx &= 0x000fffff;
    let i = (hx + 0x95f64) & 0x100000;
    x = f64::from_bits((bits & 0xffffffff) | (((hx | (i ^ 0x3ff00000)) as u64) << 32));
    k += i >> 20;
    let f = x - 1.0;
    let dk = k as f64;
    if (0x000fffff & (2 + hx)) < 3 {
        if f == 0.0 {
            return if k == 0 {
                0.0
            } else {
                dk * ln2_hi + dk * ln2_lo
            };
        }
        let r = f * f * (0.5 - f64::from_bits(0x3fd5555555555555) * f);
        return if k == 0 {
            f - r
        } else {
            dk * ln2_hi - ((r - dk * ln2_lo) - f)
        };
    }
    let s = f / (2.0 + f);
    let z = s * s;
    let w = z * z;
    let lg1 = f64::from_bits(0x3fe5555555555593);
    let lg2 = f64::from_bits(0x3fd999999997fa04);
    let lg3 = f64::from_bits(0x3fd2492494229359);
    let lg4 = f64::from_bits(0x3fcc71c51d8e78af);
    let lg5 = f64::from_bits(0x3fc7466496cb03de);
    let lg6 = f64::from_bits(0x3fc39a09d078c69f);
    let lg7 = f64::from_bits(0x3fc2f112df3e5244);
    let t1 = w * (lg2 + w * (lg4 + w * lg6));
    let t2 = z * (lg1 + w * (lg3 + w * (lg5 + w * lg7)));
    let r = t2 + t1;
    if ((hx - 0x6147a) | (0x6b851 - hx)) > 0 {
        let hfsq = 0.5 * f * f;
        if k == 0 {
            f - (hfsq - s * (hfsq + r))
        } else {
            dk * ln2_hi - ((hfsq - (s * (hfsq + r) + dk * ln2_lo)) - f)
        }
    } else if k == 0 {
        f - s * (f - r)
    } else {
        dk * ln2_hi - ((s * (f - r) - dk * ln2_lo) - f)
    }
}

// The verified Windows Node/V8 baseline enables use-std-math-pow.
// Match its platform power operation while retaining deterministic V8 logs.
fn pow10_f64(y: f64) -> f64 {
    10.0_f64.powf(y)
}
fn finite(value: &str) -> Result<f64, String> {
    let number = value
        .parse::<f64>()
        .map_err(|_| format!("invalid number: {value}"))?;
    if number.is_finite() {
        Ok(number)
    } else {
        Err(format!("expected finite component: {value}"))
    }
}

// V8 parseFloat consumes a whole ordinary exponent, then stops before a decimal
// point in that exponent. Upstream uses this shortcut only for a finite value
// >1e-307. Complete validation still rejects malformed trailing native input.
fn numeric_attempt(value: &str, parts: &[&str]) -> Option<f64> {
    if let Ok(number) = value.parse::<f64>() {
        return Some(number);
    }
    let mantissa = finite(parts[0]).ok()?;
    finite(parts[1]).ok()?;
    let exponent_prefix = parts[1].split('.').next()?;
    if exponent_prefix.is_empty() || exponent_prefix == "+" || exponent_prefix == "-" {
        Some(mantissa)
    } else {
        format!("{}e{exponent_prefix}", parts[0])
            .parse::<f64>()
            .ok()
    }
}
impl From<f64> for LayeredNumber {
    fn from(value: f64) -> Self {
        Self::from_f64(value)
    }
}
impl FromStr for LayeredNumber {
    type Err = String;
    fn from_str(value: &str) -> Result<Self, Self::Err> {
        Self::parse(value)
    }
}
impl PartialOrd for LayeredNumber {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        if self.is_nan() || other.is_nan() {
            return None;
        }
        match self.sign.partial_cmp(&other.sign)? {
            Ordering::Equal if self.sign == 0.0 => Some(Ordering::Equal),
            Ordering::Equal => self.cmp_abs(*other).map(|order| {
                if self.sign < 0.0 {
                    order.reverse()
                } else {
                    order
                }
            }),
            result => Some(result),
        }
    }
}
impl fmt::Display for LayeredNumber {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if self.is_nan() {
            return f.write_str("NaN");
        }
        if self.mag.is_infinite() || self.layer.is_infinite() {
            return f.write_str(if self.sign > 0.0 {
                "Infinity"
            } else {
                "-Infinity"
            });
        }
        if self.layer == 0.0 {
            if self.mag > 1e-7 || self.mag == 0.0 {
                return write!(f, "{}", self.sign * self.mag);
            }
            let exponent = js_log10(self.mag).floor();
            return write!(
                f,
                "{}e{}",
                self.sign * self.mag / pow10_f64(exponent),
                exponent
            );
        }
        if self.layer == 1.0 {
            let exponent = self.mag.floor();
            return write!(
                f,
                "{}e{}",
                self.sign * pow10_f64(self.mag - exponent),
                exponent
            );
        }
        let sign = if self.sign < 0.0 { "-" } else { "" };
        if self.layer <= 5.0 {
            write!(f, "{sign}{}{}", "e".repeat(self.layer as usize), self.mag)
        } else {
            write!(f, "{sign}(e^{}){}", self.layer, self.mag)
        }
    }
}
impl Serialize for LayeredNumber {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}
impl<'de> Deserialize<'de> for LayeredNumber {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Input {
            Text(String),
            Number(f64),
            Components { sign: f64, layer: f64, mag: f64 },
        }
        match Input::deserialize(deserializer)? {
            Input::Text(text) => Self::parse(&text).map_err(de::Error::custom),
            Input::Number(value) => Ok(Self::from_f64(value)),
            Input::Components { sign, layer, mag } => {
                if ![-1.0, 0.0, 1.0].contains(&sign)
                    || !layer.is_finite()
                    || layer < 0.0
                    || layer.fract() != 0.0
                    || !mag.is_finite()
                {
                    return Err(de::Error::custom("invalid layered number components"));
                }
                Ok(Self::from_components(sign, layer, mag))
            }
        }
    }
}
