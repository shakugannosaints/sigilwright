use super::{
    LeyLine, LeyPoint, StrokeKind, check, distinct,
    geometry::{LeyTrack, chord, distance, on_track, physical_tracks, track_direction},
    spellcraft::Craft,
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::atomic::AtomicBool};
pub const OCCUPANCY_RADIUS: f64 = 0.115;
pub const OCCUPANCY_OVERLAP: f64 = 0.35;
pub const SETTLEMENT_SCALE: f64 = 3.0;
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LeyGeometry {
    pub points: Vec<LeyPoint>,
    pub tracks: Vec<LeyTrack>,
    pub members: Vec<Vec<usize>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LeyEvidence {
    pub family: String,
    pub receivers: Vec<usize>,
    pub witnesses: Vec<usize>,
    pub tracks: Vec<usize>,
    pub weight: f64,
    pub parts: Option<Vec<(String, f64)>>,
    pub craft: Option<Craft>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeySettlement {
    pub scores: Vec<f64>,
    pub mul: Vec<f64>,
    pub freedom: Vec<f64>,
    pub family_bonus: BTreeMap<String, Vec<f64>>,
    pub contributions: Vec<Vec<f64>>,
    #[serde(skip)]
    pub family_order: Vec<String>,
}
pub fn ley_multiplier(score: f64) -> f64 {
    1.0 + SETTLEMENT_SCALE * (crate::math::sqrt(1.0 + score.max(0.0)) - 1.0)
}
pub fn ley_geometry(
    points: Vec<LeyPoint>,
    lines: &[LeyLine],
    cancel: &AtomicBool,
) -> Result<LeyGeometry, String> {
    let normalized: Vec<_> = lines
        .iter()
        .filter_map(|line| {
            if line.kind.is_some() {
                Some(line.clone())
            } else {
                chord(line).map(|[a, b]| LeyLine {
                    id: line.id.clone(),
                    kind: Some(StrokeKind::Segment),
                    a,
                    b,
                    bulge: None,
                })
            }
        })
        .collect();
    let tracks = physical_tracks(&normalized, cancel)?;
    let mut members = Vec::new();
    for track in &tracks {
        check(cancel)?;
        members.push(
            points
                .iter()
                .enumerate()
                .filter(|(_, p)| on_track(track, p.position(), 0.0))
                .map(|(i, _)| i)
                .collect(),
        );
    }
    Ok(LeyGeometry {
        points,
        tracks,
        members,
    })
}
pub fn crossing_evidence(
    g: &LeyGeometry,
    weight: impl Fn(usize) -> f64,
    cancel: &AtomicBool,
) -> Result<Vec<LeyEvidence>, String> {
    let mut result = Vec::new();
    for p in 0..g.points.len() {
        check(cancel)?;
        let through: Vec<_> = g
            .tracks
            .iter()
            .enumerate()
            .filter(|(t, tr)| {
                g.members[*t].len() >= 2 && on_track(tr, g.points[p].position(), 0.052)
            })
            .map(|(t, _)| t)
            .collect();
        let separated = |a: usize, b: usize| {
            let u = track_direction(&g.tracks[a], g.points[p].position());
            let v = track_direction(&g.tracks[b], g.points[p].position());
            (u.x * v.y - u.y * v.x).abs() >= crate::math::sin(std::f64::consts::PI / 12.0)
        };
        let mut add = |tracks: Vec<usize>, count: usize| {
            let witnesses = distinct(tracks.iter().flat_map(|&t| g.members[t].iter().copied()));
            result.push(LeyEvidence {
                family: "ley.cross".into(),
                receivers: vec![p],
                witnesses,
                tracks,
                weight: weight(count),
                parts: None,
                craft: None,
            });
        };
        for a in 0..through.len() {
            for b in a + 1..through.len() {
                if separated(through[a], through[b]) {
                    add(vec![through[a], through[b]], 2);
                    for d in b + 1..through.len() {
                        if separated(through[a], through[d]) && separated(through[b], through[d]) {
                            add(vec![through[a], through[b], through[d]], 3);
                        }
                    }
                }
            }
        }
    }
    Ok(result)
}

#[derive(Clone)]
struct Atom {
    weight: f64,
    owners: Vec<usize>,
}
/// All families compete on the same receiver/partner/physical-track atoms.
pub fn settle_ley(
    points: &[LeyPoint],
    evidence: &[LeyEvidence],
    occupants: &[LeyPoint],
    cancel: &AtomicBool,
) -> Result<LeySettlement, String> {
    type Row = Vec<(usize, Atom)>;
    let mut atoms: Vec<Vec<(usize, Row)>> = vec![Vec::new(); points.len()];
    for (k, proof) in evidence.iter().enumerate() {
        check(cancel)?;
        if proof.weight <= 0.0 || proof.weight.is_nan() || proof.tracks.is_empty() {
            continue;
        }
        let receivers = distinct(proof.receivers.iter().copied());
        let witnesses = distinct(proof.witnesses.iter().copied());
        let tracks = distinct(proof.tracks.iter().copied());
        if receivers
            .iter()
            .chain(&witnesses)
            .any(|&i| i >= points.len())
        {
            return Err("地脉证据引用了缺失阵位".into());
        }
        for i in receivers {
            let partners: Vec<_> = witnesses.iter().copied().filter(|&j| j != i).collect();
            let amount = proof.weight / (partners.len() * tracks.len()).max(1) as f64;
            for j in partners {
                let position = if let Some(position) =
                    atoms[i].iter().position(|(partner, _)| *partner == j)
                {
                    position
                } else {
                    atoms[i].push((j, Vec::new()));
                    atoms[i].len() - 1
                };
                let row = &mut atoms[i][position].1;
                for &t in &tracks {
                    if let Some((_, old)) = row.iter_mut().find(|(track, _)| *track == t) {
                        if amount > old.weight {
                            *old = Atom {
                                weight: amount,
                                owners: vec![k],
                            };
                        } else if amount == old.weight {
                            old.owners.push(k);
                        }
                    } else {
                        row.push((
                            t,
                            Atom {
                                weight: amount,
                                owners: vec![k],
                            },
                        ));
                    }
                }
            }
        }
    }
    let mut freedom = Vec::new();
    for p in points {
        check(cancel)?;
        let mut sum = 0.0;
        for q in occupants {
            if p.id != q.id {
                let d = distance(p.position(), q.position()) / OCCUPANCY_RADIUS;
                let v = (1.0 - d * d).max(0.0);
                sum += v * v;
            }
        }
        freedom.push((1.0 + sum).powf(-OCCUPANCY_OVERLAP));
    }
    let mut scores = vec![0.0; points.len()];
    let mut contributions = vec![vec![0.0; points.len()]; evidence.len()];
    for i in 0..points.len() {
        check(cancel)?;
        for j in 0..points.len() {
            if let Some((_, row)) = atoms[i].iter().find(|(partner, _)| *partner == j) {
                let total = row.iter().map(|(_, atom)| atom.weight).sum::<f64>();
                let score = 2.0 * (crate::math::sqrt(1.0 + total) - 1.0) * freedom[i] * freedom[j];
                scores[i] += score;
                for (_, atom) in row {
                    for &k in &atom.owners {
                        contributions[k][i] +=
                            score * atom.weight / total / atom.owners.len() as f64;
                    }
                }
            }
        }
    }
    let mul = scores
        .iter()
        .map(|&score| ley_multiplier(score))
        .collect::<Vec<_>>();
    let mut family_bonus: BTreeMap<String, Vec<f64>> = BTreeMap::new();
    let mut family_order = Vec::new();
    for (k, proof) in evidence.iter().enumerate() {
        check(cancel)?;
        let fallback = vec![(proof.family.clone(), proof.weight)];
        let parts = proof.parts.as_ref().unwrap_or(&fallback);
        for (family, value) in parts {
            if *value <= 0.0 || value.is_nan() {
                continue;
            }
            if !family_bonus.contains_key(family) {
                family_order.push(family.clone());
            }
            let bonus = family_bonus
                .entry(family.clone())
                .or_insert_with(|| vec![0.0; points.len()]);
            for i in 0..points.len() {
                if scores[i] > 0.0 {
                    bonus[i] +=
                        (mul[i] - 1.0) * contributions[k][i] / scores[i] * value / proof.weight;
                }
            }
        }
    }
    Ok(LeySettlement {
        scores,
        mul,
        freedom,
        family_bonus,
        contributions,
        family_order,
    })
}
