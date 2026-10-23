//! V8 13.6 scalar exp/log1p evaluation for reproducible economic formulae.
//! Fixed source: Node v24.15.0 deps/v8/src/base/ieee754.cc.
//!
//! Adapted from fdlibm (http://www.netlib.org/fdlibm).
//! Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//! Developed at SunSoft, a Sun Microsystems, Inc. business.
//! Permission to use, copy, modify, and distribute this software is freely
//! granted, provided that this notice is preserved.
//! The original source has been modified significantly by Google Inc.
//! Copyright 2016 the V8 project authors. All rights reserved.
//! The full V8 redistribution terms are in THIRD_PARTY_NUMBERS.md.
#![allow(clippy::excessive_precision, clippy::approx_constant)]

fn high(x: f64) -> u32 {
    (x.to_bits() >> 32) as u32
}
fn with_high(x: f64, hi: u32) -> f64 {
    f64::from_bits(((hi as u64) << 32) | (x.to_bits() & 0xffffffff))
}

pub fn exp(mut x: f64) -> f64 {
    const OVERFLOW: f64 = 7.09782712893383973096e+02;
    const UNDERFLOW: f64 = -7.45133219101941108420e+02;
    const LN2_HI: [f64; 2] = [6.93147180369123816490e-01, -6.93147180369123816490e-01];
    const LN2_LO: [f64; 2] = [1.90821492927058770002e-10, -1.90821492927058770002e-10];
    const INVLN2: f64 = 1.44269504088896338700e+00;
    const P1: f64 = 1.66666666666666019037e-01;
    const P2: f64 = -2.77777777770155933842e-03;
    const P3: f64 = 6.61375632143793436117e-05;
    const P4: f64 = -1.65339022054652515390e-06;
    const P5: f64 = 4.13813679705723846039e-08;
    const TWOM1000: f64 = 9.33263618503218878990e-302;
    const TWO1023: f64 = 8.988465674311579539e307;
    let hx = high(x);
    let sign = (hx >> 31) as usize;
    let hx = hx & 0x7fffffff;
    if hx >= 0x40862e42 {
        if hx >= 0x7ff00000 {
            return if x.is_nan() {
                x + x
            } else if sign == 0 {
                x
            } else {
                0.0
            };
        }
        if x > OVERFLOW {
            return f64::INFINITY;
        }
        if x < UNDERFLOW {
            return 0.0;
        }
    }
    let (mut hi, mut lo) = (0.0, 0.0);
    let mut k = 0_i32;
    if hx > 0x3fd62e42 {
        if hx < 0x3ff0a2b2 {
            // V8 deliberately corrects the old fdlibm polynomial at exp(1).
            if x == 1.0 {
                return 2.718281828459045;
            }
            hi = x - LN2_HI[sign];
            lo = LN2_LO[sign];
            k = 1 - sign as i32 - sign as i32;
        } else {
            k = (INVLN2 * x + [0.5, -0.5][sign]) as i32;
            let t = k as f64;
            hi = x - t * LN2_HI[0];
            lo = t * LN2_LO[0];
        }
        x = hi - lo;
    } else if hx < 0x3e300000 {
        return 1.0 + x;
    }
    let t = x * x;
    let exponent = if k >= -1021 { k } else { k + 1000 };
    let twopk = with_high(0.0, 0x3ff00000_u32.wrapping_add((exponent as u32) << 20));
    let c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
    if k == 0 {
        return 1.0 - ((x * c) / (c - 2.0) - x);
    }
    let y = 1.0 - ((lo - (x * c) / (2.0 - c)) - hi);
    if k >= -1021 {
        if k == 1024 {
            y * 2.0 * TWO1023
        } else {
            y * twopk
        }
    } else {
        y * twopk * TWOM1000
    }
}

pub fn log1p(x: f64) -> f64 {
    const LN2_HI: f64 = 6.93147180369123816490e-01;
    const LN2_LO: f64 = 1.90821492927058770002e-10;
    const LP1: f64 = 6.666666666666735130e-01;
    const LP2: f64 = 3.999999999940941908e-01;
    const LP3: f64 = 2.857142874366239149e-01;
    const LP4: f64 = 2.222219843214978396e-01;
    const LP5: f64 = 1.818357216161805012e-01;
    const LP6: f64 = 1.531383769920937332e-01;
    const LP7: f64 = 1.479819860511658591e-01;
    let hx = high(x) as i32;
    let ax = hx & 0x7fffffff;
    let mut k = 1_i32;
    let (mut f, mut c, mut hu) = (0.0, 0.0, 0_u32);
    if hx < 0x3fda827a {
        if ax >= 0x3ff00000 {
            return if x == -1.0 {
                f64::NEG_INFINITY
            } else {
                f64::NAN
            };
        }
        if ax < 0x3e200000 {
            return if ax < 0x3c900000 { x } else { x - x * x * 0.5 };
        }
        if hx > 0 || hx <= 0xbfd2bec4_u32 as i32 {
            k = 0;
            f = x;
            hu = 1;
        }
    }
    if hx >= 0x7ff00000 {
        return x + x;
    }
    if k != 0 {
        let mut u;
        if hx < 0x43400000 {
            u = 1.0 + x;
            hu = high(u);
            k = (hu >> 20) as i32 - 1023;
            c = if k > 0 { 1.0 - (u - x) } else { x - (u - 1.0) };
            c /= u;
        } else {
            u = x;
            hu = high(u);
            k = (hu >> 20) as i32 - 1023;
            c = 0.0;
        }
        hu &= 0x000fffff;
        if hu < 0x6a09e {
            u = with_high(u, hu | 0x3ff00000);
        } else {
            k += 1;
            u = with_high(u, hu | 0x3fe00000);
            hu = (0x00100000 - hu) >> 2;
        }
        f = u - 1.0;
    }
    let hfsq = 0.5 * f * f;
    if hu == 0 {
        if f == 0.0 {
            if k == 0 {
                return 0.0;
            }
            c += k as f64 * LN2_LO;
            return k as f64 * LN2_HI + c;
        }
        let r = hfsq * (1.0 - 0.66666666666666666 * f);
        return if k == 0 {
            f - r
        } else {
            k as f64 * LN2_HI - ((r - (k as f64 * LN2_LO + c)) - f)
        };
    }
    let s = f / (2.0 + f);
    let z = s * s;
    let r = z * (LP1 + z * (LP2 + z * (LP3 + z * (LP4 + z * (LP5 + z * (LP6 + z * LP7))))));
    if k == 0 {
        f - (hfsq - s * (hfsq + r))
    } else {
        k as f64 * LN2_HI - ((hfsq - (s * (hfsq + r) + (k as f64 * LN2_LO + c))) - f)
    }
}
