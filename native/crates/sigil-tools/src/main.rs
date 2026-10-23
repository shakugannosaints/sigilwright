use sigil_core::{exchange, geometry::build_scene, number::LayeredNumber};
use std::{collections::BTreeMap, io::Write, sync::atomic::AtomicBool};

fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1)
    }
}
fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("inspect") | Some("bench") | Some("fresh-chain") | Some("share") => {
            let path = args.get(1).ok_or("需要图稿／存档文件路径")?;
            let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
            let imported = exchange::import_text(&raw)?;
            let library: BTreeMap<_, _> = imported
                .documents
                .iter()
                .map(|(id, _, doc)| (id.clone(), doc.clone()))
                .collect();
            if args[0] == "share" {
                let (id, name, doc) = imported.documents.first().ok_or("需要图稿")?;
                let names = imported
                    .documents
                    .iter()
                    .map(|(id, name, _)| (id.clone(), name.clone()))
                    .collect();
                let code = if doc.shapes.iter().any(|s| s.prim == "sub") {
                    exchange::export_package(name, id, &library, &names)?
                } else {
                    exchange::export_design(name, doc)?
                };
                println!("{code}");
                return Ok(());
            }
            if args[0] == "fresh-chain" {
                let doc = imported
                    .documents
                    .first()
                    .map(|d| &d.2)
                    .ok_or("需要单份三角形图稿")?;
                let seconds = args
                    .get(2)
                    .map(|v| v.parse::<f64>())
                    .transpose()
                    .map_err(|e| e.to_string())?
                    .unwrap_or(1.0);
                let result = sigil_core::fresh_chain::fresh_triangle_chain(doc, seconds)
                    .map_err(|e| e.to_string())?;
                println!("{}", serde_json::to_string_pretty(&result).unwrap());
                return Ok(());
            }
            let samples = if args[0] == "bench" {
                args.get(2)
                    .map(|v| v.parse::<usize>())
                    .transpose()
                    .map_err(|e| e.to_string())?
                    .unwrap_or(20)
                    .clamp(1, 100)
            } else {
                1
            };
            let mut reports = Vec::new();
            for (id, name, doc) in imported.documents {
                let mut times = Vec::new();
                let mut paths = 0;
                let mut points = 0;
                for _ in 0..samples {
                    let start = std::time::Instant::now();
                    let scene = build_scene(&doc, &library, 10, &AtomicBool::new(false))?;
                    times.push(start.elapsed().as_secs_f64() * 1000.0);
                    paths = scene.len();
                    points = scene.iter().map(|p| p.points.len()).sum::<usize>();
                }
                times.sort_by(f64::total_cmp);
                reports.push(serde_json::json!({"id":id,"name":name,"shapes":doc.shapes.len(),"paths":paths,"points":points,"samples":samples,"p50Ms":times[(samples-1)/2],"p95Ms":times[((samples as f64*0.95).ceil() as usize-1).min(samples-1)],"maxMs":times[samples-1]}));
            }
            println!("{}",serde_json::to_string_pretty(&serde_json::json!({"kind":imported.kind,"sourceCommit":sigil_core::SOURCE_COMMIT,"scope":"Display path geometry only; excludes features, rules, economy, UI frames and process startup","reports":reports})).unwrap());
        }
        Some("number") => {
            let n = LayeredNumber::parse(args.get(1).ok_or("需要数值")?)?;
            println!("{n}");
        }
        Some("backup-list") | Some("backup-export") => {
            let path = args.get(1).ok_or("需要 SQLite 数据库路径")?;
            let db = rusqlite::Connection::open_with_flags(
                path,
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            )
            .map_err(|e| e.to_string())?;
            if args[0] == "backup-list" {
                let mut stmt = db
                    .prepare("SELECT hash,length(raw),created FROM originals ORDER BY created DESC")
                    .map_err(|e| e.to_string())?;
                let rows=stmt.query_map([],|r|Ok(serde_json::json!({"sha256":r.get::<_,String>(0)?,"bytes":r.get::<_,u64>(1)?,"created":r.get::<_,u64>(2)?}))).map_err(|e|e.to_string())?.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())?;
                println!("{}", serde_json::to_string_pretty(&rows).unwrap());
            } else {
                let hash = args.get(2).ok_or("需要完整备份 SHA-256")?;
                let out = args.get(3).ok_or("需要导出文件路径")?;
                let raw: Vec<u8> = db
                    .query_row("SELECT raw FROM originals WHERE hash=?1", [hash], |r| {
                        r.get(0)
                    })
                    .map_err(|e| e.to_string())?;
                use sha2::{Digest, Sha256};
                if format!("{:x}", Sha256::digest(&raw)) != *hash {
                    return Err("备份校验失败".into());
                }
                let mut file = std::fs::OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(out)
                    .map_err(|e| e.to_string())?;
                file.write_all(&raw).map_err(|e| e.to_string())?;
                file.sync_all().map_err(|e| e.to_string())?;
                println!("已导出 {} 字节到 {out}", raw.len());
            }
        }
        _ => println!(
            "sigil-tools inspect FILE | bench FILE [SAMPLES] | fresh-chain FILE [SECONDS] | number VALUE | backup-list DATABASE | backup-export DATABASE SHA256 OUTPUT"
        ),
    }
    Ok(())
}
