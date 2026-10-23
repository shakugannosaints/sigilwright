#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

use eframe::egui::{self, Color32, FontFamily, FontId, Pos2, Rect, RichText, Sense, Stroke, Vec2};
use sigil_core::{
    document::{ShapeDef, SigilDoc},
    geometry::Point,
};
use sigil_render::{Camera, RenderStats};
use sigil_runtime::{GameCommand, Runtime, RuntimeEvent, ViewSnapshot};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::PathBuf,
    sync::{Arc, atomic::Ordering},
    time::{Duration, Instant},
};

const GOLD: Color32 = Color32::from_rgb(232, 196, 122);
const LEY: Color32 = Color32::from_rgb(111, 227, 255);
const BG: Color32 = Color32::from_rgb(11, 14, 26);
const PANEL: Color32 = Color32::from_rgb(15, 19, 36);
const MUTED: Color32 = Color32::from_rgb(154, 153, 155);

#[derive(Default)]
struct Options {
    data_dir: PathBuf,
    import: Option<PathBuf>,
    smoke_frames: Option<u64>,
    capture: Option<PathBuf>,
}
impl Options {
    fn parse() -> Result<Self, String> {
        let mut out = Self {
            data_dir: default_data_dir(),
            ..Self::default()
        };
        let mut args = std::env::args().skip(1);
        while let Some(arg) = args.next() {
            match arg.as_str() {
                "--data-dir" => {
                    out.data_dir = args.next().ok_or("--data-dir requires a directory")?.into()
                }
                "--import" => {
                    out.import = Some(args.next().ok_or("--import requires a file")?.into())
                }
                "--smoke-frames" => {
                    out.smoke_frames = Some(
                        args.next()
                            .ok_or("--smoke-frames requires an integer")?
                            .parse::<u64>()
                            .map_err(|_| "invalid --smoke-frames")?
                            .max(3),
                    )
                }
                "--capture" => {
                    out.capture = Some(args.next().ok_or("--capture requires a PNG path")?.into())
                }
                "--help" | "-h" => {
                    println!(
                        "Sigilwright Native\n  --data-dir DIRECTORY\n  --import FILE\n  --smoke-frames COUNT\n  --capture FILE.png\nWGPU_BACKEND=dx12 or vulkan selects the native graphics backend."
                    );
                    std::process::exit(0);
                }
                _ => return Err(format!("unknown option {arg}")),
            }
        }
        Ok(out)
    }
}
fn default_data_dir() -> PathBuf {
    let executable = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()));
    if let Some(path) = executable.filter(|p| p.join("portable.txt").exists()) {
        return path.join("data");
    }
    if let Some(path) = std::env::var_os("LOCALAPPDATA") {
        return PathBuf::from(path).join("Sigilwright");
    }
    std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::var_os("HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|| PathBuf::from("."))
                .join(".local/share")
        })
        .join("sigilwright")
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let options = Options::parse().map_err(std::io::Error::other)?;
    let runtime = Runtime::spawn(&options.data_dir).map_err(std::io::Error::other)?;
    if let Some(path) = &options.import {
        runtime
            .dispatch(GameCommand::ImportFile(path.clone()))
            .map_err(std::io::Error::other)?;
    }
    let native_options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("Sigilwright · 原生工坊")
            .with_inner_size([1360.0, 900.0])
            .with_min_inner_size([920.0, 640.0]),
        renderer: eframe::Renderer::Wgpu,
        centered: true,
        multisampling: 0,
        ..Default::default()
    };
    eframe::run_native(
        "Sigilwright Native",
        native_options,
        Box::new(move |cc| Ok(Box::new(Desktop::new(cc, runtime, options)?))),
    )?;
    Ok(())
}

#[derive(Clone, Copy, PartialEq)]
enum Section {
    Workbench,
    Library,
    Migration,
}
#[derive(Clone, Copy, PartialEq)]
enum Tool {
    Select,
    Circle,
    Triangle,
    Square,
    Hexagon,
    Star,
    Segment,
}
impl Tool {
    fn name(self) -> &'static str {
        match self {
            Self::Select => "选择",
            Self::Circle => "圆",
            Self::Triangle => "三角形",
            Self::Square => "正方形",
            Self::Hexagon => "六边形",
            Self::Star => "星形",
            Self::Segment => "线段",
        }
    }
    fn prim(self) -> &'static str {
        match self {
            Self::Select => "",
            Self::Circle => "circle",
            Self::Triangle => "tri",
            Self::Square => "square",
            Self::Hexagon => "hex",
            Self::Star => "star",
            Self::Segment => "segment",
        }
    }
}

struct DragEdit {
    document: SigilDoc,
    shape_id: String,
    start: Pos2,
    delta: Vec2,
}
struct Desktop {
    runtime: Runtime,
    options: Options,
    stats: Arc<RenderStats>,
    camera: Camera,
    section: Section,
    tool: Tool,
    selected: Option<String>,
    drag: Option<DragEdit>,
    import_open: bool,
    import_text: String,
    import_path: String,
    error: Option<String>,
    notice: String,
    search: String,
    first_fit: bool,
    frames: u64,
    capture_requested: bool,
    capture_started: Option<Instant>,
    close_after_save: bool,
    close_requested_at: Option<Instant>,
    backend_name: String,
    last_session: u64,
    last_frame: Instant,
    frame_ms: f32,
}

