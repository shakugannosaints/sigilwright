use sigil_core::document::{ShapeDef, SigilDoc};
use sigil_runtime::{GameCommand, Runtime, RuntimeEvent, ViewSnapshot};
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
static NEXT: AtomicU64 = AtomicU64::new(1);
struct Directory(PathBuf);
impl Directory {
    fn new() -> Self {
        let base = if cfg!(windows) {
            PathBuf::from("F:/temp/codex")
        } else {
            std::env::temp_dir()
        };
        let p = base.join(format!(
            "sigil-native-test-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&p).unwrap();
        Self(p)
    }
}
impl Drop for Directory {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.0).unwrap();
    }
}
fn doc(radius: f64) -> SigilDoc {
    SigilDoc {
        shapes: vec![ShapeDef::new(
            1,
            "circle",
            BTreeMap::from([("cx".into(), 0.0), ("cy".into(), 0.0), ("r".into(), radius)]),
        )],
        next_seq: 2,
        ..Default::default()
    }
}
fn wait(runtime: &Runtime, predicate: impl Fn(&ViewSnapshot) -> bool) -> Arc<ViewSnapshot> {
    let start = Instant::now();
    loop {
        let view = runtime.snapshot();
        if predicate(&view) {
            return view;
        }
        assert!(
            start.elapsed() < Duration::from_secs(8),
            "timeout: {} / {}",
            view.status,
            view.analysis_text
        );
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn saving_scratch_adds_library_entry_and_survives_restart() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    runtime
        .dispatch(GameCommand::ReplaceDocument(doc(0.7)))
        .unwrap();
    wait(&runtime, |s| s.revision == 1 && !s.busy);
    runtime.dispatch(GameCommand::Save).unwrap();
    let saved = wait(&runtime, |s| s.save_revision == 2 && !s.busy);
    assert_eq!(saved.designs.len(), 1);
    assert_eq!(saved.selected_design.as_deref(), Some("d1"));
    drop(runtime);
    let runtime = Runtime::spawn(&dir.0).unwrap();
    let restored = wait(&runtime, |s| !s.busy && s.designs.len() == 1);
    assert_eq!(restored.document.shapes[0].p["r"], 0.7);
}
#[test]
fn new_document_preserves_previous_unsaved_work() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    runtime
        .dispatch(GameCommand::ReplaceDocument(doc(0.6)))
        .unwrap();
    wait(&runtime, |s| s.revision == 1);
    runtime.dispatch(GameCommand::NewDocument).unwrap();
    let view = wait(&runtime, |s| s.revision == 2 && !s.busy);
    assert!(view.document.shapes.is_empty());
    assert_eq!(view.library["d1"].shapes[0].p["r"], 0.6);
}
#[test]
fn undo_redo_and_latest_revision_own_the_scene() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    for n in 1..=12 {
        runtime
            .dispatch(GameCommand::ReplaceDocument(doc(n as f64 / 20.0)))
            .unwrap();
    }
    let view = wait(&runtime, |s| s.revision == 12 && !s.busy);
    let max = view
        .scene
        .iter()
        .flat_map(|p| &p.points)
        .map(|p| p.x)
        .fold(f64::NEG_INFINITY, f64::max);
    assert!((max - 0.6).abs() < 1e-8);
    assert!(view.undo_available);
    runtime.dispatch(GameCommand::Undo).unwrap();
    assert_eq!(
        wait(&runtime, |s| s.revision == 13 && !s.busy)
            .document
            .shapes[0]
            .p["r"],
        0.55
    );
    runtime.dispatch(GameCommand::Redo).unwrap();
    assert_eq!(
        wait(&runtime, |s| s.revision == 14 && !s.busy)
            .document
            .shapes[0]
            .p["r"],
        0.6
    );
}
#[test]
fn imported_original_is_read_back_and_metadata_survives_storage() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    let raw=serde_json::json!({"schema":18,"economyVersion":17,"future":{"keep":[1,2,3]},"designs":{"d9":{"name":"测试九阶","rev":7,"doc":doc(0.7),"futureField":true}}}).to_string();
    runtime
        .dispatch(GameCommand::ImportText(raw.clone()))
        .unwrap();
    wait(&runtime, |s| s.revision == 1 && !s.busy);
    drop(runtime);
    let connection = rusqlite::Connection::open(dir.0.join("sigilwright.sqlite3")).unwrap();
    let archived: Vec<u8> = connection
        .query_row("SELECT raw FROM originals", [], |r| r.get(0))
        .unwrap();
    assert_eq!(archived, raw.as_bytes());
    let text: String = connection
        .query_row("SELECT payload FROM project", [], |r| r.get(0))
        .unwrap();
    let persisted: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        persisted["source"]["future"]["keep"],
        serde_json::json!([1, 2, 3])
    );
    assert_eq!(persisted["source"]["designs"]["d9"]["futureField"], true);
    drop(connection);
}
#[test]
fn malformed_import_and_invalid_edit_leave_current_document_intact() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    runtime
        .dispatch(GameCommand::ReplaceDocument(doc(0.8)))
        .unwrap();
    wait(&runtime, |s| s.revision == 1 && !s.busy);
    runtime
        .dispatch(GameCommand::ImportText("SW1.broken".into()))
        .unwrap();
    let start = Instant::now();
    loop {
        if runtime
            .poll_events()
            .iter()
            .any(|e| matches!(e, RuntimeEvent::Error(_)))
        {
            break;
        }
        assert!(start.elapsed() < Duration::from_secs(3));
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(runtime.snapshot().revision, 1);
    assert_eq!(runtime.snapshot().document.shapes[0].p["r"], 0.8);
}
#[test]
fn only_one_writer_opens_a_data_directory() {
    let dir = Directory::new();
    let first = Runtime::spawn(&dir.0).unwrap();
    assert!(Runtime::spawn(&dir.0).is_err());
    drop(first);
    assert!(Runtime::spawn(&dir.0).is_ok());
}
#[test]
fn shutdown_flushes_the_final_revision_after_queued_saves() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    runtime
        .dispatch(GameCommand::ReplaceDocument(doc(0.3)))
        .unwrap();
    wait(&runtime, |s| s.revision == 1);
    for _ in 0..4 {
        runtime.dispatch(GameCommand::Save).unwrap();
    }
    runtime
        .dispatch(GameCommand::ReplaceDocument(doc(0.9)))
        .unwrap();
    wait(&runtime, |s| {
        s.document.shapes.first().is_some_and(|s| s.p["r"] == 0.9)
    });
    drop(runtime);
    let runtime = Runtime::spawn(&dir.0).unwrap();
    assert_eq!(runtime.snapshot().document.shapes[0].p["r"], 0.9);
}

