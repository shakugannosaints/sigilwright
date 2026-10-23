//! Complete polygon boundary facts from geometry/facts.ts.
//! Convex vertices alone never prove an outline: full contour coverage is checked.
use crate::{
    contour::{GeometryWork, INK_EPS, contour, same_contour_checked},
    geometry::{Curve, Point, ShapeGeometry},
    math::*,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CircleFacts {
    pub c: Point,
    pub r: f64,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RegularPolygon {
    pub n: usize,
    pub rot: f64,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TriangleAxis {
    #[serde(rename = "A", alias = "a")]
    pub a: Point,
    #[serde(rename = "M", alias = "m")]
    pub m: Point,
    pub rot: f64,
    pub h: f64,
    pub w: f64,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PolygonFacts {
    pub vertices: Vec<Point>,
    pub centroid: Point,
    pub circum: Option<CircleFacts>,
    pub regular: Option<RegularPolygon>,
    pub axes: Vec<TriangleAxis>,
}

fn number_cmp(a: f64, b: f64) -> std::cmp::Ordering {
    if a < b {
        std::cmp::Ordering::Less
    } else if a > b {
        std::cmp::Ordering::Greater
    } else {
        std::cmp::Ordering::Equal
    }
}
fn point_cmp(a: &Point, b: &Point) -> std::cmp::Ordering {
    number_cmp(a.x, b.x).then_with(|| number_cmp(a.y, b.y))
}
fn within(value: f64, tolerance: f64) -> bool {
    value <= tolerance
}

pub fn polygon_facts(g: &ShapeGeometry, tol: f64) -> Option<PolygonFacts> {
    polygon_facts_from_boundary(&g.vertices, &g.curves, tol)
}
pub fn polygon_facts_from_boundary(
    vertices: &[Point],
    curves: &[Curve],
    tol: f64,
) -> Option<PolygonFacts> {
    polygon_facts_from_boundary_checked(
        vertices,
        curves,
        tol,
        &mut GeometryWork::new(None, usize::MAX),
    )
    .expect("unchecked facts have no work limit")
}
pub fn polygon_facts_checked(
    g: &ShapeGeometry,
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<Option<PolygonFacts>, String> {
    polygon_facts_from_boundary_checked(&g.vertices, &g.curves, tol, work)
}
pub fn polygon_facts_from_boundary_checked(
    vertices: &[Point],
    curves: &[Curve],
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<Option<PolygonFacts>, String> {
    work.step()?;
    if vertices.len() < 3 || !vertices.iter().all(|v| v.x.is_finite() && v.y.is_finite()) {
        return Ok(None);
    }
    let mut sorted = vertices.to_vec();
    sorted.sort_by(point_cmp);
    work.step()?;
    // JS filter compares the previous sorted input, rather than the last retained point.
    let mut points = Vec::new();
    for (i, p) in sorted.iter().enumerate() {
        work.step()?;
        if i == 0 || dist(*p, sorted[i - 1]) > INK_EPS {
            points.push(*p);
        }
    }
    let turn = |a: Point, b: Point, c: Point| (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    let chain = |points: &[Point], work: &mut GeometryWork<'_>| -> Result<Vec<Point>, String> {
        let mut result: Vec<Point> = Vec::new();
        for p in points {
            work.step()?;
            while result.len() > 1
                && turn(result[result.len() - 2], result[result.len() - 1], *p) <= 1e-12
            {
                work.step()?;
                result.pop();
            }
            result.push(*p);
        }
        result.pop();
        Ok(result)
    };
    let mut vs = chain(&points, work)?;
    points.reverse();
    vs.extend(chain(&points, work)?);
    let n = vs.len();
    if n < 3 {
        return Ok(None);
    }
    let edges: Vec<Curve> = (0..n)
        .map(|i| Curve::Segment {
            a: vs[i],
            b: vs[(i + 1) % n],
        })
        .collect();
    if !same_contour_checked(&contour(curves), &contour(&edges), INK_EPS, work)? {
        return Ok(None);
    }
    let centroid = v(
        vs.iter().fold(0.0, |s, v| s + v.x) / n as f64,
        vs.iter().fold(0.0, |s, v| s + v.y) / n as f64,
    );
    let (a, b, c) = (vs[0], vs[1], vs[2]);
    let (u, w) = (sub(b, a), sub(c, a));
    let determinant = 2.0 * (u.x * w.y - u.y * w.x);
    if determinant.abs() <= 1e-12 {
        return Ok(None);
    }
    let uu = u.x * u.x + u.y * u.y;
    let vv = w.x * w.x + w.y * w.y;
    let center = v(
        a.x + (uu * w.y - vv * u.y) / determinant,
        a.y + (u.x * vv - w.x * uu) / determinant,
    );
    let radius = dist(center, a);
    let mut cyclic = true;
    for p in &vs {
        work.step()?;
        if !near(dist(*p, center), radius, tol) {
            cyclic = false;
            break;
        }
    }
    let circum = if cyclic {
        Some(CircleFacts {
            c: center,
            r: radius,
        })
    } else {
        None
    };
    let mut angles: Vec<f64> = vs
        .iter()
        .map(|p| mod_angle(angle_of(sub(*p, centroid)), TAU))
        .collect();
    angles.sort_by(|a, b| number_cmp(*a, *b));
    let r = dist(vs[0], centroid);
    let mut regular = r > tol;
    if regular {
        for p in &vs {
            work.step()?;
            if !near(dist(*p, centroid), r, tol) {
                regular = false;
                break;
            }
        }
    }
    if regular {
        for (i, a) in angles.iter().enumerate() {
            work.step()?;
            let next = if i + 1 < n {
                angles[i + 1]
            } else {
                angles[0] + TAU
            };
            if !within((next - a - TAU / n as f64).abs() * r, tol) {
                regular = false;
                break;
            }
        }
    }
    let regular = if regular {
        Some(RegularPolygon {
            n,
            rot: mod_angle(angles[0], TAU / n as f64),
        })
    } else {
        None
    };
    let mut axes = Vec::new();
    if n == 3 {
        for i in 0..3 {
            work.step()?;
            let (a, b, c) = (vs[i], vs[(i + 1) % 3], vs[(i + 2) % 3]);
            if (dist(a, b) - dist(a, c)).abs() > tol {
                continue;
            }
            let m = v((b.x + c.x) / 2.0, (b.y + c.y) / 2.0);
            axes.push(TriangleAxis {
                a,
                m,
                rot: angle_of(sub(m, a)),
                h: dist(a, m),
                w: dist(b, c) / 2.0,
            });
        }
    }
    Ok(Some(PolygonFacts {
        vertices: vs,
        centroid,
        circum,
        regular,
        axes,
    }))
}

pub fn core_polygon_facts(
    vertices: &[Point],
    edges: &[[Point; 2]],
    tol: f64,
) -> Option<PolygonFacts> {
    let curves: Vec<_> = edges
        .iter()
        .map(|e| Curve::Segment { a: e[0], b: e[1] })
        .collect();
    polygon_facts_from_boundary(vertices, &curves, tol)
}
pub fn is_polygon_incircle(polygon: &PolygonFacts, circle: &CircleFacts, tol: f64) -> bool {
    if !in_convex_polygon(circle.c, &polygon.vertices, tol) {
        return false;
    }
    polygon.vertices.iter().enumerate().all(|(i, a)| {
        let q = closest_on_segment(
            circle.c,
            *a,
            polygon.vertices[(i + 1) % polygon.vertices.len()],
        );
        q.t > 1e-6 && q.t < 1.0 - 1e-6 && (dist(q.point, circle.c) - circle.r).abs() <= tol
    })
}
pub fn regular_polygon_kind(n: usize) -> Option<&'static str> {
    match n {
        3 => Some("tri"),
        4 => Some("square"),
        5 => Some("pent"),
        6 => Some("hex"),
        _ => None,
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PolygonSource {
    pub id: String,
    pub geom: ShapeGeometry,
    #[serde(default, alias = "sourceIds")]
    pub source_ids: Option<Vec<String>>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HexagramPair {
    pub ids: Vec<String>,
    pub regions: Vec<Vec<Point>>,
    pub center: Point,
    pub radius: f64,
}
pub fn hexagram_pairs(shapes: &[PolygonSource], tol: f64) -> Vec<HexagramPair> {
    hexagram_pairs_checked(shapes, tol, &mut GeometryWork::new(None, usize::MAX))
        .expect("unchecked facts have no work limit")
}
pub fn hexagram_pairs_checked(
    shapes: &[PolygonSource],
    tol: f64,
    work: &mut GeometryWork<'_>,
) -> Result<Vec<HexagramPair>, String> {
    let mut triangles = Vec::new();
    for s in shapes {
        work.step()?;
        if let Some(p) = polygon_facts_checked(&s.geom, tol, work)?
            && p.regular.as_ref().is_some_and(|r| r.n == 3)
            && p.circum.is_some()
        {
            triangles.push((s, p));
        }
    }
    let mut pairs = Vec::new();
    for i in 0..triangles.len() {
        for j in i + 1..triangles.len() {
            work.step()?;
            let (a, ap) = &triangles[i];
            let (b, bp) = &triangles[j];
            let c = ap.centroid;
            if !near_v(c, bp.centroid, tol) {
                continue;
            }
            if !ap.vertices.iter().all(|p| {
                bp.vertices
                    .iter()
                    .any(|w| near_v(*w, v(2.0 * c.x - p.x, 2.0 * c.y - p.y), tol))
            }) {
                continue;
            }
            let ids = a
                .source_ids
                .clone()
                .unwrap_or_else(|| vec![a.id.clone()])
                .into_iter()
                .chain(b.source_ids.clone().unwrap_or_else(|| vec![b.id.clone()]))
                .collect();
            pairs.push(HexagramPair {
                ids,
                regions: vec![ap.vertices.clone(), bp.vertices.clone()],
                center: c,
                radius: ap.circum.as_ref().unwrap().r,
            });
        }
    }
    Ok(pairs)
}

/// Stable source-compatible ordering key; geometry identity uses full contours.
pub fn core_geometry_key(
    center: Point,
    vertices: &[Point],
    element: &str,
    kind: &str,
    rule: &str,
) -> String {
    let mut vertices = vertices.to_vec();
    vertices.sort_by(point_cmp);
    let points: Vec<_> = vertices.iter().map(|p| [p.x, p.y]).collect();
    crate::ordering::json_stringify(&serde_json::json!([
        center.x, center.y, points, element, kind, rule
    ]))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vertex_cloud_and_gapped_edges_do_not_prove_a_polygon() {
        let vs = [v(0.0, 0.0), v(1.0, 0.0), v(0.0, 1.0)];
        assert!(polygon_facts_from_boundary(&vs, &[], INK_EPS).is_none());
        let curves = [
            Curve::Segment { a: vs[0], b: vs[1] },
            Curve::Segment { a: vs[1], b: vs[2] },
        ];
        assert!(polygon_facts_from_boundary(&vs, &curves, INK_EPS).is_none());
    }
    #[test]
    fn source_key_number_cutoffs_and_negative_zero() {
        assert_eq!(
            core_geometry_key(
                v(-0.0, 0.0),
                &[v(1e-7, 1e21)],
                "fire",
                "polygon",
                "core.tri"
            ),
            "[0,0,[[1e-7,1e+21]],\"fire\",\"polygon\",\"core.tri\"]"
        );
    }
}