impl Desktop {
    fn new(
        cc: &eframe::CreationContext<'_>,
        runtime: Runtime,
        options: Options,
    ) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        configure_theme(&cc.egui_ctx);
        let state = cc
            .wgpu_render_state
            .as_ref()
            .ok_or("wgpu renderer unavailable")?;
        let stats = sigil_render::install(state);
        let info = state.adapter.get_info();
        Ok(Self {
            runtime,
            options,
            stats,
            camera: Camera::default(),
            section: Section::Workbench,
            tool: Tool::Select,
            selected: None,
            drag: None,
            import_open: false,
            import_text: String::new(),
            import_path: String::new(),
            error: None,
            notice: "原生工坊已就绪".into(),
            search: String::new(),
            first_fit: true,
            frames: 0,
            capture_requested: false,
            capture_started: None,
            close_after_save: false,
            close_requested_at: None,
            backend_name: format!("{:?} · {}", info.backend, info.name),
            last_session: 0,
            last_frame: Instant::now(),
            frame_ms: 0.0,
        })
    }
    fn send(&mut self, command: GameCommand) {
        if let Err(error) = self.runtime.dispatch(command) {
            self.error = Some(error);
        }
    }
    fn replace(&mut self, document: SigilDoc) {
        self.send(GameCommand::ReplaceDocument(document));
    }
    fn save(&mut self) {
        self.send(GameCommand::Save);
    }
    fn add_shape(&mut self, snapshot: &ViewSnapshot, at: Point) {
        let mut document = (*snapshot.document).clone();
        let seq = document.next_seq;
        let radius = 0.28;
        let mut params = BTreeMap::new();
        if self.tool == Tool::Segment {
            params.extend([
                ("x1".into(), at.x - radius),
                ("y1".into(), at.y),
                ("x2".into(), at.x + radius),
                ("y2".into(), at.y),
            ]);
        } else {
            params.extend([("cx".into(), at.x), ("cy".into(), at.y)]);
            if self.tool == Tool::Circle {
                params.insert("r".into(), radius);
            } else {
                params.extend([
                    ("R".into(), radius),
                    ("rot".into(), std::f64::consts::FRAC_PI_2),
                ]);
                if self.tool == Tool::Star {
                    params.extend([("n".into(), 5.0), ("k".into(), 2.0)]);
                }
            }
        }
        let mut shape = ShapeDef::new(seq, self.tool.prim(), params);
        shape.id = format!("native-{seq}");
        self.selected = Some(shape.id.clone());
        document.next_seq += 1;
        document.shapes.push(shape);
        self.replace(document);
    }
    fn delete_selected(&mut self, snapshot: &ViewSnapshot) {
        if let Some(selected) = self.selected.take() {
            let mut document = (*snapshot.document).clone();
            let removed = remove_shape_and_dependents(&mut document, &selected);
            self.notice = format!("已删除 {removed} 个图形；Ctrl+Z 撤销");
            self.replace(document);
        }
    }
    fn keyboard(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        if ctx.wants_keyboard_input() || self.import_open {
            return;
        }
        if ctx.input_mut(|i| i.consume_key(egui::Modifiers::COMMAND, egui::Key::S)) {
            self.save();
        }
        if ctx.input_mut(|i| i.consume_key(egui::Modifiers::COMMAND, egui::Key::O)) {
            self.import_open = true;
        }
        if ctx.input_mut(|i| {
            i.consume_key(
                egui::Modifiers::COMMAND | egui::Modifiers::SHIFT,
                egui::Key::Z,
            )
        }) {
            self.send(GameCommand::Redo);
        } else if ctx.input_mut(|i| i.consume_key(egui::Modifiers::COMMAND, egui::Key::Z)) {
            self.send(GameCommand::Undo);
        }
        if ctx.input_mut(|i| i.consume_key(egui::Modifiers::COMMAND, egui::Key::Y)) {
            self.send(GameCommand::Redo);
        }
        if ctx.input(|i| i.key_pressed(egui::Key::Delete) || i.key_pressed(egui::Key::Backspace)) {
            self.delete_selected(snapshot);
        }
        if ctx.input(|i| i.key_pressed(egui::Key::Escape)) {
            self.tool = Tool::Select;
            self.selected = None;
            self.drag = None;
        }
        for (key, tool) in [
            (egui::Key::V, Tool::Select),
            (egui::Key::C, Tool::Circle),
            (egui::Key::T, Tool::Triangle),
            (egui::Key::Q, Tool::Square),
            (egui::Key::H, Tool::Hexagon),
            (egui::Key::P, Tool::Star),
            (egui::Key::L, Tool::Segment),
        ] {
            if ctx.input(|i| i.modifiers.is_none() && i.key_pressed(key)) {
                self.tool = tool;
            }
        }
        if ctx.input(|i| i.key_pressed(egui::Key::F)) {
            self.first_fit = true;
        }
    }
    fn header(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        egui::TopBottomPanel::top("header")
            .exact_height(64.0)
            .frame(egui::Frame::new().fill(PANEL).inner_margin(14.0))
            .show(ctx, |ui| {
                ui.horizontal_centered(|ui| {
                    ui.label(RichText::new("SIGILWRIGHT").size(22.0).color(GOLD));
                    ui.add_space(12.0);
                    ui.label(RichText::new("原生工坊").size(15.0));
                    ui.add_space(22.0);
                    for (section, label) in [
                        (Section::Workbench, "法阵工坊"),
                        (Section::Library, "图稿库"),
                        (Section::Migration, "迁移进度"),
                    ] {
                        if ui
                            .selectable_label(self.section == section, label)
                            .clicked()
                        {
                            self.section = section;
                        }
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("保存  Ctrl+S").clicked() {
                            self.save();
                        }
                        if ui.button("导出分享码").clicked() {
                            self.send(GameCommand::ExportDesign);
                        }
                        if ui.button("导入").clicked() {
                            self.import_open = true;
                        }
                        ui.label(
                            RichText::new(if snapshot.busy {
                                "正在分析"
                            } else {
                                "M1 · 迁移预览"
                            })
                            .color(LEY)
                            .size(12.0),
                        );
                    });
                });
            });
    }
    fn footer(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        egui::TopBottomPanel::bottom("footer")
            .exact_height(52.0)
            .frame(egui::Frame::new().fill(PANEL).inner_margin(10.0))
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    if snapshot.busy {
                        ui.spinner();
                    }
                    ui.label(RichText::new(&snapshot.status).color(if snapshot.busy {
                        LEY
                    } else {
                        MUTED
                    }));
                    ui.separator();
                    ui.label(RichText::new(&self.notice).color(GOLD));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.label(
                            RichText::new(format!(
                                "{} 笔画 · {} 次 GPU 上传",
                                self.stats.segments.load(Ordering::Relaxed),
                                self.stats.geometry_uploads.load(Ordering::Relaxed)
                            ))
                            .color(MUTED)
                            .monospace()
                            .size(11.0),
                        );
                    });
                });
                ui.horizontal(|ui| {
                    ui.label(RichText::new(&self.backend_name).color(MUTED).size(10.0));
                    ui.label(
                        RichText::new(format!(
                            "状态 r{} · 已保存 r{}",
                            snapshot.revision, snapshot.save_revision
                        ))
                        .color(MUTED)
                        .size(10.0),
                    );
                });
            });
    }
    fn library_sidebar(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        egui::SidePanel::left("library")
            .default_width(216.0)
            .min_width(180.0)
            .max_width(300.0)
            .frame(egui::Frame::new().fill(PANEL).inner_margin(16.0))
            .show(ctx, |ui| {
                ui.label(RichText::new("藏图").size(18.0).color(GOLD));
                ui.add_space(12.0);
                if ui
                    .add_sized(
                        [ui.available_width(), 32.0],
                        egui::Button::new("+  新建图稿"),
                    )
                    .clicked()
                {
                    self.selected = None;
                    self.send(GameCommand::NewDocument);
                }
                ui.add_space(12.0);
                ui.add(
                    egui::TextEdit::singleline(&mut self.search)
                        .hint_text("搜索图稿…")
                        .desired_width(f32::INFINITY),
                );
                ui.add_space(12.0);
                egui::ScrollArea::vertical().show(ui, |ui| {
                    for design in &snapshot.designs {
                        if !self.search.is_empty()
                            && !design.name.contains(&self.search)
                            && !design.id.contains(&self.search)
                        {
                            continue;
                        }
                        let active = snapshot.selected_design.as_ref() == Some(&design.id);
                        let text = format!("{}\n{}", design.name, design.id);
                        if ui
                            .add_sized(
                                [ui.available_width(), 52.0],
                                egui::Button::new(text).selected(active),
                            )
                            .clicked()
                        {
                            self.selected = None;
                            self.first_fit = true;
                            self.send(GameCommand::OpenDesign(design.id.clone()));
                        }
                        ui.add_space(6.0);
                    }
                    if snapshot.designs.is_empty() {
                        ui.label(RichText::new("创建法阵，或导入网页版图稿与存档。").color(MUTED));
                    }
                });
                ui.with_layout(egui::Layout::bottom_up(egui::Align::LEFT), |ui| {
                    ui.label(
                        RichText::new("几何 · GPU · 原生交互")
                            .color(MUTED)
                            .size(11.0),
                    );
                    ui.label(RichText::new("M1 / 迁移预览").color(GOLD).size(12.0));
                });
            });
    }
    fn inspector(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        egui::SidePanel::right("inspector").default_width(260.0).min_width(210.0).max_width(380.0)
            .frame(egui::Frame::new().fill(PANEL).inner_margin(16.0)).show(ctx,|ui| {
            egui::ScrollArea::vertical().show(ui,|ui| {
                ui.label(RichText::new("图稿分析").size(18.0).color(GOLD));
                ui.add_space(12.0);
                ui.label(RichText::new(&snapshot.analysis_text).size(13.0));
                ui.add_space(16.0);
                ui.label(RichText::new("新档三角链试算 · 1 秒").color(GOLD));
                ui.label(RichText::new("固定初始研究与基础属性，单三角形直接连接凝聚器。").color(MUTED).size(12.0));
                if snapshot.document.shapes.len() == 1 {
                    if let Ok(chain) = sigil_core::fresh_chain::fresh_triangle_chain(&snapshot.document, 1.0) {
                        ui.label(format!("火元素 / 秒  {}", chain.fire_per_second));
                        ui.label(format!("魔力 / 秒  {}", chain.mana_per_second));
                        ui.label(RichText::new(format!("1 秒魔力增量  {}", chain.mana_gain)).color(LEY));
                        ui.label(RichText::new("独立试算，采用新档初始上下文。").color(MUTED).size(11.0));
                    } else {
                        ui.label(RichText::new("选择基础单三角形图稿进行试算。").color(MUTED).size(12.0));
                    }
                }
                if ui.button("新建三角链示例").clicked() {
                    self.send(GameCommand::NewDocument);
                    let shape = ShapeDef::new(1, "tri", BTreeMap::from([
                        ("cx".into(), 0.0), ("cy".into(), 0.0), ("R".into(), 1.0),
                        ("rot".into(), std::f64::consts::FRAC_PI_2)]));
                    self.replace(SigilDoc { shapes: vec![shape], next_seq: 2, extra: BTreeMap::new() });
                    self.first_fit = true;
                }
                ui.add_space(18.0); ui.separator(); ui.add_space(12.0);
                if let Some(shape)=self.selected.as_ref().and_then(|id| snapshot.document.shapes.iter().find(|s| &s.id==id)) {
                    ui.label(RichText::new(format!("#{} · {}",shape.seq,shape.prim)).color(LEY).size(16.0));
                    let mut edited=shape.clone();
                    let mut changed=false;
                    ui.add_space(8.0);
                    if let Some(binding) = &shape.bind {
                        ui.label(RichText::new(format!("构造 {} · 源图形 {}", binding.construct, binding.source)).color(MUTED));
                        ui.label(RichText::new("调整源图形即可更新此构造。").color(MUTED).size(12.0));
                    }
                    ui.add_enabled_ui(shape.bind.is_none(), |ui| {
                    egui::Grid::new("shape_params").num_columns(2).spacing([12.0,10.0]).show(ui,|ui| {
                        for (key,value) in &mut edited.p {
                            ui.label(key);
                            changed |= ui.add(egui::DragValue::new(value).speed(0.005).max_decimals(5)).changed();
                            ui.end_row();
                        }
                    });
                    });
                    if changed {
                        let mut document=(*snapshot.document).clone();
                        if let Some(original)=document.shapes.iter_mut().find(|s|s.id==edited.id) { *original=edited; }
                        self.replace(document);
                    }
                    ui.add_space(12.0);
                    if ui.button("删除图形  Delete").clicked() { self.delete_selected(snapshot); }
                } else {
                    ui.label(RichText::new("点击线稿选择图形\n拖动图形调整位置\n滚轮缩放 · 中键平移\nF 适应画布 · V 选择工具").color(MUTED).size(12.0));
                }
                ui.add_space(20.0); ui.separator(); ui.add_space(10.0);
                ui.label(RichText::new("当前能力").color(GOLD));
                ui.label(RichText::new("已接入原生图稿编辑、子阵展开、几何诊断与数据往返。迁移进度页列出完整玩法的实施状态。").color(MUTED).size(12.0));
            });
        });
    }
    fn workbench(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        self.inspector(ctx, snapshot);
        egui::CentralPanel::default()
            .frame(egui::Frame::new().fill(BG))
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.add_space(10.0);
                    for tool in [
                        Tool::Select,
                        Tool::Circle,
                        Tool::Triangle,
                        Tool::Square,
                        Tool::Hexagon,
                        Tool::Star,
                        Tool::Segment,
                    ] {
                        if ui
                            .selectable_label(self.tool == tool, tool.name())
                            .clicked()
                        {
                            self.tool = tool;
                        }
                    }
                    ui.separator();
                    if ui
                        .add_enabled(snapshot.undo_available, egui::Button::new("撤销"))
                        .clicked()
                    {
                        self.send(GameCommand::Undo);
                    }
                    if ui
                        .add_enabled(snapshot.redo_available, egui::Button::new("重做"))
                        .clicked()
                    {
                        self.send(GameCommand::Redo);
                    }
                    if ui.button("适应  F").clicked() {
                        self.first_fit = true;
                    }
                });
                ui.separator();
                let (rect, response) =
                    ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
                let painter = ui.painter_at(rect);
                if self.first_fit {
                    self.camera.fit(&snapshot.scene, rect);
                    self.first_fit = false;
                }
                self.canvas_input(ctx, &response, rect, snapshot);
                draw_canvas_grid(&painter, rect, self.camera);
                let drag = self.drag.as_ref().map_or(Vec2::ZERO, |d| d.delta);
                sigil_render::paint(
                    ui,
                    rect,
                    snapshot.scene.clone(),
                    self.camera,
                    self.selected.clone(),
                    drag,
                    self.stats.clone(),
                );
                painter.text(
                    rect.left_top() + Vec2::new(22.0, 20.0),
                    egui::Align2::LEFT_TOP,
                    if self.tool == Tool::Select {
                        "绘制 · 选择 · 构成"
                    } else {
                        "点击画布放置图形"
                    },
                    FontId::proportional(13.0),
                    MUTED,
                );
                painter.text(
                    rect.right_bottom() - Vec2::new(16.0, 16.0),
                    egui::Align2::RIGHT_BOTTOM,
                    format!(
                        "{} 图形   {:.0}%",
                        snapshot.document.shapes.len(),
                        self.camera.scale / 220.0 * 100.0
                    ),
                    FontId::monospace(11.0),
                    MUTED,
                );
                if let Some(at) = response.hover_pos() {
                    let world = self.camera.screen_to_world(at, rect);
                    painter.text(
                        rect.left_bottom() + Vec2::new(16.0, -16.0),
                        egui::Align2::LEFT_BOTTOM,
                        format!("{:+.3}, {:+.3}", world.x, world.y),
                        FontId::monospace(11.0),
                        MUTED,
                    );
                }
            });
    }
    fn canvas_input(
        &mut self,
        ctx: &egui::Context,
        response: &egui::Response,
        rect: Rect,
        snapshot: &ViewSnapshot,
    ) {
        if response.hovered() {
            let scroll = ctx.input(|i| i.smooth_scroll_delta.y);
            if scroll.abs() > 0.001 {
                if let Some(at) = response.hover_pos() {
                    self.camera.zoom_at((scroll * 0.0025).exp(), at, rect);
                }
            }
            ctx.set_cursor_icon(if self.tool == Tool::Select {
                egui::CursorIcon::Default
            } else {
                egui::CursorIcon::Crosshair
            });
        }
        let pan = ctx.input(|i| {
            i.pointer.button_down(egui::PointerButton::Middle)
                || (i.key_down(egui::Key::Space) && i.pointer.primary_down())
        });
        if pan && (response.hovered() || response.dragged()) {
            self.camera.pan += ctx.input(|i| i.pointer.delta());
            ctx.set_cursor_icon(egui::CursorIcon::Grabbing);
            self.drag = None;
        } else {
            if response.drag_started_by(egui::PointerButton::Primary) && self.tool == Tool::Select {
                if let Some(at) = ctx.input(|i| i.pointer.press_origin()) {
                    self.selected = root_shape_id(
                        snapshot,
                        sigil_render::hit_test(&snapshot.scene, self.camera, rect, at, 7.0),
                    );
                    if let Some(id) = &self.selected {
                        if snapshot
                            .document
                            .shapes
                            .iter()
                            .any(|s| &s.id == id && s.bind.is_some())
                        {
                            self.notice = "构造图形随源图形更新；请选择源图形进行移动".into();
                        } else {
                            self.drag = Some(DragEdit {
                                document: (*snapshot.document).clone(),
                                shape_id: id.clone(),
                                start: at,
                                delta: Vec2::ZERO,
                            });
                        }
                    }
                }
            }
            if response.dragged_by(egui::PointerButton::Primary) {
                if let (Some(drag), Some(at)) = (&mut self.drag, response.interact_pointer_pos()) {
                    let delta = (at - drag.start) / self.camera.scale;
                    drag.delta = Vec2::new(delta.x, -delta.y);
                    ctx.set_cursor_icon(egui::CursorIcon::Grabbing);
                }
            }
            if response.drag_stopped_by(egui::PointerButton::Primary) {
                if let Some(mut drag) = self.drag.take() {
                    if drag.delta.length_sq() > 1e-10 {
                        if let Some(shape) = drag
                            .document
                            .shapes
                            .iter_mut()
                            .find(|s| s.id == drag.shape_id)
                        {
                            translate_shape(shape, drag.delta);
                            self.replace(drag.document);
                        }
                    }
                }
            }
            if response.clicked_by(egui::PointerButton::Primary) {
                if let Some(at) = response.interact_pointer_pos() {
                    if self.tool == Tool::Select {
                        self.selected = root_shape_id(
                            snapshot,
                            sigil_render::hit_test(&snapshot.scene, self.camera, rect, at, 7.0),
                        );
                    } else {
                        self.add_shape(snapshot, self.camera.screen_to_world(at, rect));
                    }
                }
            }
        }
    }
    fn library(&mut self, ctx: &egui::Context, snapshot: &ViewSnapshot) {
        egui::CentralPanel::default()
            .frame(egui::Frame::new().fill(BG).inner_margin(32.0))
            .show(ctx, |ui| {
                ui.label(RichText::new("图稿库").color(GOLD).size(26.0));
                ui.add_space(10.0);
                ui.label(
                    RichText::new(
                        "保存的图稿与导入存档中的图稿在这里查看。选择图稿后返回工坊编辑。",
                    )
                    .color(MUTED),
                );
                ui.add_space(24.0);
                egui::ScrollArea::vertical().show(ui, |ui| {
                    for design in &snapshot.designs {
                        egui::Frame::new()
                            .fill(PANEL)
                            .inner_margin(18.0)
                            .corner_radius(6.0)
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(&design.name).size(18.0).color(GOLD));
                                    ui.label(RichText::new(&design.id).monospace().color(MUTED));
                                    if let Some(doc) = snapshot.library.get(&design.id) {
                                        ui.label(format!("{} 个图形", doc.shapes.len()));
                                    }
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            if ui.button("在工坊打开").clicked() {
                                                self.send(GameCommand::OpenDesign(
                                                    design.id.clone(),
                                                ));
                                                self.section = Section::Workbench;
                                                self.first_fit = true;
                                            }
                                        },
                                    );
                                });
                            });
                        ui.add_space(10.0);
                    }
                    if snapshot.designs.is_empty() {
                        ui.label("图稿库为空。使用左侧按钮创建图稿。");
                    }
                });
            });
    }
    fn migration(&mut self, ctx: &egui::Context) {
        egui::CentralPanel::default().frame(egui::Frame::new().fill(BG).inner_margin(36.0)).show(ctx,|ui| {
            egui::ScrollArea::vertical().show(ui,|ui| {
                ui.label(RichText::new("原生迁移 · M1").color(GOLD).size(28.0));
                ui.add_space(12.0);
                ui.label("当前版本用于验证原生窗口、数据兼容、几何计算、后台任务与 GPU 画布。");
                ui.add_space(24.0);
                egui::Grid::new("migration_progress").num_columns(3).spacing([28.0,18.0]).striped(true).show(ui,|ui| {
                    ui.strong("模块"); ui.strong("进度"); ui.strong("可用内容");ui.end_row();
                    for (module,status,details) in [
                        ("原生界面 / GPU 画布","M1","独立窗口、中文字体、平移缩放、持久笔画缓冲"),
                        ("法阵编辑","M1","基本图形、参数编辑、移动、删除、撤销与重做"),
                        ("数据与存储","M1","原始导入备份、SQLite 保存、图稿分享往返"),
                        ("几何核心","M1","基本图形、子阵展开、几何诊断与取消任务"),
                        ("经济与生产","迁移中","新档三角链独立试算，固定初始属性与 1 秒结算"),
                        ("六章进程 / 研究 / 星图","后续阶段","完整进程与内容注册"),
                        ("蓝图 / 地脉 / 自动化","后续阶段","节点编辑、结算规则、离线推进"),
                        ("图录 / 教程 / 染色 / 音频","后续阶段","内容、图片导出与完整操作验收"),
                    ] {ui.label(module);ui.label(RichText::new(status).color(if status=="M1" {LEY}else{MUTED}));ui.label(details);ui.end_row();}
                });
                ui.add_space(28.0);
                ui.label(RichText::new("数据目录").color(GOLD));
                ui.label(self.options.data_dir.display().to_string());
                ui.add_space(12.0);
                ui.label(RichText::new("当前运行结果覆盖 M1 已接入能力。完整章节、经济等价性和性能目标按后续里程碑验收。").color(MUTED));
            });
        });
    }
    fn import_window(&mut self, ctx: &egui::Context) {
        let mut open = self.import_open;
        egui::Window::new("导入存档或图稿")
            .open(&mut open)
            .default_width(640.0)
            .collapsible(false)
            .show(ctx, |ui| {
                ui.label("选择网页版导出的文件，或粘贴 SW1 / SWD1 / SWDP1 分享码。");
                ui.add_space(12.0);
                ui.horizontal(|ui| {
                    ui.add(
                        egui::TextEdit::singleline(&mut self.import_path)
                            .hint_text("文件路径")
                            .desired_width(430.0),
                    );
                    if ui.button("选择文件…").clicked() {
                        if let Some(path) = rfd::FileDialog::new()
                            .add_filter(
                                "Sigilwright 存档与图稿",
                                &["txt", "json", "sw1", "swd1", "swdp1"],
                            )
                            .pick_file()
                        {
                            self.import_path = path.display().to_string();
                        }
                    }
                });
                if ui
                    .add_enabled(
                        !self.import_path.trim().is_empty(),
                        egui::Button::new("导入文件"),
                    )
                    .clicked()
                {
                    self.send(GameCommand::ImportFile(PathBuf::from(
                        self.import_path.trim(),
                    )));
                    self.import_open = false;
                    self.first_fit = true;
                }
                ui.add_space(12.0);
                ui.separator();
                ui.add_space(12.0);
                ui.add(
                    egui::TextEdit::multiline(&mut self.import_text)
                        .hint_text("粘贴分享码或存档 JSON…")
                        .desired_rows(8)
                        .desired_width(f32::INFINITY)
                        .font(egui::TextStyle::Monospace),
                );
                ui.add_space(8.0);
                if ui
                    .add_enabled(
                        !self.import_text.trim().is_empty(),
                        egui::Button::new("导入文本"),
                    )
                    .clicked()
                {
                    self.send(GameCommand::ImportText(self.import_text.trim().to_owned()));
                    self.import_open = false;
                    self.first_fit = true;
                }
                ui.add_space(8.0);
                ui.label(
                    RichText::new("导入原文由存储层备份，迁移和编辑保留原有扩展数据。")
                        .color(MUTED)
                        .size(12.0),
                );
            });
        self.import_open &= open;
    }
    fn events(&mut self, ctx: &egui::Context) {
        for event in self.runtime.poll_events() {
            match event {
                RuntimeEvent::Error(error) => {
                    self.error = Some(error);
                    self.close_after_save = false;
                    self.close_requested_at = None;
                }
                RuntimeEvent::Exported(text) => {
                    ctx.copy_text(text);
                    self.notice = "分享码已复制到剪贴板".into();
                }
                RuntimeEvent::Saved(revision) => {
                    self.notice = format!("已保存 r{revision}");
                    if self.close_after_save {
                        ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                    }
                }
            }
        }
        for path in ctx.input(|i| {
            i.raw
                .dropped_files
                .iter()
                .filter_map(|file| file.path.clone())
                .collect::<Vec<_>>()
        }) {
            self.send(GameCommand::ImportFile(path));
            self.first_fit = true;
        }
        let screenshots = ctx.input(|i| {
            i.events
                .iter()
                .filter_map(|e| match e {
                    egui::Event::Screenshot { image, .. } => Some(image.clone()),
                    _ => None,
                })
                .collect::<Vec<_>>()
        });
        for screenshot in screenshots {
            if let Some(path) = &self.options.capture {
                let rgba: Vec<u8> = screenshot
                    .pixels
                    .iter()
                    .flat_map(|p| p.to_array())
                    .collect();
                match image::save_buffer(
                    path,
                    &rgba,
                    screenshot.width() as u32,
                    screenshot.height() as u32,
                    image::ColorType::Rgba8,
                ) {
                    Ok(()) => {
                        println!("native screenshot saved: {}", path.display());
                        if self.options.smoke_frames.is_some() {
                            self.request_close();
                        }
                    }
                    Err(error) => {
                        eprintln!("capture failed: {error}");
                        self.error = Some(error.to_string());
                        if self.options.smoke_frames.is_some() {
                            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                        }
                    }
                }
                self.capture_started = None;
            }
        }
    }
    fn request_close(&mut self) {
        if !self.close_after_save {
            self.close_after_save = true;
            self.close_requested_at = Some(Instant::now());
            self.save();
        }
    }
}

