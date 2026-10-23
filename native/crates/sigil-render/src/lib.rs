//! Native two-dimensional stroke rendering. Geometry stays resident when the
//! camera moves; all gameplay geometry remains in `sigil-core` as f64 values.
use std::{
    collections::BTreeMap,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

use bytemuck::{Pod, Zeroable};
use egui::{Pos2, Rect, Vec2};
use egui_wgpu::{Callback, CallbackResources, CallbackTrait, RenderState, ScreenDescriptor, wgpu};
use sigil_core::geometry::{Point, Polyline};

/// Common display-domain bound. Imported authority data stays unmodified;
/// coordinates outside this domain are skipped by both drawing and picking.
pub const MAX_DISPLAY_COORDINATE: f64 = 1.0e12;
fn display_point(p: Point) -> bool {
    p.x.is_finite()
        && p.y.is_finite()
        && p.x.abs() <= MAX_DISPLAY_COORDINATE
        && p.y.abs() <= MAX_DISPLAY_COORDINATE
}
fn display_rect(rect: Rect) -> bool {
    rect.min.is_finite()
        && rect.max.is_finite()
        && rect.width().is_finite()
        && rect.height().is_finite()
        && rect.width() > 0.0
        && rect.height() > 0.0
}

#[derive(Clone, Copy, Debug)]
pub struct Camera {
    /// Logical pixels per world unit.
    pub scale: f32,
    pub pan: Vec2,
}
impl Default for Camera {
    fn default() -> Self {
        Self {
            scale: 220.0,
            pan: Vec2::ZERO,
        }
    }
}
impl Camera {
    fn valid(self) -> bool {
        self.scale.is_finite()
            && (24.0..=12_000.0).contains(&self.scale)
            && self.pan.is_finite()
            && self.pan.x.abs() <= 2.0e16
            && self.pan.y.abs() <= 2.0e16
    }
    pub fn world_to_screen(self, p: Point, rect: Rect) -> Pos2 {
        if !display_point(p) || !self.valid() || !display_rect(rect) {
            return Pos2::new(-1.0e20, -1.0e20);
        }
        rect.center() + self.pan + Vec2::new(p.x as f32, -p.y as f32) * self.scale
    }
    pub fn screen_to_world(self, p: Pos2, rect: Rect) -> Point {
        if !p.is_finite() || !self.valid() || !display_rect(rect) {
            return Point::default();
        }
        let v = (p - rect.center() - self.pan) / self.scale;
        Point {
            x: f64::from(v.x),
            y: -f64::from(v.y),
        }
    }
    pub fn zoom_at(&mut self, factor: f32, cursor: Pos2, rect: Rect) {
        if !self.valid() {
            *self = Self::default();
        }
        if !factor.is_finite() || factor <= 0.0 || !cursor.is_finite() || !display_rect(rect) {
            return;
        }
        let previous = *self;
        let before = self.screen_to_world(cursor, rect);
        self.scale = (self.scale * factor).clamp(24.0, 12_000.0);
        self.pan += cursor - self.world_to_screen(before, rect);
        if !self.valid() {
            *self = previous;
        }
    }
    pub fn fit(&mut self, scene: &[Polyline], rect: Rect) {
        if !self.valid() {
            *self = Self::default();
        }
        if !display_rect(rect) {
            return;
        }
        let mut lo = Point { x: -1.05, y: -1.05 };
        let mut hi = Point { x: 1.05, y: 1.05 };
        for p in scene
            .iter()
            .flat_map(|line| &line.points)
            .filter(|p| display_point(**p))
        {
            lo.x = lo.x.min(p.x);
            lo.y = lo.y.min(p.y);
            hi.x = hi.x.max(p.x);
            hi.y = hi.y.max(p.y);
        }
        let scale = ((f64::from(rect.width()) - 70.0).max(1.0) / (hi.x - lo.x))
            .min((f64::from(rect.height()) - 70.0).max(1.0) / (hi.y - lo.y))
            .clamp(24.0, 12_000.0) as f32;
        let candidate = Self {
            scale,
            pan: Vec2::new(-((hi.x + lo.x) * 0.5) as f32, ((hi.y + lo.y) * 0.5) as f32) * scale,
        };
        if candidate.valid() {
            *self = candidate;
        }
    }
}

#[derive(Default)]
pub struct RenderStats {
    pub geometry_uploads: AtomicU64,
    pub segments: AtomicU64,
    pub uploaded_bytes: AtomicU64,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Segment {
    a: [f32; 2],
    b: [f32; 2],
    color: [f32; 4],
    width: f32,
    shape_index: u32,
}
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Uniform {
    viewport: [f32; 2],
    pan: [f32; 2],
    scale: f32,
    selected: u32,
    padding: [f32; 2],
    drag: [f32; 2],
    padding2: [f32; 2],
}

struct Resources {
    pipeline: wgpu::RenderPipeline,
    uniform: wgpu::Buffer,
    binding: wgpu::BindGroup,
    segments: wgpu::Buffer,
    capacity: usize,
    count: u32,
    scene: Option<Arc<Vec<Polyline>>>,
    shape_indices: BTreeMap<String, u32>,
    last_uniform: Option<Uniform>,
}

/// Install once for the single main canvas. Subsequent callbacks share its buffers.
pub fn install(state: &RenderState) -> Arc<RenderStats> {
    let device = &state.device;
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("Sigilwright 2D strokes"),
        source: wgpu::ShaderSource::Wgsl(include_str!("lines.wgsl").into()),
    });
    let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("Sigilwright camera"),
        entries: &[wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::VERTEX,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: std::num::NonZeroU64::new(std::mem::size_of::<Uniform>() as u64),
            },
            count: None,
        }],
    });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("Sigilwright 2D layout"),
        bind_group_layouts: &[&layout],
        push_constant_ranges: &[],
    });
    let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("Sigilwright 2D pipeline"), layout: Some(&pipeline_layout),
        vertex: wgpu::VertexState { module: &shader, entry_point: Some("vs_main"),
            buffers: &[wgpu::VertexBufferLayout { array_stride: std::mem::size_of::<Segment>() as u64,
                step_mode: wgpu::VertexStepMode::Instance,
                attributes: &wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x2, 2 => Float32x4, 3 => Float32, 4 => Uint32] }],
            compilation_options: Default::default() },
        fragment: Some(wgpu::FragmentState { module: &shader, entry_point: Some("fs_main"),
            targets: &[Some(wgpu::ColorTargetState { format: state.target_format,
                blend: Some(wgpu::BlendState::ALPHA_BLENDING), write_mask: wgpu::ColorWrites::ALL })],
            compilation_options: Default::default() }),
        primitive: Default::default(), depth_stencil: None, multisample: Default::default(), multiview: None, cache: None,
    });
    let uniform = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("Sigilwright camera uniform"),
        size: std::mem::size_of::<Uniform>() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let binding = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("Sigilwright camera binding"),
        layout: &layout,
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: uniform.as_entire_binding(),
        }],
    });
    let segments = create_segment_buffer(device, 1024);
    let stats = Arc::new(RenderStats::default());
    let mut renderer = state.renderer.write();
    renderer.callback_resources.insert(Resources {
        pipeline,
        uniform,
        binding,
        segments,
        capacity: 1024,
        count: 0,
        scene: None,
        shape_indices: BTreeMap::new(),
        last_uniform: None,
    });
    stats
}

