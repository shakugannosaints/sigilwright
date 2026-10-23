//! Chapter V ley geometry, complete incidence witnesses and shared settlement.
//! Source: src/core/ley/* and src/content/{ley/index,named/curios}.ts, d1667bb6.
pub mod geometry;
pub mod incidence;
mod rules;
pub mod spellcraft;
pub mod support;

use crate::geometry::Point;
use serde::{Deserialize, Serialize};
pub use spellcraft::{SpellcraftAnalysis, SpellcraftContext};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::atomic::{AtomicBool, Ordering},
};
pub use support::{LeyEvidence, LeyGeometry, LeySettlement};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LeyPoint {
    pub id: String,
    pub x: f64,
    pub y: f64,
    #[serde(rename = "gen")]
    pub generator: bool,
}
impl LeyPoint {
    pub fn position(&self) -> Point {
        Point::new(self.x, self.y)
    }
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StrokeKind {
    Segment,
    Arc,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LeyLine {
    pub id: String,
    pub a: Point,
    pub b: Point,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<StrokeKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bulge: Option<f64>,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct LeyState {
    #[serde(default)]
    pub pos: BTreeMap<String, Point>,
    pub lines: Vec<LeyLine>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeyContext {
    pub tol: f64,
    pub max_lines: usize,
    #[serde(default)]
    pub tunes: BTreeMap<String, f64>,
    /// None means all named rewards are active. Some contains the collected ids.
    #[serde(default)]
    pub named_active: Option<BTreeSet<String>>,
    #[serde(default)]
    pub spellcraft: Option<SpellcraftContext>,
}
impl Default for LeyContext {
    fn default() -> Self {
        Self {
            tol: 0.003,
            max_lines: 4,
            tunes: BTreeMap::new(),
            named_active: None,
            spellcraft: None,
        }
    }
}
impl LeyContext {
    pub fn tune(&self, key: &str, fallback: f64) -> f64 {
        self.tunes.get(key).copied().unwrap_or(fallback)
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LeyLineInfo {
    pub id: String,
    pub members: Vec<String>,
    pub t: Vec<f64>,
    pub active: bool,
    pub dormant: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeyModel {
    pub aliases: BTreeMap<String, String>,
    pub points: Vec<LeyPoint>,
    pub by_id: BTreeMap<String, LeyPoint>,
    pub lines: Vec<LeyLineInfo>,
    pub active: Vec<LeyLineInfo>,
    pub degree: BTreeMap<String, usize>,
    pub geometry: LeyGeometry,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LeyHit {
    pub rule: String,
    pub mean: f64,
    pub points: usize,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeyAnalysis {
    pub model: LeyModel,
    pub mul: BTreeMap<String, f64>,
    pub by_family: BTreeMap<String, BTreeMap<String, f64>>,
    pub supporting_lines: Vec<String>,
    pub hits: Vec<LeyHit>,
    pub named: Vec<String>,
    pub named_members: BTreeMap<String, Vec<String>>,
    pub scores: BTreeMap<String, f64>,
    pub freedom: BTreeMap<String, f64>,
    pub mean: f64,
    pub spellcraft: SpellcraftAnalysis,
}
pub(crate) fn check(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("地脉计算已取消".into())
    } else {
        Ok(())
    }
}
pub(crate) fn distinct<T: PartialEq + Clone>(items: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut out = Vec::new();
    for item in items {
        if !out.contains(&item) {
            out.push(item);
        }
    }
    out
}

pub fn build_ley_model(
    points: &[LeyPoint],
    lines: &[LeyLine],
    ctx: &LeyContext,
    cancel: &AtomicBool,
) -> Result<LeyModel, String> {
    let by_id = points.iter().map(|p| (p.id.clone(), p.clone())).collect();
    let mut aliases = BTreeMap::new();
    let mut unique: Vec<LeyPoint> = Vec::new();
    let mut buckets: BTreeMap<(i64, i64), Vec<usize>> = BTreeMap::new();
    let eps = 1e-6;
    for p in points {
        check(cancel)?;
        if !p.x.is_finite() || !p.y.is_finite() {
            return Err("阵位坐标必须为有限数值".into());
        }
        let x = (p.x / eps).floor() as i64;
        let y = (p.y / eps).floor() as i64;
        let mut first = usize::MAX;
        for dx in -1..=1 {
            for dy in -1..=1 {
                if let Some(indices) = buckets.get(&(x.saturating_add(dx), y.saturating_add(dy))) {
                    for &i in indices {
                        if i < first
                            && geometry::distance(unique[i].position(), p.position()) <= eps
                        {
                            first = i;
                        }
                    }
                }
            }
        }
        if first == usize::MAX {
            first = unique.len();
            unique.push(p.clone());
            buckets.entry((x, y)).or_default().push(first);
        }
        aliases.insert(p.id.clone(), unique[first].id.clone());
    }
    let geometry = support::ley_geometry(
        unique.clone(),
        &lines[..ctx.max_lines.min(lines.len())],
        cancel,
    )?;
    let mut seen = BTreeSet::new();
    let mut infos = Vec::new();
    for (i, line) in lines.iter().enumerate() {
        let dormant = i >= ctx.max_lines;
        let index = if dormant {
            None
        } else {
            geometry
                .tracks
                .iter()
                .position(|t| t.kind == StrokeKind::Segment && t.ids.contains(&line.id))
        };
        let mut on = if let Some(t) = index {
            geometry.members[t]
                .iter()
                .map(|&j| {
                    (
                        unique[j].id.clone(),
                        unique[j].x * geometry.tracks[t].direction.x
                            + unique[j].y * geometry.tracks[t].direction.y,
                    )
                })
                .collect::<Vec<_>>()
        } else {
            Vec::new()
        };
        on.sort_by(|a, b| a.1.total_cmp(&b.1));
        let active = on.len() >= 3 && index.is_some_and(|t| !seen.contains(&t));
        if active {
            seen.insert(index.unwrap());
        }
        infos.push(LeyLineInfo {
            id: line.id.clone(),
            members: on.iter().map(|p| p.0.clone()).collect(),
            t: on.iter().map(|p| p.1).collect(),
            active,
            dormant,
        });
    }
    let active: Vec<_> = infos.iter().filter(|l| l.active).cloned().collect();
    let mut degree = BTreeMap::new();
    for line in &active {
        for id in &line.members {
            *degree.entry(id.clone()).or_default() += 1;
        }
    }
    Ok(LeyModel {
        aliases,
        points: unique,
        by_id,
        lines: infos,
        active,
        degree,
        geometry,
    })
}

/// Points already carry resolved positions (as browser Game.leyPoints does).
/// State.pos remains saved authoring data and never overrides those inputs here.
pub fn analyze_ley(
    state: &LeyState,
    points: &[LeyPoint],
    ctx: &LeyContext,
    cancel: &AtomicBool,
) -> Result<LeyAnalysis, String> {
    let model = build_ley_model(points, &state.lines, ctx, cancel)?;
    let g = &model.geometry;
    let mut evidence = rules::local_evidence(g, ctx, cancel)?;
    evidence.extend(spellcraft::spellcraft_evidence(
        g,
        ctx.spellcraft.as_ref(),
        cancel,
    )?);
    let expand = |ids: &[String]| -> Vec<String> {
        points
            .iter()
            .filter(|p| model.aliases.get(&p.id).is_some_and(|id| ids.contains(id)))
            .map(|p| p.id.clone())
            .collect()
    };
    let mut found = Vec::new();
    let mut named_members = BTreeMap::new();
    let indices: Vec<_> = g
        .tracks
        .iter()
        .enumerate()
        .filter(|(i, t)| t.kind == StrokeKind::Segment && g.members[*i].len() >= 3)
        .map(|(i, _)| i)
        .collect();
    let memberships: Vec<_> = indices.iter().map(|&i| g.members[i].clone()).collect();
    for named in rules::named_patterns() {
        check(cancel)?;
        let proofs =
            incidence::ley_witnesses(&named.pattern, g.points.len(), &memberships, cancel)?;
        if proofs.is_empty() {
            continue;
        }
        found.push(named.id.into());
        let ids = distinct(proofs.iter().flat_map(|p| p.points.iter().copied()))
            .iter()
            .map(|&i| g.points[i].id.clone())
            .collect::<Vec<_>>();
        named_members.insert(named.id.into(), expand(&ids));
        if ctx
            .named_active
            .as_ref()
            .is_some_and(|active| !active.contains(named.id))
        {
            continue;
        }
        for proof in proofs {
            evidence.push(LeyEvidence {
                family: format!("named.{}", named.id),
                receivers: proof.points.clone(),
                witnesses: proof.points,
                tracks: proof.tracks.iter().map(|&i| indices[i]).collect(),
                weight: named.weight,
                parts: None,
                craft: None,
            });
        }
    }
    for (id, detected) in [
        ("c.ltrio", rules::trio(&model)),
        ("c.lhub", model.degree.values().any(|&d| d >= 5)),
    ] {
        if detected {
            found.push(id.into());
            named_members.insert(id.into(), Vec::new());
        }
    }
    let settled = support::settle_ley(&g.points, &evidence, points, cancel)?;
    let mut spellcraft = spellcraft::spellcraft_analysis(g, &evidence, &settled);
    let supporting_lines = distinct(
        evidence
            .iter()
            .enumerate()
            .filter(|(i, _)| settled.contributions[*i].iter().any(|&v| v > 0.0))
            .flat_map(|(_, proof)| proof.tracks.iter().flat_map(|&t| g.tracks[t].ids.clone())),
    );
    let by_id: BTreeMap<_, _> = g
        .points
        .iter()
        .enumerate()
        .map(|(i, p)| (p.id.clone(), i))
        .collect();
    let per_point = |values: &[f64]| -> BTreeMap<String, f64> {
        points
            .iter()
            .map(|p| (p.id.clone(), values[by_id[&model.aliases[&p.id]]]))
            .collect()
    };
    let mul = per_point(&settled.mul);
    let scores = per_point(&settled.scores);
    let freedom = per_point(&settled.freedom);
    let by_family = settled
        .family_bonus
        .iter()
        .map(|(family, values)| (family.clone(), per_point(values)))
        .collect::<BTreeMap<_, _>>();
    for (id, canonical) in &model.aliases {
        if id != canonical
            && let Some(&bonus) = spellcraft.bonus.get(canonical)
            && bonus != 0.0
        {
            spellcraft.bonus.insert(id.clone(), bonus);
        }
    }
    for relation in &mut spellcraft.relations {
        relation.used_by = expand(&relation.used_by);
        relation.points = expand(&relation.points);
    }
    let hits = settled
        .family_order
        .iter()
        .filter_map(|family| {
            // Object.values visits incoming blueprint ids in original insertion order.
            let values: Vec<_> = points
                .iter()
                .map(|p| by_family[family][&p.id])
                .filter(|&v| v > 1e-12)
                .collect();
            if values.is_empty() {
                None
            } else {
                Some(LeyHit {
                    rule: family.clone(),
                    points: values.len(),
                    mean: crate::math::exp(
                        values.iter().map(|v| crate::math::log1p(*v)).sum::<f64>()
                            / values.len() as f64,
                    ),
                })
            }
        })
        .collect();
    let generators: Vec<_> = points.iter().filter(|p| p.generator).collect();
    let log_sum = generators
        .iter()
        .map(|p| crate::math::ln(mul[&p.id]))
        .sum::<f64>();
    let mean = if generators.is_empty() {
        1.0
    } else {
        crate::math::exp(log_sum / generators.len() as f64)
    };
    Ok(LeyAnalysis {
        model,
        mul,
        by_family,
        supporting_lines,
        hits,
        named: found,
        named_members,
        scores,
        freedom,
        mean,
        spellcraft,
    })
}