impl eframe::App for Desktop {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.frames += 1;
        self.frame_ms = self.last_frame.elapsed().as_secs_f32() * 1000.0;
        self.last_frame = Instant::now();
        self.events(ctx);
        let snapshot = self.runtime.snapshot();
        if snapshot.session_id != self.last_session {
            self.last_session = snapshot.session_id;
            self.selected = None;
            self.drag = None;
            self.first_fit = true;
        }
        if ctx.input(|i| i.viewport().close_requested()) && !self.close_after_save {
            ctx.send_viewport_cmd(egui::ViewportCommand::CancelClose);
            self.request_close();
        }
        if ctx.input(|i| i.viewport().minimized.unwrap_or(false)) {
            return;
        }
        self.keyboard(ctx, &snapshot);
        self.header(ctx, &snapshot);
        self.footer(ctx, &snapshot);
        self.library_sidebar(ctx, &snapshot);
        match self.section {
            Section::Workbench => self.workbench(ctx, &snapshot),
            Section::Library => self.library(ctx, &snapshot),
            Section::Migration => self.migration(ctx),
        }
        if self.import_open {
            self.import_window(ctx);
        }
        if let Some(error) = self.error.clone() {
            egui::Window::new("操作提示")
                .collapsible(false)
                .resizable(false)
                .show(ctx, |ui| {
                    ui.set_max_width(540.0);
                    ui.label(RichText::new(error).color(Color32::from_rgb(233, 184, 114)));
                    if ui.button("知道了").clicked() {
                        self.error = None;
                    }
                });
        }
        if let Some(max_frames) = self.options.smoke_frames {
            ctx.request_repaint_after(Duration::from_millis(16));
            if self.frames >= max_frames && !snapshot.busy && !self.capture_requested {
                self.capture_requested = true;
                if self.options.capture.is_some() {
                    ctx.send_viewport_cmd(egui::ViewportCommand::Screenshot(Default::default()));
                    self.capture_started = Some(Instant::now());
                } else {
                    self.request_close();
                }
            }
        } else if self.options.capture.is_some()
            && self.frames > 3
            && !snapshot.busy
            && !self.capture_requested
        {
            self.capture_requested = true;
            self.capture_started = Some(Instant::now());
            ctx.send_viewport_cmd(egui::ViewportCommand::Screenshot(Default::default()));
        }
        if self
            .capture_started
            .is_some_and(|time| time.elapsed() > Duration::from_secs(10))
        {
            self.error = Some("GPU 截图等待超时".into());
            self.capture_started = None;
            if self.options.smoke_frames.is_some() {
                self.request_close();
            }
        }
        if self
            .close_requested_at
            .is_some_and(|time| time.elapsed() > Duration::from_secs(10))
        {
            self.close_after_save = false;
            self.close_requested_at = None;
            self.error = Some("保存等待超时，请检查数据目录后重试。".into());
        }
        // Runtime publishes immutable snapshots. Poll while visible; eframe sleeps
        // between these checks and the minimized viewport schedules no paint loop.
        ctx.request_repaint_after(if snapshot.busy {
            Duration::from_millis(33)
        } else {
            Duration::from_millis(250)
        });
    }
}