fn create_segment_buffer(device: &wgpu::Device, capacity: usize) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("Sigilwright persistent strokes"),
        size: (capacity * std::mem::size_of::<Segment>()) as u64,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

pub fn paint(
    ui: &egui::Ui,
    rect: Rect,
    scene: Arc<Vec<Polyline>>,
    camera: Camera,
    selected: Option<String>,
    drag: Vec2,
    stats: Arc<RenderStats>,
) {
    ui.painter().add(Callback::new_paint_callback(
        rect,
        CanvasCallback {
            scene,
            camera,
            selected,
            drag,
            stats,
            viewport: rect.size(),
        },
    ));
}

struct CanvasCallback {
    scene: Arc<Vec<Polyline>>,
    camera: Camera,
    selected: Option<String>,
    drag: Vec2,
    stats: Arc<RenderStats>,
    viewport: Vec2,
}
impl CallbackTrait for CanvasCallback {
    fn prepare(
        &self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        _screen: &ScreenDescriptor,
        _encoder: &mut wgpu::CommandEncoder,
        resources: &mut CallbackResources,
    ) -> Vec<wgpu::CommandBuffer> {
        let Some(r) = resources.get_mut::<Resources>() else {
            return Vec::new();
        };
        if r.scene
            .as_ref()
            .is_none_or(|scene| !Arc::ptr_eq(scene, &self.scene))
        {
            r.shape_indices.clear();
            let mut segments = Vec::new();
            for line in self.scene.iter() {
                let host_id = line.shape_id.split('/').next().unwrap_or(&line.shape_id);
                let next = r.shape_indices.len() as u32;
                let index = *r.shape_indices.entry(host_id.to_owned()).or_insert(next);
                let alpha = 0.82_f32.powi(i32::from(line.depth));
                let color = [232.0 / 255.0, 196.0 / 255.0, 122.0 / 255.0, alpha];
                for pair in line.points.windows(2) {
                    push_segment(&mut segments, pair[0], pair[1], color, index);
                }
                if line.closed && line.points.len() > 2 {
                    push_segment(
                        &mut segments,
                        *line.points.last().unwrap(),
                        line.points[0],
                        color,
                        index,
                    );
                }
            }
            if segments.len() > r.capacity {
                r.capacity = segments.len().next_power_of_two();
                r.segments = create_segment_buffer(device, r.capacity);
            }
            if !segments.is_empty() {
                queue.write_buffer(&r.segments, 0, bytemuck::cast_slice(&segments));
            }
            r.count = segments.len() as u32;
            r.scene = Some(self.scene.clone());
            self.stats.geometry_uploads.fetch_add(1, Ordering::Relaxed);
            self.stats
                .segments
                .store(segments.len() as u64, Ordering::Relaxed);
            self.stats.uploaded_bytes.fetch_add(
                (segments.len() * std::mem::size_of::<Segment>()) as u64,
                Ordering::Relaxed,
            );
        }
        let selected_index = self
            .selected
            .as_ref()
            .and_then(|id| {
                let id = id.replace('~', "~0").replace('/', "~1");
                r.shape_indices.get(&id).copied()
            })
            .unwrap_or(u32::MAX);
        let uniform = Uniform {
            viewport: [self.viewport.x.max(1.0), self.viewport.y.max(1.0)],
            pan: self.camera.pan.into(),
            scale: self.camera.scale,
            selected: selected_index,
            padding: [0.0; 2],
            drag: self.drag.into(),
            padding2: [0.0; 2],
        };
        if r.last_uniform
            .as_ref()
            .is_none_or(|old| bytemuck::bytes_of(old) != bytemuck::bytes_of(&uniform))
        {
            queue.write_buffer(&r.uniform, 0, bytemuck::bytes_of(&uniform));
            r.last_uniform = Some(uniform);
        }
        Vec::new()
    }
    fn paint(
        &self,
        _info: egui::PaintCallbackInfo,
        pass: &mut wgpu::RenderPass<'static>,
        resources: &CallbackResources,
    ) {
        if let Some(r) = resources.get::<Resources>() {
            pass.set_pipeline(&r.pipeline);
            pass.set_bind_group(0, &r.binding, &[]);
            pass.set_vertex_buffer(0, r.segments.slice(..));
            pass.draw(0..6, 0..r.count);
        }
    }
}

