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
        Some("inspect") | Some("bench") | Some("fresh-chain") | Some("share")
        | Some("physical") => {
            let path = args.get(1).ok_or("需要图稿／存档文件路径")?;
            let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
            let imported = exchange::import_text(&raw)?;
            let library: BTreeMap<_, _> = imported
                .documents
                .iter()
                .map(|(id, _, doc)| (id.clone(), doc.clone()))
                .collect();
            if args[0] == "physical" {
                use sigil_core::{
                    contour::GeometryWork,
                    features::{FeatureContext, anchored_shapes, build_features},
                    geometry::resolve_document,
                    ink::shape_paths,
                    regions::{region_geometry, region_rotations},
                    symmetry::SymmetryEngine,
                };
                let precision = args
                    .get(2)
                    .map(|v| v.parse::<f64>())
                    .transpose()
                    .map_err(|e| e.to_string())?
                    .unwrap_or(0.12);
                let cancel = AtomicBool::new(false);
                let mut reports = Vec::new();
                for (id, name, doc) in &imported.documents {
                    let start = std::time::Instant::now();
                    let resolved = resolve_document(doc, &cancel)?;
                    let f = build_features(
                        &resolved,
                        &FeatureContext {
                            precision,
                            sub: None,
                        },
                        sigil_core::math::EPS,
                        &cancel,
                    )?;
                    let mut paths = Vec::new();
                    let mut seen = Vec::new();
                    for source in f.active_shapes() {
                        for id in f
                            .aliases
                            .get(&source.id)
                            .cloned()
                            .unwrap_or_else(|| vec![source.id.clone()])
                        {
                            if seen.contains(&id) {
                                continue;
                            }
                            seen.push(id.clone());
                            if let Some(shape) = f.paint.get(&id).or_else(|| f.src.get(&id)) {
                                paths.extend(shape_paths(shape)?);
                            }
                        }
                    }
                    let axes = if let Some(body) = &f.geometry {
                        SymmetryEngine::default().reflection_axes(
                            body,
                            &mut GeometryWork::new(Some(&cancel), 20_000_000),
                        )?
                    } else {
                        vec![]
                    };
                    let physical =
                        region_geometry(&paths, f.boundaries.outlines.clone(), &axes, &cancel)?;
                    let rotations = region_rotations(&physical, &cancel)?;
                    reports.push(serde_json::json!({"id":id,"name":name,"elapsedMs":start.elapsed().as_secs_f64()*1000.0,"shapes":f.shapes,"active":f.active_shapes().map(|s|&s.id).collect::<Vec<_>>(),"aliases":f.aliases,"junctions":f.points,"anchored":anchored_shapes(&f).iter().map(|s|&s.id).collect::<Vec<_>>(),"symmetry":f.geometry.as_ref().map(|g|serde_json::json!({"order":g.order,"continuous":g.order.is_infinite(),"axis":g.axis,"reflectionAxes":axes})),"boundaries":f.boundaries,"physical":physical,"regionRotations":rotations}));
                }
                println!("{}",serde_json::to_string_pretty(&serde_json::json!({"sourceCommit":sigil_core::SOURCE_COMMIT,"algorithmVersion":sigil_core::ALGORITHM_VERSION,"scope":"Resolved ordinary drawing physical facts; rule rewards and campaign economy are separate","economySupported":false,"reports":reports})).map_err(|e|e.to_string())?);
                return Ok(());
            }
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
        Some("ley") => {
            let raw = std::fs::read_to_string(args.get(1).ok_or("需要地脉请求 JSON 文件")?)
                .map_err(|e| e.to_string())?;
            let request: serde_json::Value =
                serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let state = serde_json::from_value(request.get("state").cloned().ok_or("缺少 state")?)
                .map_err(|e| e.to_string())?;
            let points = serde_json::from_value::<Vec<sigil_core::ley::LeyPoint>>(
                request.get("points").cloned().ok_or("缺少 points")?,
            )
            .map_err(|e| e.to_string())?;
            let context = if let Some(value) = request.get("context") {
                serde_json::from_value(value.clone()).map_err(|e| e.to_string())?
            } else {
                sigil_core::ley::LeyContext::default()
            };
            let result =
                sigil_core::ley::analyze_ley(&state, &points, &context, &AtomicBool::new(false))?;
            println!(
                "{}",
                serde_json::to_string_pretty(&result).map_err(|e| e.to_string())?
            );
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
            "sigil-tools inspect FILE | physical FILE [PRECISION] | ley REQUEST.json | bench FILE [SAMPLES] | fresh-chain FILE [SECONDS] | share FILE | number VALUE | backup-list DATABASE | backup-export DATABASE SHA256 OUTPUT"
        ),
    }
    Ok(())
}
