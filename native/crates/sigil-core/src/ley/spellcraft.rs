use super::{
    LeyEvidence, LeyGeometry, LeySettlement, StrokeKind, check, distinct,
    geometry::{LEY_GEOMETRY_TOL as TOL, LEY_RADIUS as RADIUS, distance, on_track},
    support::crossing_evidence,
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::atomic::AtomicBool};
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SpellcraftFamily {
    Tangent,
    Orbit,
    Junction,
}
impl SpellcraftFamily {
    pub fn key(self) -> &'static str {
        match self {
            Self::Tangent => "tangent",
            Self::Orbit => "orbit",
            Self::Junction => "junction",
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RelationKind {
    Tangent,
    Paired,
    Orbit,
    Radial,
    Junction,
}
impl RelationKind {
    fn key(self) -> &'static str {
        match self {
            Self::Tangent => "tangent",
            Self::Paired => "paired",
            Self::Orbit => "orbit",
            Self::Radial => "radial",
            Self::Junction => "junction",
        }
    }
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Craft {
    pub family: SpellcraftFamily,
    #[serde(rename = "type")]
    pub kind: RelationKind,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FamilyStrength {
    pub tangent: f64,
    pub orbit: f64,
    pub junction: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpellcraftContext {
    pub tangent: bool,
    pub orbit: bool,
    pub junction: bool,
    pub strength: f64,
    pub family_strength: FamilyStrength,
    pub crossing_value: f64,
}
impl SpellcraftContext {
    fn value(&self, family: SpellcraftFamily) -> f64 {
        let (enabled, mul) = match family {
            SpellcraftFamily::Tangent => (self.tangent, self.family_strength.tangent),
            SpellcraftFamily::Orbit => (self.orbit, self.family_strength.orbit),
            SpellcraftFamily::Junction => (self.junction, self.family_strength.junction),
        };
        if enabled {
            (self.strength * mul).max(0.0)
        } else {
            0.0
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpellcraftRelation {
    pub id: String,
    pub family: SpellcraftFamily,
    #[serde(rename = "type")]
    pub kind: RelationKind,
    pub points: Vec<String>,
    pub lines: Vec<String>,
    pub tracks: Vec<usize>,
    pub weight: f64,
    pub used_by: Vec<String>,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct SpellcraftAnalysis {
    pub relations: Vec<SpellcraftRelation>,
    pub bonus: BTreeMap<String, f64>,
}

pub fn spellcraft_evidence(
    g: &LeyGeometry,
    ctx: Option<&SpellcraftContext>,
    cancel: &AtomicBool,
) -> Result<Vec<LeyEvidence>, String> {
    let Some(ctx) = ctx else {
        return Ok(Vec::new());
    };
    let mut relations = Vec::new();
    let mut add = |family: SpellcraftFamily,
                   kind: RelationKind,
                   receivers: Vec<usize>,
                   witnesses: Vec<usize>,
                   tracks: Vec<usize>,
                   weight: f64| {
        if weight > 0.0 {
            relations.push(LeyEvidence {
                family: family.key().into(),
                craft: Some(Craft { family, kind }),
                receivers: distinct(receivers),
                witnesses: distinct(witnesses),
                tracks: distinct(tracks),
                weight,
                parts: None,
            });
        }
    };
    if ctx.tangent {
        for a in 0..g.points.len() {
            check(cancel)?;
            for b in 0..g.points.len() {
                if a == b {
                    continue;
                }
                let mut sides: [Vec<usize>; 2] = [Vec::new(), Vec::new()];
                for (t, tr) in g.tracks.iter().enumerate() {
                    if tr.kind != StrokeKind::Segment
                        || !on_track(tr, g.points[a].position(), RADIUS)
                    {
                        continue;
                    }
                    let u = tr.direction;
                    let nx = -u.y;
                    let ny = u.x;
                    let signed =
                        (g.points[b].x - tr.origin.x) * nx + (g.points[b].y - tr.origin.y) * ny;
                    if (signed.abs() - RADIUS).abs() > TOL {
                        continue;
                    }
                    let q = crate::geometry::Point::new(
                        g.points[b].x - signed * nx,
                        g.points[b].y - signed * ny,
                    );
                    if !on_track(tr, q, 0.45 * RADIUS) {
                        continue;
                    }
                    let side = (g.points[b].x - g.points[a].x) * (q.y - g.points[a].y)
                        - (g.points[b].y - g.points[a].y) * (q.x - g.points[a].x);
                    sides[if side < 0.0 { 0 } else { 1 }].push(t);
                    add(
                        SpellcraftFamily::Tangent,
                        RelationKind::Tangent,
                        vec![a, b],
                        vec![a, b],
                        vec![t],
                        ctx.value(SpellcraftFamily::Tangent),
                    );
                }
                for &x in &sides[0] {
                    for &y in &sides[1] {
                        add(
                            SpellcraftFamily::Tangent,
                            RelationKind::Paired,
                            vec![a, b],
                            vec![a, b],
                            vec![x, y],
                            3.0 * ctx.value(SpellcraftFamily::Tangent),
                        );
                    }
                }
            }
        }
    }
    if ctx.orbit {
        for focus in 0..g.points.len() {
            check(cancel)?;
            let layers = g
                .tracks
                .iter()
                .enumerate()
                .filter(|(t, tr)| {
                    tr.kind == StrokeKind::Arc
                        && g.members[*t].len() >= 2
                        && distance(tr.origin, g.points[focus].position()) <= TOL
                })
                .map(|(t, _)| t)
                .collect::<Vec<_>>();
            let mut sets = layers.iter().map(|&t| vec![t]).collect::<Vec<_>>();
            let separation = 2.0 * RADIUS + TOL;
            for a in 0..layers.len() {
                for b in a + 1..layers.len() {
                    if (g.tracks[layers[a]].radius - g.tracks[layers[b]].radius).abs() < separation
                    {
                        continue;
                    }
                    sets.push(vec![layers[a], layers[b]]);
                    for d in b + 1..layers.len() {
                        if [a, b].iter().all(|&k| {
                            (g.tracks[layers[k]].radius - g.tracks[layers[d]].radius).abs()
                                >= separation
                        }) {
                            sets.push(vec![layers[a], layers[b], layers[d]]);
                        }
                    }
                }
            }
            for ls in sets {
                let ids = distinct(
                    std::iter::once(focus)
                        .chain(ls.iter().flat_map(|&t| g.members[t].iter().copied())),
                );
                add(
                    SpellcraftFamily::Orbit,
                    RelationKind::Orbit,
                    ids.clone(),
                    ids,
                    ls.clone(),
                    [0.0, 1.2, 4.8, 5.7][ls.len()] * ctx.value(SpellcraftFamily::Orbit),
                );
                if ls.len() < 2 {
                    continue;
                }
                for (t, tr) in g.tracks.iter().enumerate() {
                    if tr.kind != StrokeKind::Segment
                        || !on_track(tr, g.points[focus].position(), RADIUS)
                    {
                        continue;
                    }
                    for side in [-1.0, 1.0] {
                        let aligned = ls
                            .iter()
                            .flat_map(|&layer| {
                                g.members[layer]
                                    .iter()
                                    .copied()
                                    .filter(|&i| {
                                        on_track(tr, g.points[i].position(), 0.0)
                                            && side
                                                * ((g.points[i].x - g.points[focus].x)
                                                    * tr.direction.x
                                                    + (g.points[i].y - g.points[focus].y)
                                                        * tr.direction.y)
                                                > RADIUS
                                    })
                                    .map(move |i| (layer, i))
                            })
                            .collect::<Vec<_>>();
                        let used = distinct(aligned.iter().map(|&(layer, _)| layer));
                        let ids =
                            distinct(std::iter::once(focus).chain(aligned.iter().map(|&(_, i)| i)));
                        if used.len() >= 2 {
                            let weight = if used.len() == 2 { 4.2 } else { 4.8 };
                            add(
                                SpellcraftFamily::Orbit,
                                RelationKind::Radial,
                                ids.clone(),
                                ids,
                                std::iter::once(t).chain(used).collect(),
                                weight * ctx.value(SpellcraftFamily::Orbit),
                            );
                        }
                    }
                }
            }
        }
    }
    if ctx.junction {
        for mut proof in crossing_evidence(
            g,
            |count| {
                if count == 2 {
                    ctx.crossing_value + 1.2 * ctx.value(SpellcraftFamily::Junction)
                } else {
                    2.0 * ctx.crossing_value + 2.1 * ctx.value(SpellcraftFamily::Junction)
                }
            },
            cancel,
        )? {
            let base = (proof.tracks.len() - 1) as f64 * ctx.crossing_value;
            proof.family = "junction".into();
            proof.craft = Some(Craft {
                family: SpellcraftFamily::Junction,
                kind: RelationKind::Junction,
            });
            proof.parts = Some(vec![
                ("ley.cross".into(), base),
                ("junction".into(), proof.weight - base),
            ]);
            relations.push(proof);
        }
    }
    Ok(relations)
}

pub fn spellcraft_analysis(
    g: &LeyGeometry,
    evidence: &[LeyEvidence],
    settled: &LeySettlement,
) -> SpellcraftAnalysis {
    let mut result = SpellcraftAnalysis::default();
    for (k, proof) in evidence.iter().enumerate() {
        let Some(craft) = proof.craft else {
            continue;
        };
        result.relations.push(SpellcraftRelation {
            id: format!("{}:{k}", craft.kind.key()),
            family: craft.family,
            kind: craft.kind,
            points: distinct(proof.receivers.iter().chain(&proof.witnesses).copied())
                .iter()
                .map(|&i| g.points[i].id.clone())
                .collect(),
            tracks: proof.tracks.clone(),
            lines: distinct(proof.tracks.iter().flat_map(|&t| g.tracks[t].ids.clone())),
            weight: proof.weight,
            used_by: proof
                .receivers
                .iter()
                .copied()
                .filter(|&i| settled.contributions[k][i] > 0.0)
                .map(|i| g.points[i].id.clone())
                .collect(),
        });
    }
    for i in 0..g.points.len() {
        let bonus = ["tangent", "orbit", "junction"]
            .iter()
            .map(|family| {
                settled
                    .family_bonus
                    .get(*family)
                    .map_or(0.0, |values| values[i])
            })
            .sum::<f64>();
        if bonus > 0.0 {
            result.bonus.insert(g.points[i].id.clone(), bonus);
        }
    }
    result
}

/// Drawing previews enumerate craft proofs with the same occupancy/alias handling,
/// and pass empty ordinary and named-rule registries, as browser analyzeSpellcraft.
pub fn analyze_spellcraft(
    points: &[super::LeyPoint],
    lines: &[super::LeyLine],
    ctx: Option<&SpellcraftContext>,
    cancel: &AtomicBool,
) -> Result<SpellcraftAnalysis, String> {
    let context = super::LeyContext {
        max_lines: lines.len(),
        spellcraft: ctx.cloned(),
        ..Default::default()
    };
    let model = super::build_ley_model(points, lines, &context, cancel)?;
    let evidence = spellcraft_evidence(&model.geometry, ctx, cancel)?;
    let settled = super::support::settle_ley(&model.geometry.points, &evidence, points, cancel)?;
    let mut result = spellcraft_analysis(&model.geometry, &evidence, &settled);
    for (id, canonical) in &model.aliases {
        if id != canonical
            && let Some(&bonus) = result.bonus.get(canonical)
            && bonus != 0.0
        {
            result.bonus.insert(id.clone(), bonus);
        }
    }
    let expand = |ids: &[String]| -> Vec<String> {
        points
            .iter()
            .filter(|p| model.aliases.get(&p.id).is_some_and(|id| ids.contains(id)))
            .map(|p| p.id.clone())
            .collect()
    };
    for relation in &mut result.relations {
        relation.points = expand(&relation.points);
        relation.used_by = expand(&relation.used_by);
    }
    Ok(result)
}