fn push_segment(out: &mut Vec<Segment>, a: Point, b: Point, color: [f32; 4], shape_index: u32) {
    if !display_point(a) || !display_point(b) || (a.x - b.x).hypot(a.y - b.y) < 1e-12 {
        return;
    }
    out.push(Segment {
        a: [a.x as f32, a.y as f32],
        b: [b.x as f32, b.y as f32],
        color,
        width: 1.3,
        shape_index,
    });
}

/// Hit testing is presentation-only and uses the same stroke order as drawing.
pub fn hit_test(
    scene: &[Polyline],
    camera: Camera,
    rect: Rect,
    at: Pos2,
    tolerance: f32,
) -> Option<String> {
    if !camera.valid()
        || !display_rect(rect)
        || !at.is_finite()
        || !tolerance.is_finite()
        || tolerance < 0.0
    {
        return None;
    }
    for line in scene.iter().rev() {
        let distance = |a: Point, b: Point| {
            if !display_point(a) || !display_point(b) {
                return f32::INFINITY;
            }
            let a = camera.world_to_screen(a, rect);
            let b = camera.world_to_screen(b, rect);
            let ab = b - a;
            let t = ((at - a).dot(ab) / ab.length_sq().max(f32::EPSILON)).clamp(0.0, 1.0);
            at.distance(a + ab * t)
        };
        if line
            .points
            .windows(2)
            .any(|p| distance(p[0], p[1]) <= tolerance)
            || (line.closed
                && line.points.len() > 2
                && distance(*line.points.last().unwrap(), line.points[0]) <= tolerance)
        {
            return Some(line.shape_id.clone());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn enormous_finite_imports_use_the_same_display_bounds_everywhere() {
        let rect = Rect::from_min_size(Pos2::ZERO, Vec2::splat(600.0));
        let enormous = Point {
            x: 1.0e300,
            y: -1.0e300,
        };
        let scene = vec![Polyline {
            points: vec![enormous, Point::default()],
            closed: false,
            shape_id: "huge".into(),
            depth: 0,
        }];
        let mut expected = Camera::default();
        expected.fit(&[], rect);
        let mut camera = Camera::default();
        camera.fit(&scene, rect);
        assert!(camera.valid());
        assert_eq!(camera.scale, expected.scale);
        assert_eq!(camera.pan, expected.pan);
        assert!(camera.world_to_screen(enormous, rect).is_finite());
        assert!(!rect.contains(camera.world_to_screen(enormous, rect)));
        assert_eq!(hit_test(&scene, camera, rect, rect.center(), 6.0), None);
        let mut segments = Vec::new();
        push_segment(&mut segments, enormous, Point::default(), [1.0; 4], 0);
        assert!(segments.is_empty());
        camera.zoom_at(f32::INFINITY, rect.center(), rect);
        assert!(camera.valid());
        let before = camera;
        camera.fit(
            &scene,
            Rect::from_min_max(Pos2::new(-f32::MAX, 0.0), Pos2::new(f32::MAX, 600.0)),
        );
        assert_eq!(camera.scale, before.scale);
        assert_eq!(camera.pan, before.pan);
    }
    #[test]
    fn cursor_zoom_preserves_world_position() {
        let rect = Rect::from_min_size(Pos2::new(70.0, 45.0), Vec2::new(800.0, 600.0));
        let at = Pos2::new(274.0, 352.0);
        let mut camera = Camera::default();
        let before = camera.screen_to_world(at, rect);
        camera.zoom_at(1.9, at, rect);
        let after = camera.screen_to_world(at, rect);
        assert!((before.x - after.x).abs() < 1e-6 && (before.y - after.y).abs() < 1e-6);
    }
    #[test]
    fn hit_test_picks_last_drawn_shape_and_closing_edge() {
        let rect = Rect::from_min_size(Pos2::ZERO, Vec2::splat(600.0));
        let camera = Camera::default();
        let scene = vec![Polyline {
            points: vec![
                Point { x: 0.0, y: 0.0 },
                Point { x: 1.0, y: 0.0 },
                Point { x: 1.0, y: 1.0 },
            ],
            closed: true,
            shape_id: "triangle".into(),
            depth: 0,
        }];
        let at = camera.world_to_screen(Point { x: 0.5, y: 0.5 }, rect);
        assert_eq!(
            hit_test(&scene, camera, rect, at, 4.0),
            Some("triangle".into())
        );
    }
}
