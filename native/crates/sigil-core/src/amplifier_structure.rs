//! Complete circle-only amplifier grammar from sigil/amplifier-structure.ts.
//! Boundary identity is supplied independently of rule/progression Features.
use crate::{
    contour::number_cmp,
    entities::BoundaryIndex,
    geometry::{Curve, Point, ShapeGeometry},
    intersections::dist_to_curve,
    math::{dist, js_max, js_min, js_round, len, mod_angle},
};
use serde::{Deserialize, Serialize};
use std::{
    cmp::Ordering as CompareOrdering,
    collections::{BTreeMap, BTreeSet},
    f64::consts::{PI, TAU},
    sync::atomic::{AtomicBool, Ordering},
};
pub const AMP_STRUCTURE_LEVELS: usize = 5;
pub const CLEARANCE: f64 = 0.04;
pub const LENS_AREA: f64 = 0.2;
pub const MIN_LAYER_RATIO: f64 = 1.35;
pub const MAX_LAYER_RATIO: f64 = 3.0;
#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StructureLaw {
    Wheel,
    Petals,
    Tangent,
    Align,
    Outlets,
}
pub const STRUCTURE_LAWS: [StructureLaw; 5] = [
    StructureLaw::Wheel,
    StructureLaw::Petals,
    StructureLaw::Tangent,
    StructureLaw::Align,
    StructureLaw::Outlets,
];
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct LawCoefficients {
    pub weight: f64,
    pub throughput: f64,
}
impl StructureLaw {
    pub fn coefficients(self) -> LawCoefficients {
        let (weight, throughput) = match self {
            Self::Wheel => (0.8, 0.0),
            Self::Petals => (3.2, 0.0),
            Self::Tangent => (0.0, 7.5),
            Self::Align => (2.0, 1.2),
            Self::Outlets => (0.0, 0.25),
        };
        LawCoefficients { weight, throughput }
    }
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct PhysicalCost {
    pub weight: f64,
    pub load: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StructureSource {
    pub id: String,
    pub family: String,
    pub geom: ShapeGeometry,
    pub weight: f64,
    pub load: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AmplifierStructureContext {
    pub tol: f64,
    pub active: Vec<StructureSource>,
    #[serde(default)]
    pub aliases: BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub by_id_costs: BTreeMap<String, PhysicalCost>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AmplifierCircle {
    pub id: String,
    pub ids: Vec<String>,
    pub c: Point,
    pub r: f64,
    pub angle: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AmplifierWheel {
    pub c: Point,
    pub d: f64,
    pub r: f64,
    pub n: usize,
    pub phase: f64,
    pub circles: Vec<AmplifierCircle>,
    pub ids: Vec<String>,
    pub ports: Vec<String>,
    pub frames: Vec<String>,
    pub area: f64,
    pub score: f64,
    pub lens: f64,
    pub tangent: bool,
    pub contacts: usize,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StructureProof {
    pub score: f64,
    pub ids: Vec<String>,
    pub points: Vec<Point>,
    pub count: usize,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct AmplifierStructureFacts {
    pub wheels: Vec<AmplifierWheel>,
    pub proofs: BTreeMap<StructureLaw, StructureProof>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructureShares {
    pub amp_weight_share: f64,
    pub amp_throughput_share: f64,
}
impl AmplifierStructureFacts {
    /// Research strength is supplied after progression gating. Full strength is 1;
    /// each purchased level supplies 1/AMP_STRUCTURE_LEVELS in the current game.
    pub fn proof_shares(&self, law: StructureLaw, strength: f64) -> Option<StructureShares> {
        self.proofs.get(&law).map(|proof| {
            let coefficient = law.coefficients();
            StructureShares {
                amp_weight_share: coefficient.weight * strength * proof.score,
                amp_throughput_share: coefficient.throughput * strength * proof.score,
            }
        })
    }
}
fn check(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("增幅结构计算已取消".into())
    } else {
        Ok(())
    }
}
fn unique(
    items: impl IntoIterator<Item = String>,
    cancel: &AtomicBool,
) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut seen = BTreeSet::new();
    for item in items {
        check(cancel)?;
        if seen.insert(item.clone()) {
            out.push(item);
        }
    }
    Ok(out)
}
fn groups<T: Clone>(
    xs: &[T],
    value: impl Fn(&T) -> f64,
    tol: f64,
    cancel: &AtomicBool,
) -> Result<Vec<Vec<T>>, String> {
    check(cancel)?;
    let mut sorted = xs.to_vec();
    sorted.sort_by(|a, b| number_cmp(value(a), value(b)));
    let mut out: Vec<Vec<T>> = Vec::new();
    for x in sorted {
        check(cancel)?;
        if let Some(last) = out
            .last_mut()
            .filter(|last| value(&x) - value(&last[0]) <= tol)
        {
            last.push(x);
        } else {
            out.push(vec![x]);
        }
    }
    Ok(out)
}
fn keep(result: &mut AmplifierStructureFacts, law: StructureLaw, proof: StructureProof) {
    if proof.score > result.proofs.get(&law).map_or(0.0, |p| p.score) {
        result.proofs.insert(law, proof);
    }
}

/// Resolved active-source load/weight metadata is explicit because physical
/// BoundaryIndex facts alone do not carry production participation licences.
pub fn amplifier_structure(
    index: &BoundaryIndex,
    ctx: &AmplifierStructureContext,
    cancel: &AtomicBool,
) -> Result<AmplifierStructureFacts, String> {
    check(cancel)?;
    let mut result = AmplifierStructureFacts::default();
    let tol = ctx.tol;
    let mut circles = Vec::new();
    for entity in &index.outlines {
        check(cancel)?;
        if entity.geom.family == "circle"
            && let Some((c, r)) = entity.geom.center.zip(entity.geom.radius)
            && r != 0.0
            && !r.is_nan()
        {
            circles.push(AmplifierCircle {
                id: entity.id.clone(),
                ids: entity.source_ids.clone(),
                c,
                r,
                angle: 0.0,
            });
        }
    }
    if circles.len() < 3 {
        return Ok(result);
    }
    let radius_groups = groups(&circles, |c| c.r, tol, cancel)?
        .into_iter()
        .filter(|g| g.len() >= 3)
        .collect::<Vec<_>>();
    let mut centers = vec![Point::default()];
    let smallest = circles.iter().map(|c| c.r).fold(f64::INFINITY, js_min);
    for circle in &circles {
        check(cancel)?;
        if circle.r > 2.0 * smallest && !centers.iter().any(|&c| dist(c, circle.c) <= tol) {
            centers.push(circle.c);
        }
    }
    // Map.set overwrites duplicate ids while preserving initial insertion order.
    let mut costs: Vec<(String, f64)> = Vec::new();
    let mut cost_indices: BTreeMap<&str, usize> = BTreeMap::new();
    for source in &ctx.active {
        check(cancel)?;
        let mut value = js_max(source.weight, source.load);
        for id in ctx.aliases.get(&source.id).into_iter().flatten() {
            check(cancel)?;
            value = js_max(
                value,
                ctx.by_id_costs
                    .get(id)
                    .map_or(0.0, |cost| js_max(cost.weight, cost.load)),
            );
        }
        if let Some(&i) = cost_indices.get(source.id.as_str()) {
            costs[i].1 = value;
        } else {
            cost_indices.insert(source.id.as_str(), costs.len());
            costs.push((source.id.clone(), value));
        }
    }
    let total = costs.iter().map(|(_, value)| value).sum::<f64>();
    let participation = |ids: &[String]| -> Result<f64, String> {
        let members = ids.iter().map(String::as_str).collect::<BTreeSet<_>>();
        let mut own = 0.0;
        for source in &ctx.active {
            check(cancel)?;
            if members.contains(source.id.as_str()) {
                own += costs[cost_indices[source.id.as_str()]].1;
            }
        }
        if total != 0.0 && !total.is_nan() {
            Ok(js_min(1.0, own / total).powi(2))
        } else {
            Ok(0.0)
        }
    };
    for center in centers {
        check(cancel)?;
        let is_root = len(center) <= tol;
        let frames = circles
            .iter()
            .filter(|c| dist(c.c, center) <= tol)
            .cloned()
            .collect::<Vec<_>>();
        let extent = if is_root {
            1.0
        } else {
            frames.iter().map(|c| c.r).fold(0.0, js_max)
        };
        for radii in &radius_groups {
            check(cancel)?;
            let candidates = radii
                .iter()
                .map(|circle| (circle.clone(), dist(circle.c, center)))
                .filter(|(circle, d)| *d > circle.r + tol && d + circle.r <= extent + tol)
                .collect::<Vec<_>>();
            for ring in groups(&candidates, |x| x.1, tol, cancel)? {
                check(cancel)?;
                if ring.len() < 3 {
                    continue;
                }
                let n = ring.len();
                let r = ring[0].0.r;
                let d = ring[0].1;
                let mut members = ring
                    .into_iter()
                    .map(|(mut circle, _)| {
                        circle.angle = mod_angle(
                            crate::math::atan2(circle.c.y - center.y, circle.c.x - center.x),
                            TAU,
                        );
                        circle
                    })
                    .collect::<Vec<_>>();
                members.sort_by(|a, b| number_cmp(a.angle, b.angle));
                if members.iter().enumerate().any(|(i, c)| {
                    ((if i + 1 < n {
                        members[i + 1].angle
                    } else {
                        members[0].angle + TAU
                    }) - c.angle
                        - TAU / n as f64)
                        .abs()
                        * d
                        > tol
                }) {
                    continue;
                }
                let pitch = 2.0 * d * crate::math::sin(PI / n as f64);
                let non_adjacent = if n > 3 {
                    2.0 * d * crate::math::sin(2.0 * PI / n as f64)
                } else {
                    2.0 * d
                };
                if non_adjacent - 2.0 * r < CLEARANCE * r - tol {
                    continue;
                }
                let mut inners = frames
                    .iter()
                    .filter(|c| c.r <= d - r + tol)
                    .collect::<Vec<_>>();
                inners.sort_by(|a, b| number_cmp(b.r, a.r));
                let inner = inners.first().copied();
                let mut outers = frames
                    .iter()
                    .filter(|c| c.r >= d + r - tol)
                    .collect::<Vec<_>>();
                outers.sort_by(|a, b| number_cmp(a.r, b.r));
                let outer = outers.first().copied();
                let frame_ids = unique(
                    inner.into_iter().chain(outer).flat_map(|c| c.ids.clone()),
                    cancel,
                )?;
                let mut own = unique(
                    members
                        .iter()
                        .flat_map(|c| c.ids.clone())
                        .chain(frame_ids.clone()),
                    cancel,
                )?;
                let mut own_members = own.iter().cloned().collect::<BTreeSet<_>>();
                let mut ports = Vec::new();
                let mut port_count = 0;
                for circle in &members {
                    check(cancel)?;
                    let radial =
                        Point::new((circle.c.x - center.x) / d, (circle.c.y - center.y) / d);
                    let tip = Point::new(circle.c.x + r * radial.x, circle.c.y + r * radial.y);
                    let mut port = None;
                    'port: for source in &ctx.active {
                        check(cancel)?;
                        if source.family == "ray" {
                            for curve in &source.geom.curves {
                                check(cancel)?;
                                if matches!(curve,Curve::Ray{o,d}if dist(*o,tip)<=tol&&dist(*d,radial)<=tol)
                                {
                                    port = Some(source);
                                    break 'port;
                                }
                            }
                        }
                    }
                    if let Some(port) = port {
                        ports.push(port.id.clone());
                        if own_members.insert(port.id.clone()) {
                            own.push(port.id.clone());
                        }
                        port_count += 1;
                    }
                }
                let mut clear = true;
                'clear: for source in &ctx.active {
                    check(cancel)?;
                    if own_members.contains(&source.id) {
                        continue;
                    }
                    for curve in &source.geom.curves {
                        check(cancel)?;
                        for circle in &members {
                            check(cancel)?;
                            if !matches!(
                                dist_to_curve(circle.c, curve)
                                    .partial_cmp(&(r * (1.0 + CLEARANCE) - tol)),
                                Some(CompareOrdering::Equal | CompareOrdering::Greater)
                            ) {
                                clear = false;
                                break 'clear;
                            }
                        }
                    }
                }
                if !clear {
                    continue;
                }
                let x = js_min(1.0, pitch / (2.0 * r));
                let lens = if pitch < 2.0 * r - tol {
                    2.0 * r * r * (crate::math::acos(x) - x * crate::math::sqrt(1.0 - x * x))
                } else {
                    0.0
                };
                let area = js_max(0.0, js_min(1.0, n as f64 * (PI * r * r - lens) / PI));
                let contacts =
                    usize::from(inner.is_some_and(|inner| (inner.r - (d - r)).abs() <= tol))
                        + usize::from(
                            outer.is_some_and(|outer| (outer.r - (d + r)).abs() <= tol)
                                || (is_root && (1.0 - d - r).abs() <= tol),
                        );
                result.wheels.push(AmplifierWheel {
                    c: center,
                    d,
                    r,
                    n,
                    phase: members[0].angle,
                    circles: members,
                    ids: own.clone(),
                    ports: if port_count == n { ports } else { Vec::new() },
                    frames: frame_ids,
                    area,
                    score: area * participation(&own)?,
                    lens: js_min(1.0, lens / (PI * r * r * LENS_AREA)),
                    tangent: (pitch - 2.0 * r).abs() <= tol,
                    contacts,
                });
            }
        }
    }
    for wheel in result.wheels.clone() {
        check(cancel)?;
        let proof = StructureProof {
            score: wheel.score,
            ids: wheel.ids,
            points: wheel.circles.iter().map(|c| c.c).collect(),
            count: wheel.n,
        };
        keep(&mut result, StructureLaw::Wheel, proof.clone());
        if wheel.lens > 0.0 {
            keep(
                &mut result,
                StructureLaw::Petals,
                StructureProof {
                    score: wheel.score * wheel.lens,
                    ..proof.clone()
                },
            );
        }
        if wheel.tangent {
            keep(
                &mut result,
                StructureLaw::Tangent,
                StructureProof {
                    score: wheel.score * (0.6 + 0.2 * wheel.contacts as f64),
                    ..proof.clone()
                },
            );
        }
        if !wheel.ports.is_empty() {
            keep(&mut result, StructureLaw::Outlets, proof);
        }
    }
    for i in 0..result.wheels.len() {
        for j in i + 1..result.wheels.len() {
            check(cancel)?;
            let (a, b) = if result.wheels[i].d <= result.wheels[j].d {
                (&result.wheels[i], &result.wheels[j])
            } else {
                (&result.wheels[j], &result.wheels[i])
            };
            if a.n != b.n
                || dist(a.c, b.c) > tol
                || b.d / a.d < MIN_LAYER_RATIO
                || b.d / a.d > MAX_LAYER_RATIO
                || (a.r / a.d - b.r / b.d).abs() * a.d > tol
                || b.d - b.r - a.d - a.r < CLEARANCE * js_min(a.r, b.r) - tol
            {
                continue;
            }
            let step = PI / a.n as f64;
            let phase = (b.phase - a.phase) / step;
            if (phase - js_round(phase)).abs() * step * b.d > tol {
                continue;
            }
            let ids = unique(a.ids.iter().chain(&b.ids).cloned(), cancel)?;
            let proof = StructureProof {
                score: js_min(1.0, a.area + b.area) * participation(&ids)?,
                ids,
                points: a.circles.iter().chain(&b.circles).map(|c| c.c).collect(),
                count: a.n,
            };
            keep(&mut result, StructureLaw::Align, proof);
        }
    }
    Ok(result)
}
