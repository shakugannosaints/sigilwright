//! Geometry inspection for the first native slice. Gameplay settlement is a
//! separate capability: path counts and sampled bounds never imply rewards.
use crate::{
    document::SigilDoc,
    geometry::{Point, Polyline, build_scene},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::atomic::{AtomicBool, Ordering},
};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Bounds {
    pub min: Point,
    pub max: Point,
}

impl Bounds {
    pub fn width(self) -> f64 {
        self.max.x - self.min.x
    }
    pub fn height(self) -> f64 {
        self.max.y - self.min.y
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AnalysisStatus {
    GeometryOnly,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GeometryAnalysis {
    pub status: AnalysisStatus,
    /// Bounds of the display projection, including finite ray drawing length.
    pub bounds: Option<Bounds>,
    pub primitive_count: usize,
    pub polyline_count: usize,
    pub point_count: usize,
    pub expanded_depth: u8,
    pub economy_supported: bool,
    pub notes: Vec<String>,
}

/// Inspect an already-built scene without repeating geometry expansion.
pub fn analyze_scene(scene: &[Polyline]) -> GeometryAnalysis {
    let mut bounds: Option<Bounds> = None;
    let mut ids = BTreeSet::new();
    let mut point_count = 0;
    let mut expanded_depth = 0;
    for line in scene {
        ids.insert(&line.shape_id);
        expanded_depth = expanded_depth.max(line.depth);
        point_count += line.points.len();
        for p in &line.points {
            match &mut bounds {
                Some(b) => {
                    b.min.x = b.min.x.min(p.x);
                    b.min.y = b.min.y.min(p.y);
                    b.max.x = b.max.x.max(p.x);
                    b.max.y = b.max.y.max(p.y);
                }
                None => bounds = Some(Bounds { min: *p, max: *p }),
            }
        }
    }
    GeometryAnalysis { status: AnalysisStatus::GeometryOnly, bounds, primitive_count: ids.len(),
        polyline_count: scene.len(), point_count, expanded_depth, economy_supported: false,
        notes: vec!["Geometry inspection; economic rules and production settlement await parity validation.".into()] }
}

pub fn analyze(
    doc: &SigilDoc,
    library: &BTreeMap<String, SigilDoc>,
    depth: u8,
    cancel: &AtomicBool,
) -> Result<GeometryAnalysis, String> {
    let scene = build_scene(doc, library, depth, cancel)?;
    if cancel.load(Ordering::Relaxed) {
        return Err("cancelled".into());
    }
    let result = analyze_scene(&scene);
    if cancel.load(Ordering::Relaxed) {
        return Err("cancelled".into());
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::document::ShapeDef;

    #[test]
    fn geometry_summary_is_explicit_about_its_capability() {
        let doc = SigilDoc {
            shapes: vec![ShapeDef::new(
                1,
                "segment",
                BTreeMap::from([
                    ("x1".into(), -0.3),
                    ("y1".into(), 0.1),
                    ("x2".into(), 0.5),
                    ("y2".into(), -0.2),
                ]),
            )],
            next_seq: 2,
            ..Default::default()
        };
        let result = analyze(&doc, &BTreeMap::new(), 4, &AtomicBool::new(false)).unwrap();
        assert_eq!(result.status, AnalysisStatus::GeometryOnly);
        assert!(!result.economy_supported);
        assert_eq!(result.primitive_count, 1);
        assert_eq!(result.point_count, 2);
        assert_eq!(result.bounds.unwrap().min, Point::new(-0.3, -0.2));
    }

    #[test]
    fn empty_document_has_no_artificial_bounds() {
        let result = analyze_scene(&[]);
        assert_eq!(result.bounds, None);
        assert_eq!(result.point_count, 0);
    }
}
