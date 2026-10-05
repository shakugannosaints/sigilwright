// Benchmark-only ABI: packed f64 inputs, u8 membership matrix, f64 projected xy.
// No production code uses this module. Build with rustc --target wasm32-unknown-unknown.
#[no_mangle]
pub extern "C" fn alloc(bytes: usize) -> *mut u8 {
    let layout = std::alloc::Layout::from_size_align(bytes.max(1), 8).unwrap();
    unsafe { std::alloc::alloc(layout) }
}
#[no_mangle]
pub unsafe extern "C" fn release(ptr: *mut u8, bytes: usize) {
    std::alloc::dealloc(ptr, std::alloc::Layout::from_size_align(bytes.max(1), 8).unwrap());
}
#[no_mangle]
pub unsafe extern "C" fn membership(points: *const f64, np: usize, lines: *const f64, nl: usize, tol: f64, output: *mut u8) {
    let p = std::slice::from_raw_parts(points, np * 2);
    let ls = std::slice::from_raw_parts(lines, nl * 5);
    let out = std::slice::from_raw_parts_mut(output, np * nl);
    for li in 0..nl {
        let c = &ls[li * 5..li * 5 + 5];
        let seg = c[0] == 0.0;
        let (ax, ay) = (c[1], c[2]);
        let (dx, dy) = if seg { (c[3] - ax, c[4] - ay) } else { (c[3], c[4]) };
        let l2 = dx * dx + dy * dy;
        for i in 0..np {
            let (x, y) = (p[i * 2], p[i * 2 + 1]);
            let dst = &mut out[li * np + i];
            *dst = 0;
            if seg && (x < ax.min(c[3]) - tol - 1e-9 || x > ax.max(c[3]) + tol + 1e-9 || y < ay.min(c[4]) - tol - 1e-9 || y > ay.max(c[4]) + tol + 1e-9) { continue; }
            let t = if seg {
                if l2 < 1e-14 { 0.0 } else { (((x - ax) * dx + (y - ay) * dy) / l2).clamp(0.0, 1.0) }
            } else { ((x - ax) * dx + (y - ay) * dy).max(0.0) };
            // Match closestOnSegment's degenerate return exactly.
            let (qx, qy) = if seg && l2 < 1e-14 { (ax, ay) } else { (ax + dx * t, ay + dy * t) };
            if (x - qx).hypot(y - qy) <= tol { *dst = 1; }
        }
    }
}
#[no_mangle]
pub unsafe extern "C" fn project(points: *const f64, n: usize, a: f64, b: f64, x: f64, y: f64, out: *mut f64) {
    let p = std::slice::from_raw_parts(points, n * 2);
    let o = std::slice::from_raw_parts_mut(out, n * 2);
    for i in 0..n {
        o[i * 2] = x + a * p[i * 2] - b * p[i * 2 + 1];
        o[i * 2 + 1] = y + b * p[i * 2] + a * p[i * 2 + 1];
    }
}

// CSR output avoids allocating/copying/scanning the dense membership matrix.
#[no_mangle]
pub unsafe extern "C" fn membership_csr(points: *const f64, np: usize, lines: *const f64, nl: usize, tol: f64, output: *mut u32) -> usize {
    let p = std::slice::from_raw_parts(points, np * 2);
    let ls = std::slice::from_raw_parts(lines, nl * 5);
    let mut count = 0;
    *output = 0;
    for li in 0..nl {
        let c = &ls[li * 5..li * 5 + 5];
        let seg = c[0] == 0.0;
        let (ax, ay) = (c[1], c[2]);
        let (dx, dy) = if seg { (c[3] - ax, c[4] - ay) } else { (c[3], c[4]) };
        let l2 = dx * dx + dy * dy;
        for i in 0..np {
            let (x, y) = (p[i * 2], p[i * 2 + 1]);
            if seg && (x < ax.min(c[3]) - tol - 1e-9 || x > ax.max(c[3]) + tol + 1e-9 || y < ay.min(c[4]) - tol - 1e-9 || y > ay.max(c[4]) + tol + 1e-9) { continue; }
            let t = if seg {
                if l2 < 1e-14 { 0.0 } else { (((x - ax) * dx + (y - ay) * dy) / l2).clamp(0.0, 1.0) }
            } else { ((x - ax) * dx + (y - ay) * dy).max(0.0) };
            let (qx, qy) = if seg && l2 < 1e-14 { (ax, ay) } else { (ax + dx * t, ay + dy * t) };
            if (x - qx).hypot(y - qy) <= tol { *output.add(nl + 1 + count) = i as u32; count += 1; }
        }
        *output.add(li + 1) = count as u32;
    }
    count
}

