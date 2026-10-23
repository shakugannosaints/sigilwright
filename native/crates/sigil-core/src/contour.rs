//! Physical ink identity, ported from `src/core/geometry/contour.ts`.
//! Transform roundoff identity is separate from gameplay contact tolerance.
use crate::{
    geometry::{Curve, Point, ShapeGeometry},
    math::{cross, dist, dot, len, sub},
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::{
    cmp::Ordering,
    sync::atomic::{AtomicBool, Ordering as AtomicOrdering},
};

pub const INK_EPS: f64 = 1e-6;
const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

pub(crate) fn number_cmp(a: f64, b: f64) -> Ordering {
    if a < b {
        Ordering::Less
    } else if a > b {
        Ordering::Greater
    } else {
        Ordering::Equal
    }
}
pub(crate) fn cell_key(x: f64, y: f64) -> (u64, u64) {
    (
        if x == 0.0 {
            0.0_f64.to_bits()
        } else {
            x.to_bits()
        },
        if y == 0.0 {
            0.0_f64.to_bits()
        } else {
            y.to_bits()
        },
    )
}
/// Checked callers get an explicit outcome rather than partial geometric facts.
pub struct GeometryWork<'a> {
    cancel: Option<&'a AtomicBool>,
    remaining: usize,
}
impl<'a> GeometryWork<'a> {
    pub fn new(cancel: Option<&'a AtomicBool>, budget: usize) -> Self {
        Self {
            cancel,
            remaining: budget,
        }
    }
    pub(crate) fn step(&mut self) -> Result<(), String> {
        if self.cancel.is_some_and(|c| c.load(AtomicOrdering::Relaxed)) {
            return Err("geometry cancelled".into());
        }
        if self.remaining == 0 {
            return Err("geometry operation budget exceeded".into());
        }
        self.remaining -= 1;
        Ok(())
    }
}

/// The minimal outline view shared by contour, straight and circular facts.
/// `nested` is the primitive registry's nested-body capability.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ShapeSource {
    pub id: String,
    pub geom: ShapeGeometry,
    #[serde(default)]
    pub nested: bool,
}

#[derive(Clone, Debug)]
pub struct Contour {
    pub curves: Vec<Curve>,
    pub bounds: [f64; 4],
}

pub fn contour(curves: &[Curve]) -> Contour {
    let mut bounds = [
        f64::INFINITY,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::NEG_INFINITY,
    ];
    let point = |bounds: &mut [f64; 4], p: Point| {
        bounds[0] = bounds[0].min(p.x);
        bounds[1] = bounds[1].min(p.y);
        bounds[2] = bounds[2].max(p.x);
        bounds[3] = bounds[3].max(p.y);
    };
    for curve in curves {
        match *curve {
            Curve::Ray { .. } => {
                bounds.fill(f64::NAN);
                break;
            }
            Curve::Circle { c, r } => {
                point(
                    &mut bounds,
                    Point {
                        x: c.x - r,
                        y: c.y - r,
                    },
                );
                point(
                    &mut bounds,
                    Point {
                        x: c.x + r,
                        y: c.y + r,
                    },
                );
            }
            Curve::Segment { a, b } => {
                point(&mut bounds, a);
                point(&mut bounds, b);
            }
        }
    }
    Contour {
        curves: curves.to_vec(),
        bounds,
    }
}

