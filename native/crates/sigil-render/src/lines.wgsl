struct Camera {
    viewport: vec2<f32>,
    pan: vec2<f32>,
    scale: f32,
    selected: u32,
    _padding: vec2<f32>,
    drag: vec2<f32>,
    _padding2: vec2<f32>,
};
@group(0) @binding(0) var<uniform> camera: Camera;

struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
    @location(1) edge: f32,
    @location(2) @interpolate(flat) half_width: f32,
};

@vertex
fn vs_main(
    @builtin(vertex_index) vertex: u32,
    @location(0) a: vec2<f32>,
    @location(1) b: vec2<f32>,
    @location(2) color: vec4<f32>,
    @location(3) width: f32,
    @location(4) shape_index: u32,
) -> VertexOut {
    let corners = array<vec2<f32>, 6>(
        vec2<f32>(0.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
    );
    let corner = corners[vertex];
    let selected = shape_index == camera.selected;
    let translation = select(vec2<f32>(0.0), camera.drag, selected);
    let start = camera.viewport * 0.5 + camera.pan + (a + translation) * camera.scale * vec2<f32>(1.0, -1.0);
    let end = camera.viewport * 0.5 + camera.pan + (b + translation) * camera.scale * vec2<f32>(1.0, -1.0);
    let delta = end - start;
    let direction = delta / max(length(delta), 0.000001);
    let normal = vec2<f32>(-direction.y, direction.x);
    let half_width = width * 0.5 + select(0.0, 0.5, selected);
    let edge = corner.y * (half_width + 1.0);
    let point = mix(start, end, corner.x) + normal * edge;
    var out: VertexOut;
    out.position = vec4<f32>(point / camera.viewport * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0), 0.0, 1.0);
    out.color = select(color, vec4<f32>(0.435, 0.89, 1.0, 1.0), selected);
    out.edge = edge;
    out.half_width = half_width;
    return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let coverage = 1.0 - smoothstep(in.half_width - 0.5, in.half_width + 0.5, abs(in.edge));
    return vec4<f32>(in.color.rgb, in.color.a * coverage);
}