static mut RESULT_LEN: usize = 0;
#[no_mangle]
pub unsafe extern "C" fn result_len() -> usize { RESULT_LEN }

// Numeric interstice prototype: point deduplication remains the production JS
// predicate, then membership, edge ownership and polygon enumeration run here.
// Fixed records: k,cx,cy,r, six point indices, six owner line indices.
#[no_mangle]
pub unsafe extern "C" fn solve(points: *const f64, np: usize, lines: *const f64, nl: usize, prims: *const f64, nprim: usize, turns: *const f64, nturn: usize, tol: f64, precision: f64) -> *mut f64 {
    use std::collections::{HashMap, HashSet};
    let p = std::slice::from_raw_parts(points, np * 2);
    let ls = std::slice::from_raw_parts(lines, nl * 5);
    let ps = std::slice::from_raw_parts(prims, nprim * 4);
    let ts = std::slice::from_raw_parts(turns, nturn * 5);
    let mut share: HashMap<usize, usize> = HashMap::new();
    let mut edges = Vec::new();
    for li in 0..nl {
        let c = &ls[li * 5..li * 5 + 5];
        let seg = c[0] == 0.0;
        let (ax, ay) = (c[1], c[2]);
        let (dx, dy) = if seg { (c[3] - ax, c[4] - ay) } else { (c[3], c[4]) };
        let l2 = dx * dx + dy * dy;
        let mut on = Vec::new();
        for i in 0..np {
            let (x, y) = (p[i * 2], p[i * 2 + 1]);
            if seg && (x < ax.min(c[3]) - tol - 1e-9 || x > ax.max(c[3]) + tol + 1e-9 || y < ay.min(c[4]) - tol - 1e-9 || y > ay.max(c[4]) + tol + 1e-9) { continue; }
            let t = if seg { if l2 < 1e-14 { 0.0 } else { (((x-ax)*dx+(y-ay)*dy)/l2).clamp(0.0,1.0) } } else { ((x-ax)*dx+(y-ay)*dy).max(0.0) };
            let (qx,qy) = if seg && l2 < 1e-14 { (ax,ay) } else { (ax+dx*t,ay+dy*t) };
            if (x-qx).hypot(y-qy) <= tol { on.push(i); }
        }
        for a in 0..on.len() { for b in a+1..on.len() {
            let key = on[a]*np+on[b];
            if let std::collections::hash_map::Entry::Vacant(e) = share.entry(key) { e.insert(li); edges.push(key); }
        }}
    }
    let minx = (0..np).map(|i|(p[i*2]/tol).floor() as i32).min().unwrap_or(0)-1;
    let maxx = (0..np).map(|i|(p[i*2]/tol).floor() as i32).max().unwrap_or(0)+1;
    let miny = (0..np).map(|i|(p[i*2+1]/tol).floor() as i32).min().unwrap_or(0)-1;
    let maxy = (0..np).map(|i|(p[i*2+1]/tol).floor() as i32).max().unwrap_or(0)+1;
    let (width,height) = ((maxx-minx+1) as usize,(maxy-miny+1) as usize);
    // Benchmark fixtures are finite ward geometry. Oversized domains fall back
    // to the exact linear scan; this is not a production replacement.
    let dense = width.checked_mul(height).is_some_and(|n|n<=1_100_000);
    let mut grid = if dense { vec![Vec::<usize>::new();width*height] } else { Vec::new() };
    if dense { for i in 0..np {
        let gx = (p[i*2]/tol).floor() as i32-minx;
        let gy = (p[i*2+1]/tol).floor() as i32-miny;
        grid[gx as usize*height+gy as usize].push(i);
    }}
    let find = |x:f64,y:f64| -> Option<usize> {
        let within = |i:usize| { let dx=x-p[i*2];let dy=y-p[i*2+1];dx.abs()<=tol&&dy.abs()<=tol&&dx.hypot(dy)<=tol };
        if !dense { return (0..np).find(|&i|within(i)); }
        let gx=(x/tol).floor() as i32-minx;let gy=(y/tol).floor() as i32-miny;
        if gx<0||gy<0||gx>=width as i32||gy>=height as i32{return None;}
        let mut first=None;
        for dx in -1..=1 { for dy in -1..=1 {
            let nx=gx+dx;let ny=gy+dy;
            if nx<0||ny<0||nx>=width as i32||ny>=height as i32{continue;}
            for &i in &grid[nx as usize*height+ny as usize]{if first.is_none_or(|f|i<f)&&within(i){first=Some(i);}}
        }}
        first
    };
    let edge = |a:usize,b:usize|share.get(&(a.min(b)*np+a.max(b))).copied();
    let mut seen=HashSet::new();let mut output=Vec::new();
    for key in edges {
        let (i,j)=(key/np,key%np);
        let length=(p[i*2]-p[j*2]).hypot(p[i*2+1]-p[j*2+1]);
        for ti in 0..nturn {
            let t=&ts[ti*5..ti*5+5];let k=t[0] as usize;let(c,s)=(t[1],t[2]);
            if length*t[4]+t[3]<precision-1e-9{continue;}
            let mut idx=[0usize;6];idx[0]=i;idx[1]=j;let mut ok=true;
            for n in 2..k {
                let (a,b)=(idx[n-2],idx[n-1]);let dx=p[b*2]-p[a*2];let dy=p[b*2+1]-p[a*2+1];
                let next=find(p[b*2]+(0.0+dx*c-dy*s),p[b*2+1]+(0.0+dx*s+dy*c));
                match next {Some(q) if !idx[..n].contains(&q)&&edge(idx[n-1],q).is_some()=>idx[n]=q,_=>{ok=false;break;}}
            }
            if !ok{continue;}
            let mut used=[0usize;6];for n in 0..k{if let Some(l)=edge(idx[n],idx[(n+1)%k]){used[n]=l}else{ok=false;break;}}
            if !ok{continue;}
            let mut cx=0.0;let mut cy=0.0;for &q in &idx[..k]{cx+=p[q*2];cy+=p[q*2+1];}cx/=k as f64;cy/=k as f64;
            let r=(cx-p[idx[0]*2]).hypot(cy-p[idx[0]*2+1]);if r<precision-1e-9{continue;}
            let sig=(k,((cx/tol)+0.5).floor() as i64,((cy/tol)+0.5).floor() as i64,((r/tol)+0.5).floor() as i64);
            if !seen.insert(sig){continue;}
            if (0..nprim).any(|pi|{let v=&ps[pi*4..pi*4+4];v[0]==k as f64&&(v[1]-cx).hypot(v[2]-cy)<=tol&&(v[3]-r).abs()<=tol}){continue;}
            output.extend_from_slice(&[k as f64,cx,cy,r]);
            output.extend(idx.iter().map(|&q|q as f64));output.extend(used.iter().map(|&l|l as f64));
        }
    }
    RESULT_LEN=output.len();Box::into_raw(output.into_boxed_slice()) as *mut f64
}
