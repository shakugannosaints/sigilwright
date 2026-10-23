//! Curve incidence and ordered point clustering, ported from intersect.ts.
use crate::{
    contour::{GeometryWork, INK_EPS},
    geometry::{Curve, Point},
    math::*,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeSet, HashMap},
    sync::atomic::{AtomicBool, Ordering},
};

const T_EPS: f64 = 1e-9;
const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;
pub fn incidence_tolerance(tol: f64) -> f64 {
    js_min(tol, INK_EPS)
}

pub fn on_piece(curve: &Curve, t: f64, tol: f64) -> bool {
    match curve {
        Curve::Segment { a, b } => {
            let tt = tol / js_max(dist(*a, *b), 1e-9);
            t >= -tt && t <= 1.0 + tt
        }
        Curve::Ray { .. } => t >= -tol,
        Curve::Circle { .. } => true,
    }
}
fn line_of(curve: &Curve) -> (Point, Point) {
    match curve {
        Curve::Segment { a, b } => (*a, sub(*b, *a)),
        Curve::Ray { o, d } => (*o, *d),
        Curve::Circle { .. } => unreachable!("line_of is called only for line curves"),
    }
}
fn endpoints(curve: &Curve) -> Vec<Point> {
    match curve {
        Curve::Segment { a, b } => vec![*a, *b],
        Curve::Ray { o, .. } => vec![*o],
        _ => vec![],
    }
}
fn line_line(a: &Curve, b: &Curve, tol: f64) -> Vec<Point> {
    let (ap, ad) = line_of(a);
    let (bp, bd) = line_of(b);
    let den = cross(ad, bd);
    if den.abs() < T_EPS {
        let off = cross(sub(bp, ap), ad).abs() / js_max(len(ad), 1e-12);
        if off > tol {
            return vec![];
        }
        let mut points = Vec::new();
        for p in endpoints(a) {
            if dist_to_curve(p, b) <= tol {
                points.push(p);
            }
        }
        for p in endpoints(b) {
            if dist_to_curve(p, a) <= tol {
                points.push(p);
            }
        }
        return points;
    }
    let w = sub(bp, ap);
    let t = cross(w, bd) / den;
    let u = cross(w, ad) / den;
    if !on_piece(a, t, tol) || !on_piece(b, u, tol) {
        vec![]
    } else {
        vec![add(ap, scale(ad, t))]
    }
}
fn line_circle(line: &Curve, c: Point, r: f64, tol: f64) -> Vec<Point> {
    let (p, d) = line_of(line);
    let dl = len(d);
    let u = scale(d, 1.0 / dl);
    let f = sub(p, c);
    let b = dot(f, u);
    let cc = dot(f, f) - r * r;
    let disc = b * b - cc;
    let perp = cross(f, u).abs();
    let mut out = Vec::new();
    let mut push = |s| {
        let t = if matches!(line, Curve::Segment { .. }) {
            s / dl
        } else {
            s
        };
        if on_piece(line, t, tol) {
            out.push(add(p, scale(u, s)));
        }
    };
    if (perp - r).abs() <= tol {
        push(-b);
    } else if disc > 0.0 {
        let sq = crate::math::sqrt(disc);
        push(-b - sq);
        push(-b + sq);
    }
    out
}
fn circle_circle(ac: Point, ar: f64, bc: Point, br: f64, tol: f64) -> Vec<Point> {
    let d = dist(ac, bc);
    if d < tol || d > ar + br + tol || d < (ar - br).abs() - tol {
        return vec![];
    }
    let ex = scale(sub(bc, ac), 1.0 / d);
    if (d - (ar + br)).abs() <= tol || (d - (ar - br).abs()).abs() <= tol {
        let s = if (d - (ar + br)).abs() <= tol || ar > br {
            ar
        } else {
            -ar
        };
        return vec![add(ac, scale(ex, s))];
    }
    let x = (d * d + ar * ar - br * br) / (2.0 * d);
    let h2 = ar * ar - x * x;
    if h2 < 0.0 {
        return vec![];
    }
    let h = crate::math::sqrt(h2);
    let ey = v(-ex.y, ex.x);
    let base = add(ac, scale(ex, x));
    vec![add(base, scale(ey, h)), add(base, scale(ey, -h))]
}
pub fn intersect(a: &Curve, b: &Curve, tol: f64) -> Vec<Point> {
    match (a, b) {
        (Curve::Circle { c: ac, r: ar }, Curve::Circle { c: bc, r: br }) => {
            circle_circle(*ac, *ar, *bc, *br, tol)
        }
        (Curve::Circle { c, r }, _) => line_circle(b, *c, *r, tol),
        (_, Curve::Circle { c, r }) => line_circle(a, *c, *r, tol),
        _ => line_line(a, b, tol),
    }
}
pub fn closest_on_curve(p: Point, c: &Curve) -> Point {
    match c {
        Curve::Circle { c, r } => closest_on_circle(p, *c, *r),
        Curve::Segment { a, b } => closest_on_segment(p, *a, *b).point,
        Curve::Ray { o, d } => closest_on_ray(p, *o, *d).point,
    }
}
pub fn dist_to_curve(p: Point, c: &Curve) -> f64 {
    dist(p, closest_on_curve(p, c))
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Cluster<T> {
    pub p: Point,
    pub tags: Vec<T>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TaggedPoint<T> {
    pub p: Point,
    pub tag: T,
}
struct WeightedCluster<T> {
    p: Point,
    tags: Vec<T>,
    n: usize,
}

/// Buckets accelerate candidate lookup; the earliest matching cluster still wins.
pub struct PointClusters<T> {
    tol: f64,
    out: Vec<WeightedCluster<T>>,
    buckets: HashMap<(i64, i64), BTreeSet<usize>>,
    indexed: bool,
    last: Option<(Point, usize)>,
}
impl<T> PointClusters<T> {
    pub fn new(tol: f64) -> Self {
        Self {
            tol,
            out: Vec::new(),
            buckets: HashMap::new(),
            indexed: tol > 0.0 && tol.is_finite(),
            last: None,
        }
    }
    fn cell(&self, p: Point) -> (f64, f64) {
        ((p.x / self.tol).floor(), (p.y / self.tol).floor())
    }
    fn safe(x: f64) -> bool {
        x.is_finite() && x.abs() <= MAX_SAFE_INTEGER
    }
    pub fn add(&mut self, p: Point, tag: T) -> usize {
        self.add_impl(p, tag, || Ok(()))
            .expect("unchecked clustering has no cancellation source")
    }
    pub fn add_checked(&mut self, p: Point, tag: T, cancel: &AtomicBool) -> Result<usize, String> {
        self.add_impl(p, tag, || {
            if cancel.load(Ordering::Relaxed) {
                Err("cancelled".to_string())
            } else {
                Ok(())
            }
        })
    }
    /// Charges every scanned candidate, including the zero-tolerance fallback.
    pub fn add_with_work(
        &mut self,
        p: Point,
        tag: T,
        work: &mut GeometryWork<'_>,
    ) -> Result<usize, String> {
        self.add_impl(p, tag, || work.step())
    }
    fn add_impl(
        &mut self,
        p: Point,
        tag: T,
        mut check: impl FnMut() -> Result<(), String>,
    ) -> Result<usize, String> {
        check()?;
        let (x, y) = self.cell(p);
        if self.indexed && (!Self::safe(x) || !Self::safe(y)) {
            self.indexed = false;
            self.buckets.clear();
        }
        let mut index = None;
        if !self.indexed {
            for (i, c) in self.out.iter().enumerate() {
                check()?;
                if dist(c.p, p) <= self.tol {
                    index = Some(i);
                    break;
                }
            }
        } else if let Some((last, i)) = self.last.filter(|(last, i)| {
            last.x == p.x && last.y == p.y && dist(self.out[*i].p, p) <= self.tol
        }) {
            let _ = last;
            index = Some(i);
        } else {
            for dx in -1..=1 {
                for dy in -1..=1 {
                    if let Some(bucket) = self.buckets.get(&(x as i64 + dx, y as i64 + dy)) {
                        for i in bucket {
                            check()?;
                            if index.is_none_or(|old| *i < old)
                                && dist(self.out[*i].p, p) <= self.tol
                            {
                                index = Some(*i);
                            }
                        }
                    }
                }
            }
        }
        check()?;
        let index = if let Some(i) = index {
            let old = self.cell(self.out[i].p);
            let hit = &mut self.out[i];
            let n = hit.n as f64;
            hit.p = v(
                (hit.p.x * n + p.x) / (n + 1.0),
                (hit.p.y * n + p.y) / (n + 1.0),
            );
            let new = self.cell(self.out[i].p);
            if self.indexed && old != new {
                let key = (old.0 as i64, old.1 as i64);
                if let Some(bucket) = self.buckets.get_mut(&key) {
                    bucket.remove(&i);
                    if bucket.is_empty() {
                        self.buckets.remove(&key);
                    }
                }
                self.buckets
                    .entry((new.0 as i64, new.1 as i64))
                    .or_default()
                    .insert(i);
            }
            i
        } else {
            let i = self.out.len();
            self.out.push(WeightedCluster {
                p,
                tags: Vec::new(),
                n: 0,
            });
            if self.indexed {
                self.buckets
                    .entry((x as i64, y as i64))
                    .or_default()
                    .insert(i);
            }
            i
        };
        self.out[index].n += 1;
        self.out[index].tags.push(tag);
        self.last = Some((p, index));
        Ok(index)
    }
    pub fn values(&self) -> Vec<Cluster<T>>
    where
        T: Clone,
    {
        self.out
            .iter()
            .map(|c| Cluster {
                p: c.p,
                tags: c.tags.clone(),
            })
            .collect()
    }
    pub fn into_values(self) -> Vec<Cluster<T>> {
        self.out
            .into_iter()
            .map(|c| Cluster {
                p: c.p,
                tags: c.tags,
            })
            .collect()
    }
}
pub fn cluster_points<T: Clone>(items: &[TaggedPoint<T>], tol: f64) -> Vec<Cluster<T>> {
    let mut clusters = PointClusters::new(tol);
    for it in items {
        clusters.add(it.p, it.tag.clone());
    }
    clusters.into_values()
}
pub fn cluster_points_checked<T: Clone>(
    items: &[TaggedPoint<T>],
    tol: f64,
    cancel: &AtomicBool,
) -> Result<Vec<Cluster<T>>, String> {
    let mut clusters = PointClusters::new(tol);
    for it in items {
        clusters.add_checked(it.p, it.tag.clone(), cancel)?;
    }
    Ok(clusters.into_values())
}
pub fn cluster_points_with_work<T: Clone>(
    items: &[TaggedPoint<T>],
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<Cluster<T>>, String> {
    let mut clusters = PointClusters::new(tol);
    for it in items {
        clusters.add_with_work(it.p, it.tag.clone(), work)?;
    }
    Ok(clusters.into_values())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn collinear_contacts_keep_repeated_shared_endpoints() {
        let a = Curve::Segment {
            a: v(0.0, 0.0),
            b: v(1.0, 0.0),
        };
        let b = Curve::Segment {
            a: v(0.5, 0.0),
            b: v(1.0, 0.0),
        };
        assert_eq!(
            intersect(&a, &b, 1e-6),
            vec![v(1.0, 0.0), v(0.5, 0.0), v(1.0, 0.0)]
        );
    }
    #[test]
    fn centroid_motion_and_first_match_order_are_preserved() {
        let mut clusters = PointClusters::new(1.0);
        for (i, x) in [0.0, 1.8, 0.9, 1.1, 0.9].into_iter().enumerate() {
            clusters.add(v(x, 0.0), i);
        }
        let values = clusters.values();
        assert_eq!(values[0].tags, vec![0, 2, 3, 4]);
        assert_eq!(values[1].tags, vec![1]);
        assert_eq!(
            clusters.add_checked(v(2.0, 0.0), 5, &AtomicBool::new(true)),
            Err("cancelled".into())
        );
        assert_eq!(clusters.values(), values);
    }
    #[test]
    fn work_budget_covers_zero_tolerance_candidate_scans_atomically() {
        let mut clusters = PointClusters::new(0.0);
        for i in 0..16 {
            clusters.add(v(i as f64, 0.0), i);
        }
        let before = clusters.values();
        assert!(
            clusters
                .add_with_work(v(20.0, 0.0), 20, &mut GeometryWork::new(None, 0))
                .unwrap_err()
                .contains("budget")
        );
        assert_eq!(clusters.values(), before);
        // The insertion fits a per-point budget but exhausts candidate scanning.
        assert!(
            clusters
                .add_with_work(v(20.0, 0.0), 20, &mut GeometryWork::new(None, 5))
                .unwrap_err()
                .contains("budget")
        );
        assert_eq!(clusters.values(), before);
        clusters
            .add_with_work(v(20.0, 0.0), 20, &mut GeometryWork::new(None, 100))
            .unwrap();
        assert_eq!(clusters.values().len(), 17);
    }
    #[test]
    fn mid_scan_cancellation_leaves_ordered_clusters_unchanged() {
        let mut clusters = PointClusters::new(0.0);
        for i in 0..16 {
            clusters.add(v(i as f64, 0.0), i);
        }
        let before = clusters.values();
        let cancel = AtomicBool::new(false);
        let mut work = GeometryWork::new(Some(&cancel), 100);
        let mut checkpoints = 0;
        let result = clusters.add_impl(v(20.0, 0.0), 20, || {
            checkpoints += 1;
            if checkpoints == 4 {
                cancel.store(true, Ordering::Relaxed);
            }
            work.step()
        });
        assert!(result.unwrap_err().contains("cancelled"));
        assert_eq!(checkpoints, 4);
        assert_eq!(clusters.values(), before);
        assert!(
            clusters
                .add_with_work(v(20.0, 0.0), 20, &mut GeometryWork::new(Some(&cancel), 100))
                .unwrap_err()
                .contains("cancelled")
        );
        assert_eq!(clusters.values(), before);
    }
    #[test]
    fn zero_tolerance_degeneracy_matches_source_instead_of_panicking() {
        let c = Curve::Circle {
            c: v(0.0, 0.0),
            r: 1.0,
        };
        let out = intersect(&c, &c, 0.0);
        assert_eq!(out.len(), 1);
        assert!(out[0].x.is_nan() && out[0].y.is_nan());
    }
}
