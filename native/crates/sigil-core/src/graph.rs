//! Pure flow arithmetic and routing ported from `src/core/graph/{types,solve}.ts`.
//! Provenance is transient; insertion order is retained for stable summation.
use crate::number::LayeredNumber as Number;
use serde::{Deserialize, Serialize};
use std::{
    cmp::Ordering,
    collections::{BTreeMap, BTreeSet},
    ops::{Index, IndexMut},
};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[repr(usize)]
pub enum Element {
    Fire,
    Earth,
    Water,
    Wind,
    Steam,
    Magma,
    Thunder,
    Dust,
    FireWind,
    EarthWater,
    Aether,
    FireEarthWater,
    FireEarthWind,
    FireWaterWind,
    EarthWaterWind,
}
pub const ELEMENTS: [Element; 15] = [
    Element::Fire,
    Element::Earth,
    Element::Water,
    Element::Wind,
    Element::Steam,
    Element::Magma,
    Element::Thunder,
    Element::Dust,
    Element::FireWind,
    Element::EarthWater,
    Element::Aether,
    Element::FireEarthWater,
    Element::FireEarthWind,
    Element::FireWaterWind,
    Element::EarthWaterWind,
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum FlowAmount {
    Small(f64),
    Layered(Number),
}
impl Default for FlowAmount {
    fn default() -> Self {
        Self::Small(0.0)
    }
}
impl From<f64> for FlowAmount {
    fn from(value: f64) -> Self {
        Self::Small(value)
    }
}
impl From<Number> for FlowAmount {
    fn from(value: Number) -> Self {
        Self::Layered(value)
    }
}
impl FlowAmount {
    pub fn number(self) -> Number {
        match self {
            Self::Small(n) => Number::from_f64(n),
            Self::Layered(n) => n,
        }
    }
    pub fn compact(number: Number) -> Self {
        let n = number.to_f64();
        if n.is_finite() && (n != 0.0 || number == Number::ZERO) {
            Self::Small(n)
        } else {
            Self::Layered(number)
        }
    }
    pub fn plus(self, other: Self) -> Self {
        if let (Self::Small(a), Self::Small(b)) = (self, other) {
            let sum = a + b;
            if sum.is_finite() {
                return Self::Small(sum);
            }
        }
        Self::compact(self.number().add(other.number()))
    }
    pub fn times(self, other: Self) -> Self {
        if let (Self::Small(a), Self::Small(b)) = (self, other) {
            let product = a * b;
            if product.is_finite() && (product != 0.0 || a == 0.0 || b == 0.0) {
                return Self::Small(product);
            }
        }
        Self::compact(self.number().mul(other.number()))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Channels(pub [FlowAmount; 15]);
impl Index<Element> for Channels {
    type Output = FlowAmount;
    fn index(&self, element: Element) -> &Self::Output {
        &self.0[element as usize]
    }
}
impl IndexMut<Element> for Channels {
    fn index_mut(&mut self, element: Element) -> &mut Self::Output {
        &mut self.0[element as usize]
    }
}
impl Channels {
    pub fn single(element: Element, amount: impl Into<FlowAmount>) -> Self {
        let mut out = Self::default();
        out[element] = amount.into();
        out
    }
    pub fn total(self) -> FlowAmount {
        self.0
            .into_iter()
            .fold(FlowAmount::default(), FlowAmount::plus)
    }
    #[allow(clippy::should_implement_trait)]
    pub fn add(self, other: Self) -> Self {
        Self(std::array::from_fn(|i| self.0[i].plus(other.0[i])))
    }
    pub fn scale(self, amount: FlowAmount) -> Self {
        Self(self.0.map(|value| value.times(amount)))
    }
    pub fn positive(self) -> bool {
        self.0.iter().any(|value| value.number() > Number::ZERO)
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Flow {
    pub amounts: Channels,
    depths: Option<Vec<(u32, Channels)>>,
}
impl Index<Element> for Flow {
    type Output = FlowAmount;
    fn index(&self, element: Element) -> &Self::Output {
        &self.amounts[element]
    }
}
impl From<Channels> for Flow {
    fn from(amounts: Channels) -> Self {
        Self {
            amounts,
            depths: None,
        }
    }
}
impl Flow {
    pub fn single(element: Element, amount: impl Into<FlowAmount>) -> Self {
        Channels::single(element, amount).into()
    }
    pub fn total(&self) -> FlowAmount {
        self.amounts.total()
    }
    /// Returns depth zero for an ordinary flow, exactly as the web Symbol fallback.
    pub fn depths(&self) -> Vec<(u32, Channels)> {
        self.depths
            .clone()
            .unwrap_or_else(|| vec![(0, self.amounts)])
    }
    /// Duplicate depths obey Map.set semantics: overwrite while retaining first position.
    pub fn layered(layers: impl IntoIterator<Item = (u32, Channels)>) -> Self {
        let mut kept = Vec::new();
        for (n, flow) in layers {
            put(&mut kept, n, flow);
        }
        kept.retain(|(_, flow)| flow.positive());
        let amounts = kept
            .iter()
            .fold(Channels::default(), |sum, (_, flow)| sum.add(*flow));
        let has_history = kept.iter().any(|(n, _)| *n > 0);
        Self {
            amounts,
            depths: has_history.then_some(kept),
        }
    }
    #[allow(clippy::should_implement_trait)]
    pub fn add(&self, other: &Self) -> Self {
        if self.depths.is_none() && other.depths.is_none() {
            return self.amounts.add(other.amounts).into();
        }
        let mut layers = self.depths();
        for (n, flow) in other.depths() {
            accumulate(&mut layers, n, flow);
        }
        Self::layered(layers)
    }
    pub fn scale(&self, scale: impl Into<FlowAmount>) -> Self {
        let scale = scale.into();
        if self.depths.is_some() {
            Self::layered(
                self.depths()
                    .into_iter()
                    .map(|(n, flow)| (n, flow.scale(scale))),
            )
        } else {
            self.amounts.scale(scale).into()
        }
    }
    pub fn element(&self, element: Element) -> Self {
        if self.depths.is_some() {
            Self::layered(
                self.depths()
                    .into_iter()
                    .map(|(n, flow)| (n, Channels::single(element, flow[element]))),
            )
        } else {
            Channels::single(element, self[element]).into()
        }
    }
}
fn put(layers: &mut Vec<(u32, Channels)>, n: u32, value: Channels) {
    if let Some((_, old)) = layers.iter_mut().find(|(depth, _)| *depth == n) {
        *old = value;
    } else {
        layers.push((n, value));
    }
}
fn accumulate(layers: &mut Vec<(u32, Channels)>, n: u32, value: Channels) {
    if let Some((_, old)) = layers.iter_mut().find(|(depth, _)| *depth == n) {
        *old = old.add(value);
    } else {
        layers.push((n, value));
    }
}
fn min(a: Number, b: Number) -> Number {
    if a > b { b } else { a }
}
fn nonnegative(a: Number) -> Number {
    if a < Number::ZERO { Number::ZERO } else { a }
}

#[derive(Clone, Copy, Debug)]
pub struct Attenuation {
    pub efficiency: f64,
    pub full_depth: f64,
}
pub fn amplifier_chain_weight(used_depth: u32, attenuation: Attenuation) -> f64 {
    let retention = if attenuation.efficiency.is_finite() {
        attenuation.efficiency.clamp(0.0, 1.0)
    } else {
        1.0
    };
    if attenuation.full_depth.is_nan() {
        return f64::NAN;
    }
    retention.powf((used_depth as f64 + 1.0 - attenuation.full_depth.max(1.0)).max(0.0))
}
#[derive(Clone, Debug)]
pub struct Amplification {
    pub flow: Flow,
    pub eligible: Channels,
    pub blocked: Channels,
    pub depth: u32,
}
/// Calls apply exactly once with the combined eligible pool: one capacity budget.
pub fn amplify_flow(
    input: &Flow,
    limit: u32,
    apply: impl FnOnce(Channels) -> Channels,
    attenuation: Option<Attenuation>,
) -> Amplification {
    let mut allowed = Vec::new();
    let mut passed = Vec::new();
    let input_depths = input.depths();
    let depth = input_depths
        .iter()
        .filter(|(_, flow)| flow.positive())
        .map(|(n, _)| n.saturating_add(1))
        .max()
        .unwrap_or(1)
        .max(1);
    for (n, flow) in input_depths {
        if n < limit {
            allowed.push((n, flow));
        } else {
            passed.push((n, flow));
        }
    }
    let eligible = allowed
        .iter()
        .fold(Channels::default(), |sum, (_, flow)| sum.add(*flow));
    let blocked = passed
        .iter()
        .fold(Channels::default(), |sum, (_, flow)| sum.add(*flow));
    let amplified = apply(eligible);
    for (n, flow) in allowed {
        let weight = Number::from_f64(
            attenuation
                .map(|a| amplifier_chain_weight(n, a))
                .unwrap_or(1.0),
        );
        let out = Channels(std::array::from_fn(|i| {
            if eligible.0[i].number() > Number::ZERO {
                FlowAmount::compact(
                    flow.0[i].number().mul(
                        amplified.0[i]
                            .number()
                            .div(eligible.0[i].number())
                            .pow(weight),
                    ),
                )
            } else {
                FlowAmount::default()
            }
        }));
        accumulate(&mut passed, n + 1, out);
    }
    Amplification {
        flow: Flow::layered(passed),
        eligible,
        blocked,
        depth,
    }
}

pub fn fuse_flow(
    input: &Flow,
    a: Element,
    b: Element,
    product: Element,
    multiplier: Number,
) -> Flow {
    let used = min(input[a].number(), input[b].number());
    if used.partial_cmp(&Number::ZERO) != Some(Ordering::Greater) {
        return input.clone();
    }
    let fa = used.div(input[a].number());
    let fb = used.div(input[b].number());
    let mut ca = Number::ZERO;
    let mut cb = Number::ZERO;
    let mut paired = Number::ZERO;
    let mut layers = input.depths();
    layers.sort_by_key(|(n, _)| *n);
    for (_, flow) in &mut layers {
        let ua = flow[a].number().mul(fa);
        let ub = flow[b].number().mul(fb);
        ca = ca.add(ua);
        cb = cb.add(ub);
        let next = min(ca, cb);
        let made = nonnegative(next.sub(paired)).mul(multiplier);
        // JS's object literal evaluates all values against the original input.
        let a_left = FlowAmount::compact(nonnegative(flow[a].number().sub(ua)));
        let b_left = FlowAmount::compact(nonnegative(flow[b].number().sub(ub)));
        let made = flow[product].plus(FlowAmount::compact(made));
        flow[a] = a_left;
        flow[b] = b_left;
        flow[product] = made;
        paired = next;
    }
    Flow::layered(layers)
}
#[derive(Clone, Copy, Debug)]
pub struct Ingredient {
    pub element: Element,
    pub amount: f64,
}
pub fn fuse_recipe_flow(
    input: &Flow,
    ingredients: &[Ingredient],
    product: Element,
    multiplier: Number,
) -> Flow {
    let batches = ingredients.iter().fold(Number::INFINITY, |n, x| {
        min(n, input[x.element].number().div(Number::from_f64(x.amount)))
    });
    if batches.partial_cmp(&Number::ZERO) != Some(Ordering::Greater) {
        return input.clone();
    }
    let mut cumulative = vec![Number::ZERO; ingredients.len()];
    let mut paired = Number::ZERO;
    let mut layers = input.depths();
    layers.sort_by_key(|(n, _)| *n);
    for (_, flow) in &mut layers {
        let original = *flow;
        for (i, ingredient) in ingredients.iter().enumerate() {
            let ratio = batches
                .mul(Number::from_f64(ingredient.amount))
                .div(input[ingredient.element].number());
            let used = original[ingredient.element].number().mul(ratio);
            cumulative[i] = cumulative[i].add(used.div(Number::from_f64(ingredient.amount)));
            flow[ingredient.element] =
                FlowAmount::compact(nonnegative(original[ingredient.element].number().sub(used)));
        }
        let total = cumulative.iter().copied().fold(Number::INFINITY, min);
        flow[product] = original[product].plus(FlowAmount::compact(
            nonnegative(total.sub(paired)).mul(multiplier),
        ));
        paired = total;
    }
    Flow::layered(layers)
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Blueprint {
    pub nodes: Vec<BlueprintNode>,
    pub links: Vec<BlueprintLink>,
}
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct BlueprintNode {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub x: f64,
    pub y: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub design: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub cfg: BTreeMap<String, f64>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
}
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueprintLink {
    pub id: String,
    pub from: String,
    pub from_port: String,
    pub to: String,
    pub to_port: String,
}

/// Kahn queue follows node and link insertion order; cycle descendants are omitted.
pub fn topo_order(blueprint: &Blueprint) -> Vec<&BlueprintNode> {
    let mut indegree: BTreeMap<&str, usize> =
        blueprint.nodes.iter().map(|n| (n.id.as_str(), 0)).collect();
    let mut successors: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for link in &blueprint.links {
        if indegree.contains_key(link.from.as_str()) && indegree.contains_key(link.to.as_str()) {
            *indegree.get_mut(link.to.as_str()).unwrap() += 1;
            successors.entry(&link.from).or_default().push(&link.to);
        }
    }
    let by_id: BTreeMap<_, _> = blueprint.nodes.iter().map(|n| (n.id.as_str(), n)).collect();
    let mut queue: Vec<_> = blueprint
        .nodes
        .iter()
        .filter(|n| indegree[n.id.as_str()] == 0)
        .collect();
    let mut head = 0;
    while head < queue.len() {
        let node = queue[head];
        head += 1;
        for target in successors.get(node.id.as_str()).into_iter().flatten() {
            let degree = indegree.get_mut(target).unwrap();
            *degree -= 1;
            if *degree == 0
                && let Some(node) = by_id.get(target)
            {
                queue.push(*node);
            }
        }
    }
    queue
}
pub fn would_cycle(blueprint: &Blueprint, from: &str, to: &str) -> bool {
    if from == to {
        return true;
    }
    let mut stack = vec![to];
    let mut seen = BTreeSet::new();
    while let Some(current) = stack.pop() {
        if current == from {
            return true;
        }
        if !seen.insert(current) {
            continue;
        }
        for link in &blueprint.links {
            if link.from == current {
                stack.push(&link.to);
            }
        }
    }
    false
}
