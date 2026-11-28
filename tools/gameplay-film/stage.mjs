// Prepare isolated progression saves and the workbench used by the camera.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'

export const filmLocale=process.env.FILM_LOCALE ?? 'zh-CN'
assert(['zh-CN','en-US'].includes(filmLocale),'FILM_LOCALE must be zh-CN or en-US')
export const designNames=filmLocale==='en-US'
  ? {rosette:'Six-Petal Rosette', flame:'Sixfold Flame Wheel', host:'Seven-Star Wheel', stone:'Stone Court', wind:'Eightfold Gale Wheel', amp:'Concentric Amplifier'}
  : {rosette:'六瓣星轮', flame:'六重炎轮', host:'七曜轮', stone:'方庭磐阵', wind:'八方岚轮', amp:'同心增幅阵'}

function moduleHost(root, cacheDir) {
  return createServer({
    root, cacheDir, configFile: false, appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
}

// Choose points on the player's saved drawing. Every bucket stroke is then made in game.
export async function paletteFor(root, cacheDir, doc) {
  const vite = await moduleHost(root, cacheDir)
  try {
    await vite.ssrLoadModule('/src/content/index.ts')
    const { paintFaces, faceAt } = await vite.ssrLoadModule('/src/core/paint/areas.ts')
    const geometry = paintFaces(doc)
    const used = new Set(), targets = []
    const directions = [1.35, 0, -2.3, 2.7, -1.18, .5, 1.9, -.6]
    const turn = (p, a) => ({
      x: p.x * Math.cos(a) - p.y * Math.sin(a),
      y: p.x * Math.sin(a) + p.y * Math.cos(a),
    })
    for (const face of [...geometry.regions].sort((a, b) => b.area - a.area)) {
      const p = face.center, r = Math.hypot(p.x, p.y)
      if (r > .88 || r < .09 || face.area < .001 || used.has(face.id)) continue
      if (faceAt(geometry, p)?.id !== face.id) continue
      const orbit = Array.from({ length: 6 }, (_, i) => turn(p, i * Math.PI / 3))
      const members = orbit.map(point => faceAt(geometry, point))
      if (members.some(f => !f || used.has(f.id)) || new Set(members.map(f => f.id)).size !== 6) continue

      // Leave clearance around native pointer coordinates on either side of each boundary.
      const clear = orbit.every((point, i) => [[.016, 0], [-.016, 0], [0, .016], [0, -.016]].every(
        ([dx, dy]) => faceAt(geometry, { x: point.x + dx, y: point.y + dy })?.id === members[i].id
      ))
      if (!clear) continue
      members.forEach(f => used.add(f.id))
      const angle = directions[targets.length]
      const weight = p => p.x * Math.cos(angle) + p.y * Math.sin(angle)
      targets.push(orbit.reduce((a, b) => weight(b) > weight(a) ? b : a))
      if (targets.length === directions.length) break
    }
    assert(targets.length >= 5, 'The work needs at least five paintable face orbits')
    return targets
  } finally { await vite.close() }
}

export async function midgame(root, cacheDir, showcase = false, savedChild, scene = 'nest') {
  const vite = await moduleHost(root,cacheDir)
  try {
    await vite.ssrLoadModule('/src/content/index.ts')
    const { Game } = await vite.ssrLoadModule('/src/core/economy/game.ts')
    const { serialize } = await vite.ssrLoadModule('/src/core/save/save.ts')
    const { emptyDoc } = await vite.ssrLoadModule('/src/core/sigil/types.ts')
    const { addShape } = await vite.ssrLoadModule('/src/core/sigil/ops.ts')
    const { R } = await vite.ssrLoadModule('/src/core/registry/index.ts')
    const game = new Game()
    const state = game.state
    state.ward = 3
    state.flags.started = 1
    state.flags.altar = 1
    state.life.playTime = 3600
    state.research = ['r.square', 'r.hex', 'r.segment', 'r.ray', 'r.splitter', 'r.merger', 'r.amplifier']
    state.techniques = ['t.rotate', 't.mirror', 't.symbrush']
    for (const rule of R.rules.all()) if ((rule.tier ?? 1) <= 2) state.rules[rule.id]='mastered'
    state.upgrades['u.capacity'] = 24
    state.upgrades['u.slots'] = 4
    game.invalidate()
    assert(game.isUnlocked('tool', 'symbrush'))
    const make = (doc, kind, params) => addShape(doc, kind, params).doc
    const core = (kind, r) => make(make(emptyDoc(), kind, { cx:0, cy:0, R:r, rot:Math.PI / 2 }), 'circle', { cx:0, cy:0, r })
    let studioArt = core('tri', .76)
    if (showcase) {
      state.ward = 5
      state.life.reforges = 1
      state.research.push('r.ley','r.ley2','r.ley.orbit','r.coating.entry','r.coating.tool.fill','r.coating.law.coreRegion','r.coating.color.water','r.coating.color.wind','r.coating.color.earth')
      state.res.stardust = state.res.stardust.add(100)
      game.invalidate()
      for (const id of ['s.dawn','s.ward','s.ink','s.k1']) assert(game.lightStar(id), id)
    }
    if(savedChild) {
      studioArt = savedChild
    } else if(showcase && scene !== 'drawing') {
      const { paintFaces, faceAt, regionFill, fillArea } = await vite.ssrLoadModule('/src/core/paint/areas.ts')
      const { editStroke } = await vite.ssrLoadModule('/src/core/paint/drawing.ts')
      studioArt = emptyDoc()
      const shape = (kind, params, color) => {
        studioArt = make(studioArt, kind, params)
        if (color) studioArt = editStroke(studioArt, [studioArt.shapes.at(-1).id], [{from:0,to:1}], color)
      }
      for (const r of [.12,.29,.78,.84,.91]) shape('circle',{cx:0,cy:0,r},r === .84 ? 'earth' : 'water')
      for (const rot of [Math.PI/2,-Math.PI/2]) shape('tri',{cx:0,cy:0,R:.84,rot},'fire')
      for (const R of [.35,.91]) shape('hex',{cx:0,cy:0,R,rot:Math.PI/2},'earth')
      for (let i=0;i<6;i++) {
        const theta = (i/3+.5)*Math.PI, x=Math.cos(theta), y=Math.sin(theta)
        shape('circle',{cx:.49*x,cy:.49*y,r:.28},'wind')
        shape('circle',{cx:.835*x,cy:.835*y,r:.035},'earth')
      }
      // Sample the interior of each face, far from its boundary. Select the largest
      // sixfold orbits, so a paint click has the same six targets in all four skins.
      const geometry = paintFaces(studioArt)
      const area = p => faceAt(geometry,p)
      const seen = new Set(), groups = []
      for (const region of [...geometry.regions].sort((a,b)=>b.area-a.area)) {
        if (seen.has(region.id) || region.area<.002 || area(region.center)?.id!==region.id) continue
        const {x,y}=region.center
        if (Math.hypot(x,y)>.86) continue
        const orbit = Array.from({length:6},(_,i)=>{
          const s=Math.sin(i*Math.PI/3), c=Math.cos(i*Math.PI/3)
          return {x:c*x-s*y,y:s*x+c*y}
        })
        const faces=orbit.map(area)
        if(faces.some(f=>!f) || new Set(faces.map(f=>f.id)).size!==6) continue
        faces.forEach(f=>seen.add(f.id))
        groups.push({orbit,faces})
      }
      assert(groups.length>=6, 'Rosette needs six independently paintable orbits')
      groups.slice(3,10).forEach(({faces},i)=>{
        for (const f of faces) studioArt = fillArea(studioArt,regionFill(geometry,f),['earth','water','fire','wind'][i%4])
      })
      studioArt = fillArea(studioArt,regionFill(geometry,area({x:0,y:0})),'earth')
    }
    const crown = game.createDesign(showcase ? designNames.rosette : designNames.flame, studioArt)
    if(scene==='circuit'){
      game.setBlueprint({nodes:[],links:[]})
      const source=game.addNode('sigil',0,0,crown,{combined:1})
      const sink=game.addNode('condenser',332,58)
      assert(source && sink && game.rate('mana').eq(0))
      return {save:serialize(state),crown,source,sink}
    }
    if(savedChild && scene==='nest'){
      state.research.push('r.sub','r.sub.depth2')
      let host=core('tri',.91)
      host=make(host,'tri',{cx:0,cy:0,R:.91,rot:-Math.PI/2})
      for(const r of [.28,.34,.57,.86,.96]) host=make(host,'circle',{cx:0,cy:0,r})
      host=make(host,'hex',{cx:0,cy:0,R:.60,rot:Math.PI/2})
      for(let i=0;i<6;i++){
        const a=(.5+i/3)*Math.PI
        host=make(host,'circle',{cx:.60*Math.cos(a),cy:.60*Math.sin(a),r:.225})
      }
      host=make(host,'sub',{cx:0,cy:0,r:.266,rot:0,did:Number(crown.slice(1))})
      game.createDesign(designNames.host,host)
      game.invalidate()
    }
    const rock = game.createDesign(designNames.stone, core('square', .72))
    const windArt = JSON.parse(await readFile(path.join(root, 'docs/designs/2026-10-09-early-wind/design.json'), 'utf8'))
    const wind = game.createDesign(designNames.wind, windArt.doc)
    assert(game.analysisFor(wind).output.wind > 0 && game.analysisFor(rock).output.earth > 0)
    let rings = emptyDoc()
    for (const r of [.16,.24,.36,.48,.64,.76,.88]) rings = make(rings, 'circle', { cx:0, cy:0, r })
    const amp = game.createDesign(designNames.amp, rings)
    assert.equal(game.analysisFor(amp).kind, 'amplifier')
    game.setBlueprint({ nodes: [], links: [] })
    function node(type, x, y, design, cfg) {
      const id = game.addNode(type, x, y, design, cfg)
      assert(id, 'Unavailable apparatus: ' + type)
      return id
    }
    const sources = [crown, wind, rock].map((design, i) => node('sigil', 0, i * 178, design, { combined:1 }))
    const merge = node('merger', 296, 142, undefined, { separate: 0 })
    const amplify = node('sigil', 562, 142, amp, { separate: 0 })
    const sink = node('condenser', 835, 142)
    const wire = (a, port, b) => assert(game.connect(a, port, b, 'in'), 'Unavailable wire: '+a+'/'+port+' -> '+b)
    sources.forEach(source => wire(source, 'out', merge))
    wire(merge, 'out', amplify)
    wire(amplify, 'out', sink)
    assert(game.rate('mana').gt(0))
    if(showcase) {
      const points=game.leyPoints()
      const positions=[[-.61,-.35],[0,.67],[.61,-.35],[0,-.35],[-.39,.18],[.39,.18]]
      const pos=Object.fromEntries(points.map((p,i)=>[p.id,{x:positions[i][0],y:positions[i][1]}]))
      game.setLey({pos,lines:[]})
      assert(game.leyOpen())
    }
    return { save: serialize(state), crown, source: sources[0], merge, amplify, sink }
  } finally { await vite.close() }
}
