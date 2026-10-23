//! Continuous logarithmic pricing and whole-bill purchasing from economy/cost.ts.
//! Quote caches live for one affordability request and preserve ascending prefix
//! versus reverse-tail summation order at the browser's 2,048-item boundary.
use crate::number::LayeredNumber as Number;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CostCurve {
    pub base: Number,
    pub linear: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quadratic: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub slopes: Vec<CostKnot>,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct CostKnot {
    pub level: f64,
    pub add: f64,
}

#[derive(Clone, Debug, PartialEq, Eq, thiserror::Error)]
pub enum CostError {
    #[error("Invalid economic price")]
    InvalidPrice,
    #[error("Economic price overflow")]
    Overflow,
    #[error("Invalid purchase count")]
    InvalidCount,
    #[error("Purchase levels exceed the JavaScript safe integer range")]
    InvalidRange,
}

pub fn curve_cost(curve: &CostCurve, level: u64) -> Result<Number, CostError> {
    if !curve.base.is_finite() || curve.base < Number::ZERO || level > MAX_SAFE_INTEGER {
        return Err(CostError::InvalidPrice);
    }
    if curve.base == Number::ZERO {
        return Ok(curve.base);
    }
    let l = Number::from_f64(level as f64);
    let mut log = l.mul(Number::from_f64(curve.linear)).add(
        l.mul(l.sub(Number::ONE))
            .mul(Number::from_f64(curve.quadratic.unwrap_or(0.0) / 2.0)),
    );
    for knot in &curve.slopes {
        let delta = l.sub(Number::from_f64(knot.level));
        let delta = if delta < Number::ZERO {
            Number::ZERO
        } else {
            delta
        };
        log = log.add(delta.mul(Number::from_f64(knot.add)));
    }
    let cost = curve.base.mul(log.pow10()).floor();
    if !cost.is_finite() || cost < Number::ZERO {
        Err(CostError::Overflow)
    } else {
        Ok(cost)
    }
}

/// The large-bill precision bound assumes monotonically nondecreasing prices,
/// matching the browser contract. A constant-price bill uses just two quotes.
pub fn sum_costs<F>(price: &mut F, start: u64, count: u64) -> Result<Number, CostError>
where
    F: FnMut(u64) -> Result<Number, CostError>,
{
    check_range(start, count)?;
    if count <= 2048 {
        let mut sum = Number::ZERO;
        for i in 0..count {
            sum = sum.add(price(start + i)?);
        }
        return Ok(sum);
    }
    let first = price(start)?;
    let last = price(start + count - 1)?;
    if first == last {
        return Ok(first.mul(Number::from_f64(count as f64)));
    }
    let mut sum = Number::ZERO;
    let epsilon = Number::parse("1e-18").expect("constant is valid");
    for i in (0..count).rev() {
        let cost = price(start + i)?;
        sum = sum.add(cost);
        if sum > Number::ZERO && cost.mul(Number::from_f64(i as f64)) < sum.mul(epsilon) {
            break;
        }
    }
    Ok(sum)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PurchaseQuote {
    pub k: u64,
    pub cost: Number,
}

/// A bounded maximum uses exponential bracketing followed by binary search.
/// A caller may provide the available capacity as room; None uses web-safe range.
pub fn affordable_count<F>(
    price: &mut F,
    start: u64,
    have: Number,
    room: Option<u64>,
) -> Result<PurchaseQuote, CostError>
where
    F: FnMut(u64) -> Result<Number, CostError>,
{
    if start > MAX_SAFE_INTEGER {
        return Err(CostError::InvalidRange);
    }
    let room = room.unwrap_or(MAX_SAFE_INTEGER - start);
    check_range(start, room)?;
    if room == 0 {
        return Ok(PurchaseQuote {
            k: 0,
            cost: Number::ZERO,
        });
    }
    let mut quote = Quote {
        price,
        start,
        prices: BTreeMap::new(),
        bills: BTreeMap::new(),
        prefix: vec![Number::ZERO],
    };
    if quote.price(start)? > have {
        return Ok(PurchaseQuote {
            k: 0,
            cost: Number::ZERO,
        });
    }
    let mut lo = 0;
    let mut hi = 1.min(room);
    while hi < room && quote.bill(hi)? <= have {
        lo = hi;
        hi = room.min(hi * 2);
    }
    if quote.bill(hi)? <= have {
        lo = hi;
    }
    while lo < hi {
        let mid = lo + (hi - lo).div_ceil(2);
        if quote.bill(mid)? <= have {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    Ok(PurchaseQuote {
        k: lo,
        cost: quote.bill(lo)?,
    })
}

fn check_range(start: u64, count: u64) -> Result<(), CostError> {
    if count > MAX_SAFE_INTEGER {
        return Err(CostError::InvalidCount);
    }
    if start > MAX_SAFE_INTEGER || count.saturating_sub(1) > MAX_SAFE_INTEGER - start {
        return Err(CostError::InvalidRange);
    }
    Ok(())
}
struct Quote<'a, F> {
    price: &'a mut F,
    start: u64,
    prices: BTreeMap<u64, Number>,
    bills: BTreeMap<u64, Number>,
    prefix: Vec<Number>,
}
impl<F: FnMut(u64) -> Result<Number, CostError>> Quote<'_, F> {
    fn price(&mut self, level: u64) -> Result<Number, CostError> {
        if let Some(&value) = self.prices.get(&level) {
            return Ok(value);
        }
        let value = (self.price)(level)?;
        if self.prices.len() < 4096 {
            self.prices.insert(level, value);
        }
        Ok(value)
    }
    fn bill(&mut self, count: u64) -> Result<Number, CostError> {
        if let Some(&value) = self.bills.get(&count) {
            return Ok(value);
        }
        let value = if count <= 2048 {
            while self.prefix.len() <= count as usize {
                let price = self.price(self.start + self.prefix.len() as u64 - 1)?;
                self.prefix
                    .push(self.prefix.last().copied().unwrap().add(price));
            }
            self.prefix[count as usize]
        } else {
            let start = self.start;
            sum_costs(&mut |level| self.price(level), start, count)?
        };
        self.bills.insert(count, value);
        Ok(value)
    }
}
