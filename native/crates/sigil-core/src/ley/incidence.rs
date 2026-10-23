//! Exact induced bipartite matching; extra points/tracks can form further proofs.
use super::check;
use serde::{Deserialize, Serialize};
use std::{collections::BTreeSet, sync::atomic::AtomicBool};
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeyPattern {
    pub point_count: usize,
    pub memberships: Vec<Vec<usize>>,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LeyWitness {
    pub points: Vec<usize>,
    pub tracks: Vec<usize>,
}
fn graph(point_count: usize, memberships: &[Vec<usize>]) -> Result<Vec<BTreeSet<usize>>, String> {
    let mut links = vec![BTreeSet::new(); point_count + memberships.len()];
    for (line, members) in memberships.iter().enumerate() {
        for &point in members {
            if point >= point_count {
                return Err("地脉结构引用了缺失阵位".into());
            }
            links[point].insert(point_count + line);
            links[point_count + line].insert(point);
        }
    }
    Ok(links)
}
pub fn ley_witnesses(
    pattern: &LeyPattern,
    point_count: usize,
    memberships: &[Vec<usize>],
    cancel: &AtomicBool,
) -> Result<Vec<LeyWitness>, String> {
    check(cancel)?;
    if pattern.point_count > point_count || pattern.memberships.len() > memberships.len() {
        return Ok(Vec::new());
    }
    let source = graph(pattern.point_count, &pattern.memberships)?;
    let target = graph(point_count, memberships)?;
    let candidates = source
        .iter()
        .enumerate()
        .map(|(i, ns)| {
            target
                .iter()
                .enumerate()
                .filter(|(j, ts)| {
                    (i < pattern.point_count) == (*j < point_count) && ts.len() >= ns.len()
                })
                .map(|(j, _)| j)
                .collect::<Vec<_>>()
        })
        .collect::<Vec<_>>();
    let mut search = Search {
        source: &source,
        target: &target,
        pn: pattern.point_count,
        tn: point_count,
        candidates: &candidates,
        mapping: vec![None; source.len()],
        taken: vec![false; target.len()],
        proofs: Vec::new(),
        cancel,
    };
    search.run(source.len())?;
    Ok(search.proofs)
}
struct Search<'a> {
    source: &'a [BTreeSet<usize>],
    target: &'a [BTreeSet<usize>],
    pn: usize,
    tn: usize,
    candidates: &'a [Vec<usize>],
    mapping: Vec<Option<usize>>,
    taken: Vec<bool>,
    proofs: Vec<LeyWitness>,
    cancel: &'a AtomicBool,
}
impl Search<'_> {
    fn run(&mut self, left: usize) -> Result<(), String> {
        check(self.cancel)?;
        if left == 0 {
            let mut points = self.mapping[..self.pn]
                .iter()
                .map(|x| x.unwrap())
                .collect::<Vec<_>>();
            let mut tracks = self.mapping[self.pn..]
                .iter()
                .map(|x| x.unwrap() - self.tn)
                .collect::<Vec<_>>();
            points.sort_unstable();
            tracks.sort_unstable();
            let witness = LeyWitness { points, tracks };
            if !self.proofs.contains(&witness) {
                self.proofs.push(witness);
            }
            return Ok(());
        }
        let mut chosen = usize::MAX;
        let mut choices: Option<Vec<usize>> = None;
        for i in 0..self.source.len() {
            if self.mapping[i].is_some() {
                continue;
            }
            let possible = self.candidates[i]
                .iter()
                .copied()
                .filter(|&j| {
                    !self.taken[j]
                        && self.mapping.iter().enumerate().all(|(k, &mapped)| {
                            mapped.is_none()
                                || (i < self.pn) == (k < self.pn)
                                || self.source[i].contains(&k)
                                    == self.target[j].contains(&mapped.unwrap())
                        })
                })
                .collect::<Vec<_>>();
            if possible.is_empty() {
                return Ok(());
            }
            if choices.as_ref().is_none_or(|old| {
                possible.len() < old.len()
                    || (possible.len() == old.len()
                        && self.source[i].len() > self.source[chosen].len())
            }) {
                chosen = i;
                choices = Some(possible);
            }
        }
        for j in choices.unwrap() {
            self.mapping[chosen] = Some(j);
            self.taken[j] = true;
            self.run(left - 1)?;
            self.mapping[chosen] = None;
            self.taken[j] = false;
        }
        Ok(())
    }
}