fn root_shape_id(snapshot: &ViewSnapshot, hit: Option<String>) -> Option<String> {
    let hit = hit?;
    snapshot
        .document
        .shapes
        .iter()
        .filter(|shape| {
            let id = shape.id.replace('~', "~0").replace('/', "~1");
            hit == id || hit.starts_with(&format!("{id}/"))
        })
        .max_by_key(|shape| shape.id.len())
        .map(|shape| shape.id.clone())
}

fn translate_shape(shape: &mut ShapeDef, delta: Vec2) {
    for key in ["cx", "ax", "x", "x1", "x2", "x3", "x4"] {
        if let Some(value) = shape.p.get_mut(key) {
            *value += f64::from(delta.x);
        }
    }
    for key in ["cy", "ay", "y", "y1", "y2", "y3", "y4"] {
        if let Some(value) = shape.p.get_mut(key) {
            *value += f64::from(delta.y);
        }
    }
}

fn remove_shape_and_dependents(document: &mut SigilDoc, selected: &str) -> usize {
    let mut removed = BTreeSet::from([selected.to_owned()]);
    loop {
        let before = removed.len();
        for shape in &document.shapes {
            if shape
                .bind
                .as_ref()
                .is_some_and(|binding| removed.contains(&binding.source))
            {
                removed.insert(shape.id.clone());
            }
        }
        if removed.len() == before {
            break;
        }
    }
    let before = document.shapes.len();
    document.shapes.retain(|shape| !removed.contains(&shape.id));
    before - document.shapes.len()
}