/// Full union coverage, including internal gaps and ray orientation.
pub fn covered(piece: &Curve, targets: &[Curve], tol: f64) -> bool {
    covered_checked(
        piece,
        targets,
        tol,
        &mut GeometryWork::new(None, usize::MAX),
    )
    .expect("unbounded geometry work")
}
pub fn covered_checked(
    piece: &Curve,
    targets: &[Curve],
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    work.step()?;
    if let Curve::Circle { c: pc, r: pr } = piece {
        for curve in targets {
            work.step()?;
            if matches!(curve,Curve::Circle{c,r} if dist(*pc,*c)+(pr-r).abs()<=tol) {
                return Ok(true);
            }
        }
        return Ok(false);
    }
    let (origin, delta, end) = match *piece {
        Curve::Segment { a, b } => (a, sub(b, a), len(sub(b, a))),
        Curve::Ray { o, d } => (o, d, f64::INFINITY),
        Curve::Circle { .. } => unreachable!(),
    };
    let length = len(delta);
    if length.partial_cmp(&0.0) != Some(Ordering::Greater) {
        return Ok(false);
    }
    let direction = Point {
        x: delta.x / length,
        y: delta.y / length,
    };
    let offset = |p| cross(sub(p, origin), direction).abs();
    let along = |p| dot(sub(p, origin), direction);
    let mut intervals = Vec::new();
    for curve in targets {
        work.step()?;
        match *curve {
            Curve::Segment { a, b } if offset(a) <= tol && offset(b) <= tol => {
                let (a, b) = (along(a), along(b));
                intervals.push((a.min(b), a.max(b)));
            }
            Curve::Ray { o, d } if offset(o) <= tol && len(d) > 0.0 => {
                let size = len(d);
                let d = Point {
                    x: d.x / size,
                    y: d.y / size,
                };
                if cross(direction, d).abs() <= 1e-12 {
                    intervals.push(if dot(direction, d) > 0.0 {
                        (along(o), f64::INFINITY)
                    } else {
                        (f64::NEG_INFINITY, along(o))
                    });
                }
            }
            _ => {}
        }
    }
    intervals.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut reach: f64 = 0.0;
    for (a, b) in intervals {
        work.step()?;
        if a > reach + tol {
            return Ok(false);
        }
        reach = reach.max(b);
        if reach >= end - tol {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn same_contour(a: &Contour, b: &Contour, tol: f64) -> bool {
    same_contour_checked(a, b, tol, &mut GeometryWork::new(None, usize::MAX))
        .expect("unbounded geometry work")
}
pub fn same_contour_checked(
    a: &Contour,
    b: &Contour,
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<bool, String> {
    work.step()?;
    if !tol.is_finite() || tol < 0.0 || a.curves.is_empty() || b.curves.is_empty() {
        return Ok(false);
    }
    if a.bounds
        .iter()
        .zip(b.bounds)
        .any(|(x, y)| x.is_finite() && y.is_finite() && (x - y).abs() > tol)
    {
        return Ok(false);
    }
    for c in &a.curves {
        if !covered_checked(c, &b.curves, tol, work)? {
            return Ok(false);
        }
    }
    for c in &b.curves {
        if !covered_checked(c, &a.curves, tol, work)? {
            return Ok(false);
        }
    }
    Ok(true)
}

#[derive(Default)]
pub struct ContourIndex {
    inks: Vec<Contour>,
    buckets: BTreeMap<(i64, i64), Vec<usize>>,
}
impl ContourIndex {
    pub fn new() -> Self {
        Self::default()
    }
    fn cell(ink: &Contour) -> Option<(i64, i64)> {
        let x = (ink.bounds[0] / INK_EPS).floor();
        let y = (ink.bounds[1] / INK_EPS).floor();
        (x.is_finite()
            && y.is_finite()
            && x.abs() <= MAX_SAFE_INTEGER
            && y.abs() <= MAX_SAFE_INTEGER)
            .then_some((x as i64, y as i64))
    }
    /// First insertion index matching complete ink identity.
    pub fn find(&self, ink: &Contour) -> Option<usize> {
        self.find_checked(ink, &mut GeometryWork::new(None, usize::MAX))
            .expect("unbounded geometry work")
    }
    pub fn find_checked(
        &self,
        ink: &Contour,
        work: &mut GeometryWork<'_>,
    ) -> Result<Option<usize>, String> {
        work.step()?;
        let Some((x, y)) = Self::cell(ink) else {
            for (i, value) in self.inks.iter().enumerate() {
                if same_contour_checked(value, ink, INK_EPS, work)? {
                    return Ok(Some(i));
                }
            }
            return Ok(None);
        };
        let mut candidates = Vec::new();
        for dx in -1..=1 {
            for dy in -1..=1 {
                if let Some(bucket) = self.buckets.get(&(x + dx, y + dy)) {
                    candidates.extend(bucket);
                }
            }
        }
        candidates.sort();
        for &i in candidates {
            if same_contour_checked(&self.inks[i], ink, INK_EPS, work)? {
                return Ok(Some(i));
            }
        }
        Ok(None)
    }
    pub fn add(&mut self, ink: Contour) {
        let index = self.inks.len();
        let cell = Self::cell(&ink);
        self.inks.push(ink);
        if let Some(cell) = cell {
            self.buckets.entry(cell).or_default().push(index);
        }
    }
    pub fn len(&self) -> usize {
        self.inks.len()
    }
    pub fn is_empty(&self) -> bool {
        self.inks.is_empty()
    }
}

pub fn distinct_ink<T: Clone>(items: &[T], ink: impl Fn(&T) -> Option<Contour>) -> Vec<T> {
    let mut known = ContourIndex::new();
    let mut result = Vec::new();
    for item in items {
        if let Some(value) = ink(item) {
            if known.find(&value).is_some() {
                continue;
            }
            known.add(value);
        }
        result.push(item.clone());
    }
    result
}