#[test]
fn failed_transaction_preserves_a_loadable_recovery_archive() {
    let dir = Directory::new();
    let runtime = Runtime::spawn(&dir.0).unwrap();
    runtime
        .dispatch(GameCommand::ReplaceDocument(doc(0.67)))
        .unwrap();
    wait(&runtime, |s| s.revision == 1 && !s.busy);
    let db = rusqlite::Connection::open(dir.0.join("sigilwright.sqlite3")).unwrap();
    db.execute_batch("CREATE TRIGGER fail_save BEFORE INSERT ON project BEGIN SELECT RAISE(ABORT,'forced write failure'); END;").unwrap();
    drop(db);
    runtime.dispatch(GameCommand::Save).unwrap();
    wait(&runtime, |s| s.status.contains("forced write failure"));
    drop(runtime);
    let recovery = std::fs::read_dir(&dir.0)
        .unwrap()
        .map(|e| e.unwrap().path())
        .find(|p| {
            p.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("sigilwright.recovery-")
        })
        .expect("recoverable final state");
    let archive: serde_json::Value =
        serde_json::from_slice(&std::fs::read(&recovery).unwrap()).unwrap();
    assert_eq!(archive["project"]["document"]["shapes"][0]["p"]["r"], 0.67);
    let db = rusqlite::Connection::open(dir.0.join("sigilwright.sqlite3")).unwrap();
    db.execute_batch("DROP TRIGGER fail_save").unwrap();
    drop(db);
    let restored = Runtime::spawn(&dir.0).unwrap();
    restored
        .dispatch(GameCommand::ImportFile(recovery))
        .unwrap();
    let view = wait(&restored, |s| s.revision == 1 && !s.busy);
    assert_eq!(view.document.shapes[0].p["r"], 0.67);
}
