use crossbeam_channel::{Receiver, Sender, bounded};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sigil_core::document::SigilDoc;
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    thread,
};

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Project {
    pub source: Value,
    pub document: SigilDoc,
    pub library: BTreeMap<String, SigilDoc>,
    pub names: BTreeMap<String, String>,
    pub selected: Option<String>,
    pub revision: u64,
}

enum Request {
    Load(Sender<Result<Option<Project>, String>>),
    Backup(String, Sender<Result<(), String>>),
    Save(Project, Sender<Result<u64, String>>),
}

pub(crate) struct Storage {
    tx: Sender<Request>,
    thread: Option<thread::JoinHandle<()>>,
    pub path: PathBuf,
    _lock: std::fs::File,
}
fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

impl Storage {
    pub fn start(dir: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(dir).map_err(|e| format!("数据目录: {e}"))?;
        let lock = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(dir.join("session.lock"))
            .map_err(|e| e.to_string())?;
        fs2::FileExt::try_lock_exclusive(&lock)
            .map_err(|e| format!("数据目录已有运行中的实例: {e}"))?;
        let path = dir.join("sigilwright.sqlite3");
        let open_path = path.clone();
        let (tx, rx) = bounded(4);
        let (ready_tx, ready_rx) = bounded(1);
        let thread=thread::Builder::new().name("sigil-storage".into()).spawn(move|| {
            let opened=(|| -> Result<Connection,String> {
                let c=Connection::open(&open_path).map_err(|e|e.to_string())?;
                c.busy_timeout(std::time::Duration::from_secs(3)).map_err(|e|e.to_string())?;
                let version:i64=c.query_row("PRAGMA user_version",[],|r|r.get(0)).map_err(|e|e.to_string())?;
                if version>1 {return Err(format!("原生存储版本 {version} 需要更新程序"));}
                c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
                    CREATE TABLE IF NOT EXISTS project (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);
                    CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, hash TEXT NOT NULL, payload TEXT NOT NULL);
                    CREATE TABLE IF NOT EXISTS originals (hash TEXT PRIMARY KEY, raw BLOB NOT NULL, created INTEGER NOT NULL DEFAULT(unixepoch()));
                    PRAGMA user_version=1;").map_err(|e|e.to_string())?;
                Ok(c)
            })();
            match opened {
                Err(e)=>{let _=ready_tx.send(Err(e));},
                Ok(mut c)=> {
                    let _=ready_tx.send(Ok(()));
                    while let Ok(req)=rx.recv() {match req {
                        Request::Load(reply)=>{let _=reply.send(load(&c));},
                        Request::Backup(raw,reply)=>{let _=reply.send(backup(&mut c,&raw));},
                        Request::Save(project,reply)=>{let _=reply.send(save(&mut c,project));},
                    }}
                    let _=c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)");
                }
            }
        }).map_err(|e|e.to_string())?;
        ready_rx.recv().map_err(|e| e.to_string())??;
        Ok(Self {
            tx,
            thread: Some(thread),
            path,
            _lock: lock,
        })
    }
    pub fn load(&self) -> Result<Option<Project>, String> {
        let (tx, rx) = bounded(1);
        self.tx.send(Request::Load(tx)).map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?
    }
    pub fn backup(&self, raw: String) -> Result<(), String> {
        let (tx, rx) = bounded(1);
        self.tx
            .send(Request::Backup(raw, tx))
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?
    }
    pub fn save(&self, project: Project) -> Result<Receiver<Result<u64, String>>, String> {
        let (tx, rx) = bounded(1);
        self.tx
            .try_send(Request::Save(project, tx))
            .map_err(|e| e.to_string())?;
        Ok(rx)
    }
    pub fn flush(&self, project: Project) -> Result<u64, String> {
        let (tx, rx) = bounded(1);
        self.tx
            .send(Request::Save(project, tx))
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?
    }
}
impl Drop for Storage {
    fn drop(&mut self) {
        let (replacement, _) = bounded(1);
        drop(std::mem::replace(&mut self.tx, replacement));
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}
fn backup(c: &mut Connection, raw: &str) -> Result<(), String> {
    let hash = digest(raw.as_bytes());
    let tx = c.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT OR IGNORE INTO originals(hash,raw) VALUES(?1,?2)",
        params![hash, raw.as_bytes()],
    )
    .map_err(|e| e.to_string())?;
    let read: Vec<u8> = tx
        .query_row("SELECT raw FROM originals WHERE hash=?1", [&hash], |r| {
            r.get(0)
        })
        .map_err(|e| e.to_string())?;
    if read != raw.as_bytes() {
        return Err("原始备份回读不一致".into());
    }
    tx.commit().map_err(|e| e.to_string())
}
fn save(c: &mut Connection, mut p: Project) -> Result<u64, String> {
    let revision = p.revision;
    let tx = c.transaction().map_err(|e| e.to_string())?;
    for (id, doc) in &p.library {
        let text = serde_json::to_string(doc).map_err(|e| e.to_string())?;
        let hash = digest(text.as_bytes());
        tx.execute("INSERT INTO documents(id,hash,payload) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET hash=excluded.hash,payload=excluded.payload WHERE documents.hash != excluded.hash",params![id,hash,text]).map_err(|e|e.to_string())?;
    }
    let stale: Vec<String> = {
        let mut stmt = tx
            .prepare("SELECT id FROM documents")
            .map_err(|e| e.to_string())?;
        stmt.query_map([], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|e| e.to_string())?
    };
    for id in stale {
        if !p.library.contains_key(&id) {
            tx.execute("DELETE FROM documents WHERE id=?1", [id])
                .map_err(|e| e.to_string())?;
        }
    }
    // Bodies live in their own rows; metadata preserves fields for future migration.
    if let Some(ds) = p.source.get_mut("designs").and_then(Value::as_object_mut) {
        for (_, d) in ds {
            if let Some(o) = d.as_object_mut() {
                o.remove("doc");
            }
        }
    }
    p.library.clear();
    let payload = serde_json::to_string(&p).map_err(|e| e.to_string())?;
    tx.execute("INSERT INTO project(id,payload) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",[payload]).map_err(|e|e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(revision)
}
fn load(c: &Connection) -> Result<Option<Project>, String> {
    use rusqlite::OptionalExtension;
    let snapshot = c.unchecked_transaction().map_err(|e| e.to_string())?;
    let c = &snapshot;
    let text: Option<String> = c
        .query_row("SELECT payload FROM project WHERE id=1", [], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    let Some(text) = text else { return Ok(None) };
    let mut p: Project = serde_json::from_str(&text).map_err(|e| format!("原生存档: {e}"))?;
    let mut stmt = c
        .prepare("SELECT id,hash,payload FROM documents")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    for row in rows {
        let (id, hash, text) = row.map_err(|e| e.to_string())?;
        if digest(text.as_bytes()) != hash {
            return Err(format!("图稿 {id} 校验失败"));
        }
        let doc: SigilDoc = serde_json::from_str(&text).map_err(|e| format!("图稿 {id}: {e}"))?;
        if let Some(meta) = p.source.get_mut("designs").and_then(|v| v.get_mut(&id)) {
            meta["doc"] = serde_json::to_value(&doc).map_err(|e| e.to_string())?;
        }
        p.library.insert(id, doc);
    }
    Ok(Some(p))
}
