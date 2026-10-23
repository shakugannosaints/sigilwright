//! One mutable owner, immutable UI snapshots, cancellable background geometry.
mod storage;
use crossbeam_channel::{Receiver, Sender, bounded};
use serde_json::json;
use sha2::{Digest, Sha256};
use sigil_core::{
    document::SigilDoc,
    exchange,
    geometry::{Polyline, build_scene},
};
use std::{
    collections::{BTreeMap, VecDeque},
    path::{Path, PathBuf},
    sync::{
        Arc, RwLock,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use storage::{Project, Storage};
const NATIVE_ARCHIVE_LIMIT: usize = 128 * 1024 * 1024;

#[derive(Clone, Debug)]
pub struct DesignSummary {
    pub id: String,
    pub name: String,
}
#[derive(Clone)]
pub struct ViewSnapshot {
    pub session_id: u64,
    pub revision: u64,
    pub document: Arc<SigilDoc>,
    pub library: Arc<BTreeMap<String, SigilDoc>>,
    pub designs: Vec<DesignSummary>,
    pub selected_design: Option<String>,
    pub scene: Arc<Vec<Polyline>>,
    pub busy: bool,
    pub status: String,
    pub analysis_text: String,
    pub undo_available: bool,
    pub redo_available: bool,
    pub save_revision: u64,
}
pub enum GameCommand {
    NewDocument,
    ImportText(String),
    ImportFile(PathBuf),
    OpenDesign(String),
    ReplaceDocument(SigilDoc),
    Undo,
    Redo,
    Save,
    ExportDesign,
    Shutdown,
}
#[derive(Debug)]
pub enum RuntimeEvent {
    Error(String),
    Exported(String),
    Saved(u64),
}
pub struct Runtime {
    tx: Sender<GameCommand>,
    events: Receiver<RuntimeEvent>,
    view: Arc<RwLock<Arc<ViewSnapshot>>>,
    thread: Option<thread::JoinHandle<()>>,
}

impl Runtime {
    pub fn spawn(data_dir: impl AsRef<Path>) -> Result<Self, String> {
        let storage = Storage::start(data_dir.as_ref())?;
        let loaded = storage.load()?;
        let project = loaded.unwrap_or_else(|| Project {
            source: json!({}),
            document: SigilDoc::default(),
            library: BTreeMap::new(),
            names: BTreeMap::new(),
            selected: None,
            revision: 0,
        });
        let initial = ViewSnapshot {
            session_id: 1,
            revision: project.revision,
            document: Arc::new(project.document.clone()),
            library: Arc::new(project.library.clone()),
            designs: Vec::new(),
            selected_design: project.selected.clone(),
            scene: Arc::new(Vec::new()),
            busy: false,
            status: "原生工坊已就绪".into(),
            analysis_text: String::new(),
            undo_available: false,
            redo_available: false,
            save_revision: project.revision,
        };
        let view = Arc::new(RwLock::new(Arc::new(initial)));
        let (tx, rx) = bounded(64);
        let (event_tx, events) = bounded(128);
        let owner_view = view.clone();
        let thread = thread::Builder::new()
            .name("sigil-runtime".into())
            .spawn(move || run(rx, event_tx, owner_view, project, storage))
            .map_err(|e| e.to_string())?;
        Ok(Self {
            tx,
            events,
            view,
            thread: Some(thread),
        })
    }
    pub fn dispatch(&self, command: GameCommand) -> Result<(), String> {
        self.tx
            .try_send(command)
            .map_err(|e| format!("命令队列: {e}"))
    }
    pub fn snapshot(&self) -> Arc<ViewSnapshot> {
        self.view.read().unwrap_or_else(|e| e.into_inner()).clone()
    }
    pub fn poll_events(&self) -> Vec<RuntimeEvent> {
        self.events.try_iter().collect()
    }
}
impl Drop for Runtime {
    fn drop(&mut self) {
        let _ = self.tx.send(GameCommand::Shutdown);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}
struct Cache {
    items: VecDeque<(String, Arc<Vec<Polyline>>, usize)>,
    bytes: usize,
    hits: u64,
    misses: u64,
}
impl Cache {
    fn new() -> Self {
        Self {
            items: VecDeque::new(),
            bytes: 0,
            hits: 0,
            misses: 0,
        }
    }
    fn get(&mut self, key: &str) -> Option<Arc<Vec<Polyline>>> {
        if let Some(i) = self.items.iter().position(|x| x.0 == key) {
            let entry = self.items.remove(i).unwrap();
            let result = entry.1.clone();
            self.items.push_back(entry);
            self.hits += 1;
            Some(result)
        } else {
            self.misses += 1;
            None
        }
    }
    fn insert(&mut self, key: String, scene: Arc<Vec<Polyline>>) {
        let size = scene
            .iter()
            .map(|p| {
                p.points.capacity() * std::mem::size_of::<sigil_core::geometry::Point>()
                    + p.shape_id.capacity()
                    + std::mem::size_of::<Polyline>()
            })
            .sum::<usize>();
        if size > 64 * 1024 * 1024 {
            return;
        }
        while self.bytes + size > 64 * 1024 * 1024 || self.items.len() >= 64 {
            if let Some(e) = self.items.pop_front() {
                self.bytes -= e.2;
            } else {
                break;
            }
        }
        self.bytes += size;
        self.items.push_back((key, scene, size));
    }
}
struct Work {
    session: u64,
    revision: u64,
    doc: Arc<SigilDoc>,
    library: Arc<BTreeMap<String, SigilDoc>>,
    key: String,
}
struct Completed {
    session: u64,
    revision: u64,
    key: String,
    result: Result<Arc<Vec<Polyline>>, String>,
    ms: f64,
}
fn scene_key(doc: &SigilDoc, library: &BTreeMap<String, SigilDoc>) -> String {
    let mut hash = Sha256::new();
    hash.update(sigil_core::ALGORITHM_VERSION);
    hash.update(serde_json::to_vec(doc).unwrap_or_default());
    // Traverse actual reference bodies once, including missing/cyclic identities.
    // Unrelated library edits do not invalidate this scene.
    let references = |d: &SigilDoc| {
        d.shapes
            .iter()
            .filter(|s| s.prim == "sub")
            .filter_map(|s| s.p.get("did"))
            .map(|n| format!("d{}", *n as u64))
            .collect::<Vec<_>>()
    };
    let mut queue = references(doc);
    let mut visited = std::collections::BTreeSet::new();
    while let Some(id) = queue.pop() {
        if !visited.insert(id.clone()) {
            continue;
        }
        hash.update(id.as_bytes());
        if let Some(body) = library.get(&id) {
            hash.update(serde_json::to_vec(body).unwrap_or_default());
            queue.extend(references(body));
        } else {
            hash.update(b"missing");
        }
    }
    format!("{:x}", hash.finalize())
}
fn run(
    rx: Receiver<GameCommand>,
    events: Sender<RuntimeEvent>,
    view: Arc<RwLock<Arc<ViewSnapshot>>>,
    mut project: Project,
    storage: Storage,
) {
    let count = thread::available_parallelism()
        .map(usize::from)
        .unwrap_or(2)
        .saturating_sub(2)
        .clamp(1, 4);
    let pool = match rayon::ThreadPoolBuilder::new()
        .num_threads(count)
        .thread_name(|i| format!("sigil-compute-{i}"))
        .build()
    {
        Ok(p) => p,
        Err(e) => {
            let _ = events.try_send(RuntimeEvent::Error(e.to_string()));
            return;
        }
    };
    let mut state = (**view.read().unwrap()).clone();
    state.designs = project
        .names
        .iter()
        .map(|(id, name)| DesignSummary {
            id: id.clone(),
            name: name.clone(),
        })
        .collect();
    let mut undo: VecDeque<SigilDoc> = VecDeque::new();
    let mut redo = Vec::new();
    let mut cache = Cache::new();
    let (done_tx, done_rx) = bounded::<Completed>(2);
    let mut active: Option<Arc<AtomicBool>> = None;
    let mut pending: Option<Work> = None;
    let mut saves: Vec<Receiver<Result<u64, String>>> = Vec::new();
    let mut saved_at = Instant::now();
    let mut dirty = false;
    let schedule = |s: &mut ViewSnapshot,
                    p: &mut Option<Work>,
                    a: &Option<Arc<AtomicBool>>,
                    cache: &mut Cache| {
        if let Some(a) = a {
            a.store(true, Ordering::Relaxed);
        }
        let key = scene_key(&s.document, &s.library);
        if let Some(scene) = cache.get(&key) {
            s.scene = scene;
            s.busy = false;
            s.analysis_text = summary(&s.scene, 0.0, true);
            *p = None;
        } else {
            s.busy = true;
            *p = Some(Work {
                session: s.session_id,
                revision: s.revision,
                doc: s.document.clone(),
                library: s.library.clone(),
                key,
            });
        }
    };
    schedule(&mut state, &mut pending, &active, &mut cache);
    *view.write().unwrap_or_else(|e| e.into_inner()) = Arc::new(state.clone());
    loop {
        let command = rx.recv_timeout(Duration::from_millis(8));
        let mut publish = command.is_ok();
        let shutdown = matches!(command, Ok(GameCommand::Shutdown))
            || matches!(
                command,
                Err(crossbeam_channel::RecvTimeoutError::Disconnected)
            );
        if shutdown {
            if let Some(a) = &active {
                a.store(true, Ordering::Relaxed);
            }
            if dirty && let Err(e) = storage.flush(project.clone()) {
                eprintln!("Final save failed: {e}");
                let stamp = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_nanos();
                let recovery = storage.path.with_file_name(format!(
                    "sigilwright.recovery-{}-{stamp}.json",
                    project.revision
                ));
                if let Ok(raw) =
                    serde_json::to_vec(&json!({"nativeProjectVersion":1,"project":project}))
                    && let Ok(mut file) = std::fs::OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(&recovery)
                {
                    use std::io::Write;
                    let _ = file.write_all(&raw);
                    let _ = file.sync_all();
                }
            }
            break;
        }
        if let Ok(command) = command {
            let result = (|| -> Result<(), String> {
                match command {
                    GameCommand::ImportFile(path) => {
                        if std::fs::metadata(&path).map_err(|e| e.to_string())?.len()
                            > NATIVE_ARCHIVE_LIMIT as u64
                        {
                            return Err("导入文件超过 128 MiB".into());
                        }
                        let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
                        import(&raw, &mut project, &storage)?;
                        state.session_id += 1;
                        undo.clear();
                        redo.clear();
                        dirty = true;
                    }
                    GameCommand::ImportText(raw) => {
                        import(&raw, &mut project, &storage)?;
                        state.session_id += 1;
                        undo.clear();
                        redo.clear();
                        dirty = true;
                    }
                    GameCommand::NewDocument => {
                        promote_draft(&mut project);
                        state.session_id += 1;
                        project.document = SigilDoc::default();
                        project.selected = None;
                        undo.clear();
                        redo.clear();
                        dirty = true;
                    }
                    GameCommand::OpenDesign(id) => {
                        let doc = project.library.get(&id).ok_or("图稿不存在")?.clone();
                        promote_draft(&mut project);
                        state.session_id += 1;
                        project.document = doc;
                        project.selected = Some(id);
                        undo.clear();
                        redo.clear();
                        dirty = true;
                    }
                    GameCommand::ReplaceDocument(doc) => {
                        doc.validate()?;
                        let doc =
                            sigil_core::geometry::resolve_document(&doc, &AtomicBool::new(false))?;
                        if serde_json::to_vec(&doc).map_err(|e| e.to_string())?
                            == serde_json::to_vec(&project.document).map_err(|e| e.to_string())?
                        {
                            return Ok(());
                        }
                        if undo.len() >= 64 {
                            undo.pop_front();
                        }
                        undo.push_back(project.document.clone());
                        redo.clear();
                        project.document = doc;
                        dirty = true;
                    }
                    GameCommand::Undo => {
                        if let Some(doc) = undo.pop_back() {
                            redo.push(std::mem::replace(&mut project.document, doc));
                            dirty = true;
                        } else {
                            return Ok(());
                        }
                    }
                    GameCommand::Redo => {
                        if let Some(doc) = redo.pop() {
                            undo.push_back(std::mem::replace(&mut project.document, doc));
                            dirty = true;
                        } else {
                            return Ok(());
                        }
                    }
                    GameCommand::Save => {
                        if project.selected.is_none() {
                            promote_draft(&mut project);
                            project.revision += 1;
                            state.revision = project.revision;
                            state.selected_design = project.selected.clone();
                            state.library = Arc::new(project.library.clone());
                            state.designs = project
                                .names
                                .iter()
                                .map(|(id, name)| DesignSummary {
                                    id: id.clone(),
                                    name: name.clone(),
                                })
                                .collect();
                            dirty = true;
                            schedule(&mut state, &mut pending, &active, &mut cache);
                        }
                        saves.push(storage.save(project.clone())?);
                        state.status = format!("正在保存到 {}", storage.path.display());
                        return Ok(());
                    }
                    GameCommand::ExportDesign => {
                        let name = project
                            .selected
                            .as_ref()
                            .and_then(|id| project.names.get(id))
                            .map(String::as_str)
                            .unwrap_or("原生工坊图稿");
                        let code = if project.document.shapes.iter().any(|s| s.prim == "sub") {
                            let mut library = project.library.clone();
                            let mut n = 1u64;
                            while library.contains_key(&format!("d{n}")) {
                                n += 1;
                            }
                            let root = project.selected.clone().unwrap_or_else(|| format!("d{n}"));
                            library.insert(root.clone(), project.document.clone());
                            let mut names = project.names.clone();
                            names.insert(root.clone(), name.to_owned());
                            exchange::export_package(name, &root, &library, &names)?
                        } else {
                            exchange::export_design(name, &project.document)?
                        };
                        let _ = events.try_send(RuntimeEvent::Exported(code));
                        return Ok(());
                    }
                    GameCommand::Shutdown => unreachable!(),
                }
                project.revision += 1;
                if let Some(id) = &project.selected {
                    project.library.insert(id.clone(), project.document.clone());
                }
                state.revision = project.revision;
                state.document = Arc::new(project.document.clone());
                state.library = Arc::new(project.library.clone());
                state.selected_design = project.selected.clone();
                state.designs = project
                    .names
                    .iter()
                    .map(|(id, name)| DesignSummary {
                        id: id.clone(),
                        name: name.clone(),
                    })
                    .collect();
                state.undo_available = !undo.is_empty();
                state.redo_available = !redo.is_empty();
                state.status = "图稿已更新".into();
                schedule(&mut state, &mut pending, &active, &mut cache);
                Ok(())
            })();
            if let Err(e) = result {
                state.status = e.clone();
                let _ = events.try_send(RuntimeEvent::Error(e));
            }
        }
        while let Ok(done) = done_rx.try_recv() {
            publish = true;
            active = None;
            if done.session == state.session_id && done.revision == state.revision {
                state.busy = false;
                match done.result {
                    Ok(scene) => {
                        state.analysis_text = summary(&scene, done.ms, false);
                        cache.insert(done.key, scene.clone());
                        state.scene = scene;
                        state.status = "几何预览已完成".into();
                    }
                    Err(e) => {
                        state.status = e.clone();
                        state.analysis_text = e.clone();
                        let _ = events.try_send(RuntimeEvent::Error(e));
                    }
                }
            }
        }
        if active.is_none()
            && let Some(work) = pending.take()
        {
            let cancel = Arc::new(AtomicBool::new(false));
            active = Some(cancel.clone());
            let tx = done_tx.clone();
            pool.spawn(move || {
                let started = Instant::now();
                let result = build_scene(&work.doc, &work.library, 10, &cancel).map(Arc::new);
                let _ = tx.send(Completed {
                    session: work.session,
                    revision: work.revision,
                    key: work.key,
                    result,
                    ms: started.elapsed().as_secs_f64() * 1000.0,
                });
            });
        }
        saves.retain(|reply| match reply.try_recv() {
            Ok(Ok(rev)) => {
                publish = true;
                state.save_revision = state.save_revision.max(rev);
                if rev == project.revision {
                    dirty = false;
                    state.status = "图稿已保存".into();
                } else {
                    state.status = "最新修改等待保存".into();
                }
                let _ = events.try_send(RuntimeEvent::Saved(rev));
                false
            }
            Ok(Err(e)) => {
                publish = true;
                state.status = e.clone();
                let _ = events.try_send(RuntimeEvent::Error(e));
                false
            }
            Err(crossbeam_channel::TryRecvError::Disconnected) => {
                let _ = events.try_send(RuntimeEvent::Error("存储线程已退出".into()));
                false
            }
            Err(crossbeam_channel::TryRecvError::Empty) => true,
        });
        if dirty && saved_at.elapsed() >= Duration::from_secs(15) && saves.is_empty() {
            match storage.save(project.clone()) {
                Ok(reply) => saves.push(reply),
                Err(e) => {
                    let _ = events.try_send(RuntimeEvent::Error(e));
                }
            }
            saved_at = Instant::now();
        }
        if publish {
            *view.write().unwrap_or_else(|e| e.into_inner()) = Arc::new(state.clone());
        }
    }
}
fn summary(scene: &[Polyline], ms: f64, hit: bool) -> String {
    format!(
        "{} 条路径 · {} 个采样点 · {:.2} ms{}\n当前提供几何预览。正式阵律、产出和战役进程正在迁移。",
        scene.len(),
        scene.iter().map(|p| p.points.len()).sum::<usize>(),
        ms,
        if hit { " · 缓存命中" } else { "" }
    )
}
fn promote_draft(p: &mut Project) {
    if p.selected.is_none() && !p.document.shapes.is_empty() {
        let mut n = 1u64;
        while p.library.contains_key(&format!("d{n}")) {
            n += 1;
        }
        let id = format!("d{n}");
        p.names.insert(id.clone(), format!("未命名法阵 {n}"));
        p.library.insert(id.clone(), p.document.clone());
        p.selected = Some(id);
    }
}
fn import(raw: &str, p: &mut Project, storage: &Storage) -> Result<(), String> {
    if raw.len() > NATIVE_ARCHIVE_LIMIT {
        return Err("原生恢复档超过 128 MiB".into());
    }
    if let Ok(envelope) = serde_json::from_str::<serde_json::Value>(raw)
        && envelope
            .get("nativeProjectVersion")
            .and_then(serde_json::Value::as_u64)
            == Some(1)
    {
        let mut restored: Project = serde_json::from_value(envelope["project"].clone())
            .map_err(|e| format!("原生恢复档: {e}"))?;
        restored.document.validate()?;
        for doc in restored.library.values() {
            doc.validate()?;
        }
        storage.backup(raw.into())?;
        storage.backup(
            serde_json::to_string(&json!({"nativeProjectVersion":1,"project":p}))
                .map_err(|e| e.to_string())?,
        )?;
        restored.revision = p.revision;
        *p = restored;
        return Ok(());
    }
    let imported = exchange::import_text(raw)?;
    for (_, _, doc) in &imported.documents {
        doc.validate()?;
    }
    if let Some(doc) = &imported.draft {
        doc.validate()?;
    }
    storage.backup(raw.into())?;
    if p.revision > 0 {
        storage.backup(
            serde_json::to_string(&json!({"nativeProjectVersion":1,"project":p}))
                .map_err(|e| e.to_string())?,
        )?;
    }
    let library: BTreeMap<_, _> = imported
        .documents
        .iter()
        .map(|(id, _, doc)| (id.clone(), doc.clone()))
        .collect();
    let names = imported
        .documents
        .iter()
        .map(|(id, name, _)| (id.clone(), name.clone()))
        .collect();
    let selected = if imported.draft.is_some() {
        None
    } else {
        imported.documents.first().map(|d| d.0.clone())
    };
    let document = imported
        .draft
        .or_else(|| selected.as_ref().and_then(|id| library.get(id).cloned()))
        .unwrap_or_default();
    p.source = imported.source;
    p.library = library;
    p.names = names;
    p.selected = selected;
    p.document = document;
    Ok(())
}
