//! A source-verified M1 production route in a fixed fresh environment.
//!
//! Sources: rules/cores.ts core.tri, rules/structure.ts st.circum,
//! rules/global.ts gl.rotation + gl.mirror, economy/resources.ts base stats,
//! economy/nodes.ts generatorRates + condenser, Game.settleAtCurrentRates.
//! This API deliberately carries no campaign state or automatic actions.
use crate::{document::SigilDoc, geometry::shape_geometry, number::LayeredNumber};
use serde::Serialize;
use std::f64::consts::TAU;
use thiserror::Error;

#[derive(Debug, Clone, PartialEq, Error)]
pub enum FreshChainError {
    #[error("fresh-chain input: {0}")]
    Invalid(String),
    #[error("fresh-chain scope requires {0}")]
    Unsupported(String),
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FreshChainResult {
    pub scope: &'static str,
    pub active: bool,
    pub geometric_fire: f64,
    pub geometric_total: f64,
    pub global_multiplier: f64,
    pub circumcircle_multiplier: f64,
    pub fire_per_second: LayeredNumber,
    pub mana_per_second: LayeredNumber,
    pub mana_gain: LayeredNumber,
    pub seconds: f64,
    pub eta: f64,
    pub capacity: f64,
    pub precision: f64,
}

/// Evaluate one centered regular triangle connected directly to a condenser.
/// Rates use the fresh save's mastered start rules and base stats. `seconds`
/// integrates those fixed rates just like Game.settleAtCurrentRates, so this
/// result is suitable for the native vertical slice and differential tests.
///
/// Accepted geometry: one triangle, origin center, positive R<=1, |rot|<=2π,
/// optional name/guide. The tiny circumcircle tolerance transition remains
/// explicitly outside this kernel until exact predicate parity is available.
pub fn fresh_triangle_chain(
    doc: &SigilDoc,
    seconds: f64,
) -> Result<FreshChainResult, FreshChainError> {
    if !seconds.is_finite() || seconds < 0.0 {
        return Err(FreshChainError::Invalid(
            "finite, nonnegative seconds".into(),
        ));
    }
    doc.validate().map_err(FreshChainError::Invalid)?;
    if !doc.extra.is_empty() || doc.shapes.len() != 1 {
        return Err(FreshChainError::Unsupported(
            "one unadorned triangle document".into(),
        ));
    }
    let shape = &doc.shapes[0];
    if shape.prim != "tri"
        || shape.bind.is_some()
        || !shape.extra.is_empty()
        || shape.p.len() != 4
        || !["cx", "cy", "R", "rot"]
            .iter()
            .all(|k| shape.p.contains_key(*k))
    {
        return Err(FreshChainError::Unsupported(
            "one unbound regular triangle with cx/cy/R/rot".into(),
        ));
    }
    let p = &shape.p;
    let radius = p["R"];
    if p["cx"] != 0.0 || p["cy"] != 0.0 || radius <= 0.0 || radius > 1.0 || p["rot"].abs() > TAU {
        return Err(FreshChainError::Unsupported(
            "center (0,0), R in (0,1], rotation in [-2π,2π]".into(),
        ));
    }
    let g = shape_geometry(shape).map_err(FreshChainError::Invalid)?;
    let precision = 0.12;
    let active = !shape.guide && g.size >= precision - 1e-9;
    // st.circum compares each actual vertex against the ward's r=1 with EPS.
    // Near the comparison boundary, libm/JS hypot can differ by an ULP. Return
    // an explicit capability boundary instead of changing a production branch.
    if active && (radius - 0.999).abs() < 1e-9 {
        return Err(FreshChainError::Unsupported(
            "radius separated from the .999 circumcircle transition".into(),
        ));
    }
    let global_multiplier = if active {
        (1.0 + 0.2 * (3.0 - 1.0)) * 1.2
    } else {
        1.0
    };
    let circumcircle_multiplier = if active
        && g.vertices
            .iter()
            .all(|v| (v.x.hypot(v.y) - 1.0).abs() <= 1e-3)
    {
        5.0
    } else {
        1.0
    };
    // A single triangle plus all its ward contacts stays below fresh capacity 8.
    // Fresh k=1, element/output/condense multipliers=1, fire condense coefficient=1.
    let geometric_fire = if active {
        (0.1 * circumcircle_multiplier) * global_multiplier
    } else {
        0.0
    };
    let rate = LayeredNumber::from_f64(geometric_fire);
    Ok(FreshChainResult {
        scope: "fresh_triangle_condenser_fixed_rates_v1",
        active,
        geometric_fire,
        geometric_total: geometric_fire,
        global_multiplier,
        circumcircle_multiplier,
        fire_per_second: rate,
        mana_per_second: rate,
        mana_gain: rate.mul(LayeredNumber::from_f64(seconds)),
        seconds,
        eta: 1.0,
        capacity: 8.0,
        precision,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::document::ShapeDef;
    use std::collections::BTreeMap;

    fn triangle() -> SigilDoc {
        SigilDoc {
            shapes: vec![ShapeDef::new(
                1,
                "tri",
                BTreeMap::from([
                    ("cx".into(), 0.0),
                    ("cy".into(), 0.0),
                    ("R".into(), 0.5),
                    ("rot".into(), 0.0),
                ]),
            )],
            next_seq: 2,
            ..Default::default()
        }
    }
    #[test]
    fn rejects_campaign_extensions_instead_of_inventing_rates() {
        let mut doc = triangle();
        assert!(fresh_triangle_chain(&doc, -1.0).is_err());
        doc.shapes[0].p.insert("cx".into(), 0.2);
        assert!(matches!(
            fresh_triangle_chain(&doc, 1.0),
            Err(FreshChainError::Unsupported(_))
        ));
        doc.shapes[0].p.insert("cx".into(), 0.0);
        doc.extra
            .insert("ins".into(), serde_json::json!({"text":"火"}));
        assert!(matches!(
            fresh_triangle_chain(&doc, 1.0),
            Err(FreshChainError::Unsupported(_))
        ));
    }
    #[test]
    fn fixed_rates_compose_and_use_the_layered_numeric_kernel() {
        let doc = triangle();
        let first = fresh_triangle_chain(&doc, 60.0).unwrap();
        let second = fresh_triangle_chain(&doc, 40.0).unwrap();
        let combined = fresh_triangle_chain(&doc, 100.0).unwrap();
        assert!(
            (first.mana_gain.add(second.mana_gain).to_f64() - combined.mana_gain.to_f64()).abs()
                < 1e-12
        );
        assert!((combined.mana_per_second.to_f64() - 0.168).abs() < 1e-15);
    }
}
