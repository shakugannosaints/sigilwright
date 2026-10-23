use super::{
    LeyContext, LeyModel, StrokeKind, check,
    incidence::LeyPattern,
    support::{LeyEvidence, LeyGeometry, crossing_evidence},
};
use std::sync::atomic::AtomicBool;
pub(super) fn local_evidence(
    g: &LeyGeometry,
    ctx: &LeyContext,
    cancel: &AtomicBool,
) -> Result<Vec<LeyEvidence>, String> {
    let collinear = g
        .tracks
        .iter()
        .enumerate()
        .filter(|(i, t)| t.kind == StrokeKind::Segment && g.members[*i].len() >= 3)
        .map(|(i, _)| i)
        .collect::<Vec<_>>();
    let line_weight = (ctx.tune("ley.line", 0.4) * (14.0 / 9.0)).max(0.0);
    let ratio_weight = (ctx.tune("ley.ratio", 0.5) * (8.0 / 15.0)).max(0.0);
    let cross_weight = (ctx.tune("ley.cross", 1.5) - 1.0).max(0.0);
    let line = |t: usize| line_weight * (g.members[t].len() - 2).min(3) as f64;
    let mut evidence = collinear
        .iter()
        .map(|&t| LeyEvidence {
            family: "ley.line".into(),
            receivers: g.members[t].clone(),
            witnesses: g.members[t].clone(),
            tracks: vec![t],
            weight: line(t),
            parts: None,
            craft: None,
        })
        .collect::<Vec<_>>();
    evidence.extend(crossing_evidence(
        g,
        |count| (count - 1) as f64 * cross_weight,
        cancel,
    )?);
    for t in collinear {
        check(cancel)?;
        let ids = &g.members[t];
        let u = g.tracks[t].direction;
        let mut coordinates = ids
            .iter()
            .map(|&i| g.points[i].x * u.x + g.points[i].y * u.y)
            .collect::<Vec<_>>();
        coordinates.sort_by(f64::total_cmp);
        let gaps = coordinates
            .windows(2)
            .map(|w| w[1] - w[0])
            .collect::<Vec<_>>();
        let mut hits = 0;
        for pair in gaps.windows(2) {
            if pair[0].min(pair[1]) > 1e-6 {
                let ratio = (pair[1] / pair[0]).max(pair[0] / pair[1]);
                if [2.0, (1.0 + crate::math::sqrt(5.0)) / 2.0]
                    .iter()
                    .any(|target| (ratio / target - 1.0).abs() <= 0.08)
                {
                    hits += 1;
                }
            }
        }
        if hits == 0 {
            continue;
        }
        let base = line(t);
        let spacing = ratio_weight * hits as f64 / (ids.len() - 2) as f64;
        evidence.push(LeyEvidence {
            family: "ley.ratio".into(),
            receivers: ids.clone(),
            witnesses: ids.clone(),
            tracks: vec![t],
            weight: base + spacing,
            parts: Some(vec![
                ("ley.line".into(), base),
                ("ley.ratio".into(), spacing),
            ]),
            craft: None,
        });
    }
    Ok(evidence)
}
pub(super) struct NamedPattern {
    pub id: &'static str,
    pub weight: f64,
    pub pattern: LeyPattern,
}
pub(super) fn named_patterns() -> Vec<NamedPattern> {
    [
        (
            "quad",
            2.4279615658506373,
            6,
            vec![vec![0, 1, 2], vec![0, 3, 4], vec![1, 3, 5], vec![2, 4, 5]],
        ),
        (
            "grid",
            12.343678823028288,
            9,
            vec![
                vec![1, 2, 5],
                vec![0, 7, 8],
                vec![3, 4, 6],
                vec![1, 3, 7],
                vec![0, 5, 6],
                vec![2, 4, 8],
                vec![0, 1, 4],
                vec![0, 2, 3],
            ],
        ),
        (
            "pappus",
            28.343864414177006,
            9,
            vec![
                vec![0, 1, 2],
                vec![3, 4, 5],
                vec![0, 4, 8],
                vec![1, 3, 8],
                vec![0, 5, 7],
                vec![2, 3, 7],
                vec![1, 5, 6],
                vec![2, 4, 6],
                vec![6, 7, 8],
            ],
        ),
        (
            "desargues",
            91.37910973615122,
            10,
            vec![
                vec![0, 1, 4],
                vec![0, 2, 5],
                vec![0, 3, 6],
                vec![1, 2, 7],
                vec![4, 5, 7],
                vec![2, 3, 8],
                vec![5, 6, 8],
                vec![1, 3, 9],
                vec![4, 6, 9],
                vec![7, 8, 9],
            ],
        ),
    ]
    .into_iter()
    .map(|(id, weight, point_count, memberships)| NamedPattern {
        id,
        weight,
        pattern: LeyPattern {
            point_count,
            memberships,
        },
    })
    .collect()
}
pub(super) fn trio(model: &LeyModel) -> bool {
    let a = &model.active;
    let meet = |i: usize, j: usize| a[i].members.iter().find(|id| a[j].members.contains(id));
    for i in 0..a.len() {
        for j in i + 1..a.len() {
            for k in j + 1..a.len() {
                if let (Some(p), Some(q), Some(r)) = (meet(i, j), meet(j, k), meet(i, k))
                    && !p.is_empty()
                    && !q.is_empty()
                    && !r.is_empty()
                    && p != q
                    && p != r
                    && q != r
                {
                    return true;
                }
            }
        }
    }
    false
}