fn draw_canvas_grid(painter: &egui::Painter, rect: Rect, camera: Camera) {
    let center = camera.world_to_screen(Point { x: 0.0, y: 0.0 }, rect);
    let spacing = if camera.scale < 80.0 { 0.5 } else { 0.1 };
    let step = (camera.scale * spacing as f32).max(12.0);
    let faint = Color32::from_rgba_unmultiplied(232, 196, 122, 12);
    let mut x = rect.left() + (center.x - rect.left()).rem_euclid(step);
    while x < rect.right() {
        painter.line_segment(
            [Pos2::new(x, rect.top()), Pos2::new(x, rect.bottom())],
            Stroke::new(0.5, faint),
        );
        x += step;
    }
    let mut y = rect.top() + (center.y - rect.top()).rem_euclid(step);
    while y < rect.bottom() {
        painter.line_segment(
            [Pos2::new(rect.left(), y), Pos2::new(rect.right(), y)],
            Stroke::new(0.5, faint),
        );
        y += step;
    }
    painter.circle_stroke(
        center,
        camera.scale,
        Stroke::new(1.0, Color32::from_rgba_unmultiplied(232, 196, 122, 55)),
    );
    painter.circle_stroke(
        center,
        camera.scale * 1.035,
        Stroke::new(0.6, Color32::from_rgba_unmultiplied(232, 196, 122, 24)),
    );
    for n in 0..72 {
        let angle = n as f32 * std::f32::consts::TAU / 72.0;
        let (s, c) = angle.sin_cos();
        let direction = Vec2::new(c, s);
        let inner = if n % 6 == 0 { 1.05 } else { 1.06 };
        painter.line_segment(
            [
                center + direction * (camera.scale * inner),
                center + direction * (camera.scale * 1.075),
            ],
            Stroke::new(0.7, Color32::from_rgba_unmultiplied(232, 196, 122, 55)),
        );
    }
    painter.line_segment(
        [center - Vec2::new(6.0, 0.0), center + Vec2::new(6.0, 0.0)],
        Stroke::new(0.7, MUTED.gamma_multiply(0.5)),
    );
    painter.line_segment(
        [center - Vec2::new(0.0, 6.0), center + Vec2::new(0.0, 6.0)],
        Stroke::new(0.7, MUTED.gamma_multiply(0.5)),
    );
}

