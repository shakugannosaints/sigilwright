export function pack(points, lines) {
  return { p: Float64Array.from(points.flatMap(p => [p.x, p.y])), l: Float64Array.from(lines.flatMap(c => c.t === 'seg' ? [0, c.a.x, c.a.y, c.b.x, c.b.y] : [1, c.o.x, c.o.y, c.d.x, c.d.y])) };
}
export function flatMembership(p, l, tol, indices = false) {
  const np = p.length / 2, nl = l.length / 5, out = indices ? Array.from({length:nl},()=>[]) : new Uint8Array(np * nl);
  for (let j = 0; j < nl; j++) {
    const k = j * 5, seg = l[k] === 0, ax = l[k+1], ay = l[k+2];
    const dx = seg ? l[k+3]-ax : l[k+3], dy = seg ? l[k+4]-ay : l[k+4], l2 = dx*dx+dy*dy;
    for (let i = 0; i < np; i++) {
      const x=p[i*2], y=p[i*2+1];
      if (seg && (x < Math.min(ax,l[k+3])-tol-1e-9 || x > Math.max(ax,l[k+3])+tol+1e-9 || y < Math.min(ay,l[k+4])-tol-1e-9 || y > Math.max(ay,l[k+4])+tol+1e-9)) continue;
      const t = seg ? l2 < 1e-14 ? 0 : Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l2)) : Math.max(0,(x-ax)*dx+(y-ay)*dy);
      const qx=seg && l2<1e-14 ? ax : ax+dx*t, qy=seg && l2<1e-14 ? ay : ay+dy*t;
      if(Math.hypot(x-qx,y-qy)<=tol){if(indices)out[j].push(i);else out[j*np+i]=1;}
    }
  }
  return out;
}
export function unpack(mask, np, nl) {
  const out=Array.from({length:nl},()=>[]);
  for(let j=0;j<nl;j++)for(let i=0;i<np;i++)if(mask[j*np+i])out[j].push(i);
  return out;
}
export function wasmBridge(instance) {
  const e=instance.exports;
  return {
    memoryBytes:()=>e.memory.buffer.byteLength,
    solve(points,lines,prims,tol,precision) {
      const {p,l}=pack(points,lines.map(l=>l.c));
      const ps=Float64Array.from(prims.flatMap(s=>[s.geom.sides,s.geom.center.x,s.geom.center.y,s.geom.radius??0]));
      const turns=Float64Array.from([3,4,6].flatMap(k=>[1,-1].flatMap(sign=>{
        const angle=sign*Math.PI*2/k,c=Math.cos(angle),s=Math.sin(angle);let prev=0,before=0,sum=0;
        for(let n=2;n<k;n++){const error=Math.hypot(1+c,s)*prev+before+tol;sum+=error;before=prev;prev=error}
        return [k,c,s,sum/k+1e-9,1/(2*Math.sin(Math.PI/k))];
      })));
      const arrays=[p,l,ps,turns],ptrs=arrays.map(a=>e.alloc(a.byteLength));
      arrays.forEach((a,i)=>new Float64Array(e.memory.buffer,ptrs[i],a.length).set(a));
      const op=e.solve(ptrs[0],points.length,ptrs[1],lines.length,ptrs[2],prims.length,ptrs[3],6,tol,precision),len=e.result_len();
      const data=new Float64Array(e.memory.buffer,op,len).slice();if(len)e.release(op,len*8);
      arrays.forEach((a,i)=>e.release(ptrs[i],a.byteLength));
      const out=[];for(let i=0;i<len;i+=16){
        const k=data[i],vertices=Array.from(data.subarray(i+4,i+4+k),j=>points[j]);
        // Preserve JS hypot's last-bit radius and stable descending-radius sort.
        // A one-ulp tie change can alter derived core IDs and decay ownership.
        const center={x:vertices.reduce((n,v)=>n+v.x,0)/k,y:vertices.reduce((n,v)=>n+v.y,0)/k};
        const r=Math.hypot(center.x-vertices[0].x,center.y-vertices[0].y);
        out.push({sides:k,center,r,vertices,lines:[...new Set(Array.from(data.subarray(i+10,i+10+k),j=>lines[j].id))]});
      }
      return out;
    },
    csr(p,l,tol) {
      const np=p.length/2,nl=l.length/5,bytes=(nl+1+np*nl)*4;
      const pp=e.alloc(p.byteLength),lp=e.alloc(l.byteLength),op=e.alloc(bytes);
      new Float64Array(e.memory.buffer,pp,p.length).set(p);new Float64Array(e.memory.buffer,lp,l.length).set(l);
      const count=e.membership_csr(pp,np,lp,nl,tol,op);
      const data=new Uint32Array(e.memory.buffer,op,nl+1+count).slice();
      const out=Array.from({length:nl},(_,j)=>data.subarray(nl+1+data[j],nl+1+data[j+1]));
      e.release(pp,p.byteLength);e.release(lp,l.byteLength);e.release(op,bytes);
      return out;
    },
    membership(p,l,tol) {
      const np=p.length/2,nl=l.length/5;
      const pp=e.alloc(p.byteLength),lp=e.alloc(l.byteLength),op=e.alloc(np*nl);
      new Float64Array(e.memory.buffer,pp,p.length).set(p);
      new Float64Array(e.memory.buffer,lp,l.length).set(l);
      e.membership(pp,np,lp,nl,tol,op);
      const out=new Uint8Array(e.memory.buffer,op,np*nl).slice();
      e.release(pp,p.byteLength);e.release(lp,l.byteLength);e.release(op,np*nl);
      return out;
    },
    resident(p,l) {
      const np=p.length/2,nl=l.length/5;
      const pp=e.alloc(p.byteLength),lp=e.alloc(l.byteLength),op=e.alloc(np*nl);
      new Float64Array(e.memory.buffer,pp,p.length).set(p);new Float64Array(e.memory.buffer,lp,l.length).set(l);
      return {run:tol=>{e.membership(pp,np,lp,nl,tol,op);return new Uint8Array(e.memory.buffer,op,np*nl)},dispose:()=>{e.release(pp,p.byteLength);e.release(lp,l.byteLength);e.release(op,np*nl)}};
    },
    projector(p) {
      const pp=e.alloc(p.byteLength),op=e.alloc(p.byteLength);
      new Float64Array(e.memory.buffer,pp,p.length).set(p);
      return {run:(a,b,x,y)=>{e.project(pp,p.length/2,a,b,x,y,op);return new Float64Array(e.memory.buffer,op,p.length)},dispose:()=>{e.release(pp,p.byteLength);e.release(op,p.byteLength)}};
    },
  };
}
export function stats(times){const sorted=[...times].sort((a,b)=>a-b);return {n:times.length,medianMs:sorted[Math.floor(sorted.length/2)],minMs:sorted[0],maxMs:sorted.at(-1)};}