fn configure_theme(ctx: &egui::Context) {
    let mut visuals = egui::Visuals::dark();
    visuals.panel_fill = PANEL;
    visuals.window_fill = PANEL;
    visuals.extreme_bg_color = BG;
    visuals.override_text_color = Some(Color32::from_rgb(237, 231, 216));
    visuals.selection.bg_fill = Color32::from_rgb(34, 55, 70);
    visuals.selection.stroke = Stroke::new(1.0, LEY);
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(0.6, Color32::from_rgb(57, 53, 47));
    visuals.widgets.inactive.bg_fill = Color32::from_rgb(20, 26, 48);
    visuals.widgets.inactive.weak_bg_fill = Color32::from_rgb(20, 26, 48);
    visuals.widgets.inactive.bg_stroke = Stroke::new(0.7, Color32::from_rgb(76, 68, 54));
    visuals.widgets.hovered.bg_fill = Color32::from_rgb(35, 37, 50);
    visuals.widgets.hovered.weak_bg_fill = Color32::from_rgb(35, 37, 50);
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, GOLD);
    visuals.widgets.active.bg_fill = Color32::from_rgb(42, 43, 49);
    visuals.widgets.active.weak_bg_fill = Color32::from_rgb(42, 43, 49);
    visuals.widgets.active.bg_stroke = Stroke::new(1.0, LEY);
    ctx.set_visuals(visuals);
    let mut style = (*ctx.style()).clone();
    style.spacing.item_spacing = Vec2::new(8.0, 9.0);
    style.spacing.button_padding = Vec2::new(10.0, 7.0);
    style.text_styles.insert(
        egui::TextStyle::Body,
        FontId::new(13.0, FontFamily::Proportional),
    );
    style.text_styles.insert(
        egui::TextStyle::Button,
        FontId::new(13.0, FontFamily::Proportional),
    );
    ctx.set_style(style);
    let mut fonts = egui::FontDefinitions::default();
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("assets/NotoSansSC.ttf"));
        }
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/NotoSansSC.ttf"));
    #[cfg(windows)]
    {
        if let Some(root) = std::env::var_os("WINDIR") {
            candidates.push(PathBuf::from(root).join("Fonts/msyh.ttc"));
        }
    }
    #[cfg(target_os = "linux")]
    {
        candidates.push(PathBuf::from(
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        ));
    }
    if let Some(data) = candidates.into_iter().find_map(|p| std::fs::read(p).ok()) {
        fonts
            .font_data
            .insert("SW Sans".into(), egui::FontData::from_owned(data).into());
        fonts
            .families
            .entry(FontFamily::Proportional)
            .or_default()
            .insert(0, "SW Sans".into());
        fonts
            .families
            .entry(FontFamily::Monospace)
            .or_default()
            .push("SW Sans".into());
    }
    ctx.set_fonts(fonts);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn translation_preserves_all_other_parameters() {
        let mut shape = ShapeDef::new(
            1,
            "segment",
            BTreeMap::from([
                ("x1".into(), 0.0),
                ("y1".into(), 0.0),
                ("x2".into(), 1.0),
                ("y2".into(), 1.0),
                ("rot".into(), 0.4),
            ]),
        );
        translate_shape(&mut shape, Vec2::new(0.5, -0.25));
        assert_eq!(shape.p["x1"], 0.5);
        assert_eq!(shape.p["y2"], 0.75);
        assert_eq!(shape.p["rot"], 0.4);
    }
    #[test]
    fn deleting_source_removes_transitive_bindings_and_preserves_unrelated_shapes() {
        use sigil_core::document::Binding;
        let root = ShapeDef::new(1, "circle", BTreeMap::new());
        let mut child = ShapeDef::new(2, "circle", BTreeMap::new());
        child.bind = Some(Binding {
            construct: "rotate".into(),
            source: "s1".into(),
            args: BTreeMap::new(),
            extra: BTreeMap::new(),
        });
        let mut grandchild = ShapeDef::new(3, "circle", BTreeMap::new());
        grandchild.bind = Some(Binding {
            construct: "rotate".into(),
            source: "s2".into(),
            args: BTreeMap::new(),
            extra: BTreeMap::new(),
        });
        let other = ShapeDef::new(4, "circle", BTreeMap::new());
        let mut document = SigilDoc {
            shapes: vec![grandchild, child, other, root],
            next_seq: 5,
            extra: BTreeMap::new(),
        };
        assert_eq!(remove_shape_and_dependents(&mut document, "s1"), 3);
        assert_eq!(document.shapes.len(), 1);
        assert_eq!(document.shapes[0].id, "s4");
    }
}
