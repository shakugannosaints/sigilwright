import { FolderFilter } from '../DesignFolders'
import { Help, Tip } from '../kit/Tip'
import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { noteMenuOpened } from '../kit/touch'
import { isMobile, useDevice } from '../kit/device'
import { MobileSheet } from '../kit/MobileSheet'
import { openContextMenu, type MenuEntry } from '../kit/ContextMenu'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  Background, BackgroundVariant, ControlButton, Controls, ReactFlow, ReactFlowProvider, applyNodeChanges, useReactFlow, useStore,
  type Connection, type Edge, type FinalConnectionState, type Node, type NodeChange, type OnConnectStartParams,
} from '@xyflow/react'
import { R } from '../../core/registry'
import type { BPNode } from '../../core/graph/types'
import type { GameState } from '../../core/economy/types'
import { inkRecipe } from '../../core/ink/production'
import { useStudio } from '../studio/studioStore'
import { t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useUI } from '../store'
import { DEPLOY_FLAG, clearPortTrace, deployFx, edgeActions, edgeHover, edgeTypes, nodeActions, nodeTypes, type BPData } from './nodes'
import { DND_TYPE, Library, Upgrades } from './panels'
import { Icon } from '../kit/Icon'
import { SigilThumb } from '../sigil/render'
import { sfx } from '../audio/sfx'
import { guideFact, clearGuideFact } from '../guide/facts'
import { summariesFor } from './librarySummaries'
import { BlueprintDisplayProvider, useBlueprintDisplay } from './BlueprintDisplay'
import { TouchSelection } from '../kit/TouchSelection'
import { wheelGesture } from '../kit/wheelGesture'

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const GRID: [number, number] = [28, 28]
const MIN_ZOOM = 0.3, MAX_ZOOM = 2
const placementPosition = (x: number, y: number) => useUI.getState().settings.blueprintSnap
  ? { x: Math.round(x / GRID[0]) * GRID[0], y: Math.round(y / GRID[1]) * GRID[1] }
  : { x, y }
const toggleSnap = () => useUI.getState().setSettings({ blueprintSnap: !useUI.getState().settings.blueprintSnap })

// ── Undo stack for blueprint edits ─────────────────────────────
type EditState=Pick<GameState,'blueprint'|'ley'>
const captureEdit=():EditState=>clone({blueprint:game.state.blueprint,ley:game.state.ley})
function restoreEdit(s:EditState) {
  game.state.ley=clone(s.ley)
  game.setBlueprint(s.blueprint)
}
const undoStack: EditState[] = []
const redoStack: EditState[] = []
let historyOwner=game
function checkHistoryOwner(){if(historyOwner!==game){undoStack.length=0;redoStack.length=0;historyOwner=game}}
function record() {
  checkHistoryOwner()
  undoStack.push(captureEdit())
  if (undoStack.length > 80) undoStack.shift()
  redoStack.length = 0
}
function undo() {
  checkHistoryOwner()
  const prev = undoStack.pop()
  if (!prev) return
  redoStack.push(captureEdit())
  restoreEdit(prev)
}
function redo() {
  checkHistoryOwner()
  const nx = redoStack.pop()
  if (!nx) return
  undoStack.push(captureEdit())
  restoreEdit(nx)
}

function replaceNode(id:string,type:string,design?:string):boolean {
  if(!game.canReplaceNode(id,type,design))return false
  record()
  const result=game.replaceNode(id,type,design)
  if(!result)return false
  saveNow();sfx('place',{tone:3})
  useUI.getState().toast({tone:'gold',titleKey:'bp.replace.done',params:result})
  return true
}

function toNodes(selected: Set<string>): Node[] {
  return game.state.blueprint.nodes.map(n => ({
    id: n.id, type: n.type, position: { x: n.x, y: n.y }, data: { nodeId: n.id } satisfies BPData, selected: selected.has(n.id),
  }))
}
function toEdges(selected: Set<string>): Edge[] {
  return game.state.blueprint.links.map(l => ({ id: l.id, source: l.from, sourceHandle: l.fromPort, target: l.to, targetHandle: l.toPort, type: 'flow', selected: selected.has(l.id) }))
}

interface PaletteState { x: number; y: number; flow: { x: number; y: number }; from?: { node: string; port: string }; replace?:string }

function Palette({ state, onClose }: { state: PaletteState; onClose: () => void }) {
  const locale = useLocale()
  const summaries = summariesFor(game)
  const summaryRevision = useSyncExternalStore(summaries.subscribe, summaries.snapshot)
  const display = useBlueprintDisplay()
  const target=state.replace?game.state.blueprint.nodes.find(n=>n.id===state.replace):undefined
  const released=target&&R.nodes.get(target.type)?.usesSlot&&game.generatorEnabled(target)?1:0
  const room = !!display && display.slotsUsed-released < display.slotsMax
  const canAddSigil = game.isUnlocked('node', 'sigil') && room
  const canAddType = (type: string) => game.isUnlocked('node', type) && (!R.nodes.get(type)?.usesSlot || room)
    && (type!=='ink-source' || !game.state.blueprint.nodes.some(n => n.id!==target?.id&&n.type === type))
  const snap = useUI(s => s.settings.blueprintSnap)
  const [q, setQ] = useState('')
  const [folder, setFolder] = useState('')
  const [idx, setIdx] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: state.x, y: state.y })
  useLayoutEffect(() => {
    const el = box.current, host = el?.parentElement
    if (!el || !host) return
    const m = 8
    setPos({
      x: Math.max(m, Math.min(state.x, host.clientWidth - el.offsetWidth - m)),
      y: Math.max(m, Math.min(state.y, host.clientHeight - el.offsetHeight - m)),
    })
  }, [state.x, state.y, q, folder])
  const items = useMemo(() => {
    const out: { key: string; label: string; icon?: string; design?: string; type: string; enabled: boolean }[] = []
    for (const id of game.state.designOrder) {
      const d = game.state.designs[id]
      if (folder && (d.folderId ?? 'unfiled') !== folder) continue
      const a = summaries.current(game, id)
      if (state.from && a?.kind !== 'amplifier') continue
      const type=a?.kind==='processing'?'ink-dyer':'sigil'
      // As with the library, never solve every drawing while rendering a picker.
      // The one chosen replacement is validated exactly by Game.replaceNode.
      const available=type==='sigil'?(a?.kind==='generator'||canAddSigil||!!state.replace&&!a):game.hasResearch('r.ink.processing')&&canAddType(type)
      out.push({ key: `d:${id}`, label: d.name, design: id, type, enabled:available&&!(target?.type===type&&target.design===id) })
    }
    for (const nt of R.nodes.all()) {
      if (folder || nt.id === 'sigil' || !game.isUnlocked('node', nt.id)) continue
      out.push({ key: `n:${nt.id}`, label: t(nt.nameKey), icon: nt.icon, type: nt.id, enabled:canAddType(nt.id)&&!(target?.type===nt.id&&!target.design) })
    }
    const qq = q.trim().toLowerCase()
    return qq ? out.filter(i => i.label.toLowerCase().includes(qq)) : out
  }, [q, folder, state.from, state.replace, summaryRevision, canAddSigil, room, locale, display])
  const hasAltar = items.some(i => i.type === 'altar')
  useEffect(() => {
    if (hasAltar) guideFact('altar-palette')
    return () => clearGuideFact('altar-palette')
  }, [hasAltar])
  const pick = (i: (typeof items)[number]) => {
    if (!i.enabled) return
    if(state.replace){if(replaceNode(state.replace,i.design?game.designNodeType(i.design):i.type,i.design))onClose();else useUI.getState().toast({tone:'plain',titleKey:'bp.replace.unavailable'});return}
    record()
    const p = placementPosition(state.flow.x, state.flow.y - 40)
    const id = game.addNode(i.design?game.designNodeType(i.design):i.type, p.x, p.y, i.design)
    if (id && state.from) {
      const node = game.state.blueprint.nodes.find(n => n.id === id)!
      const port = R.nodes.must(i.type).ports(node, game.nodeEnv(node)).find(p => p.dir === 'in')
      if (port) { const l = game.connect(state.from.node, state.from.port, id, port.id); if (l && !game.state.flags[DEPLOY_FLAG]) deployFx.armed.add(l) }
    }
    sfx('place', { tone: 3 })
    onClose()
  }
  return (
    <div ref={box} className="palette panel" role="dialog" aria-label={t(state.replace?'bp.replace':'bp.palette.search')} style={{ left: pos.x, top: pos.y }} onPointerDown={e => e.stopPropagation()}>
      {state.replace&&<div className="pal-replace-head"><strong>{t('bp.replace')}</strong><Help title={t('bp.replace')} article="blueprint" section="editing">{t('bp.replace.help')}</Help><button className="btn ghost sm" onClick={onClose}>{t('common.close')}</button></div>}
      <button className="pal-row" aria-pressed={snap} onClick={toggleSnap}><Icon name="snap" size={16} /><span>{t('bp.snap')}</span><span className="pal-tag">{t(snap ? 'bp.snap.on' : 'bp.snap.off')}</span></button>
      <div className="pal-search"><Icon name="search" size={14} />
        <input autoFocus className="pal-input" value={q} placeholder={t('bp.palette.search')}
          onChange={e => { setQ(e.target.value); setIdx(0) }}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === 'Escape') onClose()
            else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(i => Math.min(items.length - 1, i + 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(0, i - 1)) }
            else if (e.key === 'Enter' && items[idx]) pick(items[idx])
          }} />
      </div>
      <FolderFilter value={folder} onChange={id => { setFolder(id); setIdx(0) }} />
      <div className="pal-list scroll">
        {items.map((i, k) => (
          <button key={i.key} data-guide={`add-${i.type}`} aria-disabled={!i.enabled} className={`pal-row ${k === idx ? 'on' : ''} ${i.enabled ? '' : 'off'}`} onPointerEnter={() => setIdx(k)} onClick={() => pick(i)}>
            {i.design ? <SigilThumb doc={game.state.designs[i.design].doc} size={22} /> : <Icon name={i.icon ?? 'sigil'} size={16} />}
            <span>{i.label}</span>
            {i.design && <span className="pal-tag">{t('bp.palette.design')}</span>}
          </button>
        ))}
        {items.length === 0 && <div className="pal-empty dim">{t('bp.palette.none')}</div>}
      </div>
    </div>
  )
}

function Canvas() {
  useLocale()
  useGameChange()
  const touch = useDevice(d => d.touch)
  const [multi, setMulti] = useState(false)
  const [boxSelect, setBoxSelect] = useState(false)
  const multiRef = useRef(false)
  multiRef.current = touch && multi && !boxSelect
  const rf = useReactFlow()
  const openStudio = useUI(s => s.openStudio)
  const resumeStudio = useUI(s => s.resumeStudio)
  const editNode = (node: BPNode) => {
    if (!node.design || !game.state.designs[node.design]) return
    openStudio(node.design)
    useStudio.getState().set({ processingRecipe: game.hasResearch('r.ink.processing') && ['ink-dyer', 'ink-mixer'].includes(node.type)
      ? inkRecipe(node) : undefined })
  }
  const snap = useUI(s => s.settings.blueprintSnap)
  const defaultSkin = useUI(s => s.settings.skin === 'default')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [nodes, setNodes] = useState<Node[]>(() => toNodes(new Set()))
  const [palette, setPalette] = useState<PaletteState | null>(null)
  const [dropTarget,setDropTarget]=useState<string>()
  const shownNodes=useMemo(()=>nodes.map(n=>({...n,className:n.id===dropTarget?'bp-replace-target':undefined})),[nodes,dropTarget])
  const wrap = useRef<HTMLDivElement>(null)
  const graphRow = useRef<HTMLDivElement>(null)
  const workarea = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const surface = graphRow.current!
    // Keep Safari's page gesture off the graph while React Flow handles touch events.
    const preventPageZoom = (event: Event) => event.preventDefault()
    const preventPinchScroll = (event: TouchEvent) => {
      if (event.touches.length > 1) event.preventDefault()
    }
    surface.addEventListener('gesturestart', preventPageZoom, { passive: false })
    surface.addEventListener('gesturechange', preventPageZoom, { passive: false })
    surface.addEventListener('touchmove', preventPinchScroll, { passive: false, capture: true })
    return () => {
      surface.removeEventListener('gesturestart', preventPageZoom)
      surface.removeEventListener('gesturechange', preventPageZoom)
      surface.removeEventListener('touchmove', preventPinchScroll, true)
    }
  }, [])
  useEffect(() => {
    const surface = graphRow.current
    if (!surface) return
    const wheel = (event: WheelEvent) => {
      const target = event.target as Element
      const renderer = target.closest<HTMLElement>('.react-flow__renderer')
      if (!renderer || target.closest('.nowheel')) return
      // React Flow still handles pinch and panning. Claim only unmodified wheel zoom.
      if (event.ctrlKey || event.metaKey) return
      const gesture = wheelGesture(event, surface.clientHeight, true)
      if (!gesture.zoom) return
      event.preventDefault()
      event.stopPropagation()
      const view = rf.getViewport()
      const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * Math.exp(-gesture.delta * 0.0015)))
      if (zoom === view.zoom) return
      const rect = renderer.getBoundingClientRect()
      const scale = rect.width / renderer.offsetWidth
      const x = (event.clientX - rect.left) / scale, y = (event.clientY - rect.top) / scale
      const ratio = zoom / view.zoom
      void rf.setViewport({ x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio, zoom })
    }
    surface.addEventListener('wheel', wheel, { capture: true, passive: false })
    return () => surface.removeEventListener('wheel', wheel, true)
  }, [rf])
  const fit = useCallback((nodes?: { id: string }[], duration = 300) => {
    // React Flow can dispatch its deferred onInit after this view has closed.
    if (workarea.current) void rf.fitView({ padding: fitPad(workarea.current), minZoom: FIT_MIN_ZOOM, maxZoom: 1.15, duration, nodes })
  }, [rf])
  useEffect(() => {
    const root = wrap.current
    if (!root) return
    const focus = (event: Event) => {
      const id = (event.target as Element).closest<HTMLElement>('.react-flow__node')?.dataset.id
      if (!id) return
      event.preventDefault(); event.stopPropagation()
      fit([{ id }])
    }
    root.addEventListener('sw:search-focus', focus)
    return () => root.removeEventListener('sw:search-focus', focus)
  }, [fit])
  const connectFrom = useRef<OnConnectStartParams | null>(null)
  const connectEndAt = useRef(0)
  const clipboard = useRef<string[]>([])
  const dragging = useRef(false)
  const touchContacts = useRef(new Set<number>())
  const touchNavigating = useRef(false)
  const touchBase = useRef<{ owner: typeof game; positions: { id: string; x: number; y: number }[] } | undefined>(undefined)
  const cancelTouchMove = () => {
    const base = touchBase.current
    touchNavigating.current = true; dragging.current = false; touchBase.current = undefined
    if (base?.owner === game) {
      for (const p of base.positions) game.moveNode(p.id, p.x, p.y)
      setNodes(toNodes(selRef.current))
    }
  }
  useEffect(() => {
    const cancel = () => { if (touchContacts.current.size) cancelTouchMove(); touchContacts.current.clear() }
    const hidden = () => { if (document.hidden) cancel() }
    window.addEventListener('blur', cancel); window.addEventListener('pagehide', cancel, true); window.addEventListener('resize', cancel)
    document.addEventListener('visibilitychange', hidden, true)
    return () => { window.removeEventListener('blur', cancel); window.removeEventListener('pagehide', cancel, true); window.removeEventListener('resize', cancel); document.removeEventListener('visibilitychange', hidden, true) }
  }, [])

  // Sync from game state (positions stay local while dragging).
  const version = game.state.blueprint
  useEffect(() => {
    const off = game.bus.on('blueprint:change', () => {
      clearPortTrace()
      if (!dragging.current) setNodes(toNodes(selRef.current))
    })
    return () => { off(); clearPortTrace() }
  }, [game, defaultSkin])
  const selRef = useRef(sel)
  selRef.current = sel
  useEffect(() => { setNodes(toNodes(sel)) }, [version]) // game replaced
  const edges = toEdges(sel)

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    if (touchNavigating.current) changes = changes.filter(c => c.type !== 'position')
    if (multiRef.current) changes = changes.filter(c => c.type !== 'select')
    setNodes(ns => applyNodeChanges(changes, ns))
    let selChanged = false
    const next = new Set(selRef.current)
    for (const c of changes) {
      if (c.type === 'select') { selChanged = true; if (c.selected) next.add(c.id); else next.delete(c.id) }
      if (c.type === 'position') {
        if (c.dragging) { if (!dragging.current) { dragging.current = true; record() } }
        if (c.position) game.moveNode(c.id, Math.round(c.position.x), Math.round(c.position.y))
        if (c.dragging === false) dragging.current = false
      }
    }
    if (selChanged) setSel(next)
  }, [])

  const onEdgesChange = useCallback((changes: { type: string; id: string; selected?: boolean }[]) => {
    const next = new Set(selRef.current)
    let changed = false
    for (const c of changes) if (c.type === 'select') { changed = true; if (c.selected) next.add(c.id); else next.delete(c.id) }
    if (changed) setSel(next)
  }, [])

  const isValidConnection = useCallback((c: Connection | Edge) =>
    !!c.source && !!c.target && game.canConnect(c.source, c.sourceHandle ?? '', c.target, c.targetHandle ?? ''), [])

  const onConnect = useCallback((c: Connection) => {
    if (touchNavigating.current) return
    record()
    const id = game.connect(c.source, c.sourceHandle ?? '', c.target, c.targetHandle ?? '')
    if (!id) return
    sfx('connect')
    if (!game.state.flags[DEPLOY_FLAG]) deployFx.armed.add(id)
  }, [])

  const onConnectEnd = useCallback((e: MouseEvent | TouchEvent, st: FinalConnectionState) => {
    if (touchNavigating.current) { connectFrom.current = null; return }
    const from = connectFrom.current
    connectFrom.current = null
    if (st.isValid || !from || from.handleType !== 'source' || !from.nodeId || !from.handleId) return
    const pt = 'changedTouches' in e ? e.changedTouches[0] : e
    const hit = document.elementFromPoint(pt.clientX, pt.clientY)
    if (!hit?.closest('.react-flow') || hit.closest('.react-flow__node, .react-flow__controls, .panel')) return
    connectEndAt.current = performance.now()
    const r = wrap.current!.getBoundingClientRect()
    setPalette({ x: pt.clientX - r.left, y: pt.clientY - r.top, flow: rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY }, { snapToGrid: false }), from: { node: from.nodeId, port: from.handleId } })
  }, [rf])

  useEffect(() => {
    nodeActions.beforeEdit = record
    edgeActions.cut = id => { record(); game.disconnect([id]); sfx('delete'); edgeHover.leave(id) }
    return () => { nodeActions.beforeEdit = () => {}; edgeActions.cut = () => {} }
  }, [])

  const onDelete = useCallback((ns: Node[], es: Edge[]) => {
    record()
    if (es.length) game.disconnect(es.map(e => e.id))
    if (ns.length) game.removeNodes(ns.map(n => n.id))
    setSel(new Set())
    sfx('delete')
  }, [])

  const openPaletteAt = (clientX: number, clientY: number) => {
    noteMenuOpened()
    const r = wrap.current!.getBoundingClientRect()
    setPalette({ x: clientX - r.left, y: clientY - r.top, flow: rf.screenToFlowPosition({ x: clientX, y: clientY }, { snapToGrid: false }) })
  }

  const place = (designId: string, pos?: { x: number; y: number }) => {
    const pane = workarea.current!.getBoundingClientRect()
    const p = pos ?? rf.screenToFlowPosition({ x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 }, { snapToGrid: false })
    record()
    // Keep the new node between the open panels and clear of other nodes.
    const W = 230, H = 150, M = 18
    const tl = rf.screenToFlowPosition({ x: pane.left, y: pane.top }, { snapToGrid: false })
    const br = rf.screenToFlowPosition({ x: pane.right, y: pane.bottom }, { snapToGrid: false })
    const clampX = (x: number) => Math.round(Math.max(tl.x + M, Math.min(x, Math.max(tl.x + M, br.x - W - M))))
    const clampY = (y: number) => Math.round(Math.max(tl.y + M, Math.min(y, Math.max(tl.y + M, br.y - H - M))))
    const hit = (ax: number, ay: number) => game.state.blueprint.nodes.some(n => Math.abs(n.x - ax) < 250 && Math.abs(n.y - ay) < 160)
    const x0 = clampX(p.x - W / 2), y0 = clampY(p.y - H / 2)
    const steps = [[0, 0], [1, 0], [0, 1], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 0], [0, 2], [0, -2], [2, 1], [2, -1]]
    let x = x0, y = y0
    for (const [dx, dy] of steps) {
      const cx = clampX(x0 + dx * 260), cy = clampY(y0 + dy * 170)
      if (!hit(cx, cy)) { x = cx; y = cy; break }
    }
    const aligned = placementPosition(x, y)
    if (game.addNode(game.designNodeType(designId), aligned.x, aligned.y, designId)) sfx('place', { tone: 3 })
  }

  const [copyCount, setCopyCount] = useState(2)
  const dupNodes = (ids: string[], copies = 1) => {
    const src = game.state.blueprint.nodes.filter(n => ids.includes(n.id))
    if (!src.length) return
    record()
    const made = game.duplicateNodes(ids, copies)
    setSel(new Set(made))
    setNodes(toNodes(new Set(made)))
    if (made.length) sfx('place', { tone: 3 })
  }
  // Right-click on a node: the node's actions, each with its shortcut. When the
  // node is part of a multi-selection, the actions apply to the whole selection.
  const nodeMenu = (id: string, x: number, y: number) => {
    const group = selRef.current.has(id) && selRef.current.size > 1 ? [...selRef.current].filter(key=>game.state.blueprint.nodes.some(n=>n.id===key)) : [id]
    if (group.length === 1 && !selRef.current.has(id)) { setSel(new Set([id])); setNodes(toNodes(new Set([id]))) }
    const bn = game.state.blueprint.nodes.find(n => n.id === id)
    const links = game.state.blueprint.links.filter(l => group.includes(l.from) || group.includes(l.to))
    const many = group.length > 1
    const title = many ? t('ctx.sel', { n: group.length }) : bn?.design ? game.state.designs[bn.design]?.name : t(R.nodes.get(bn?.type ?? '')?.nameKey ?? 'node.sigil')
    const items: MenuEntry[] = []
    items.push({ label: t('bp.snap'), icon: 'snap', hint: t(snap ? 'bp.snap.on' : 'bp.snap.off'), onSelect: toggleSnap }, 'sep')
    if (!many && bn?.design) items.push({ label: t('ctx.edit'), icon: 'studio', hint: t('ctx.dbl'), onSelect: () => editNode(bn) })
    if(!many&&bn)items.push({label:t('bp.replace'),icon:'duplicate',onSelect:()=>{
      const r=wrap.current!.getBoundingClientRect()
      setPalette({x:x-r.left,y:y-r.top,flow:{x:bn.x,y:bn.y},replace:id})
    }})
    items.push({ label: t('ctx.dup'), icon: 'duplicate', hint: 'Ctrl D', disabled: !game.canDuplicateNodes(group), onSelect: () => dupNodes(group) })
    items.push({ label: t('ctx.unlink'), icon: 'cut', disabled: !links.length, onSelect: () => { record(); game.disconnect(links.map(l => l.id)); sfx('delete') } })
    items.push('sep')
    items.push({ label: many ? t('ctx.delete.n', { n: group.length }) : t('ctx.delete'), icon: 'trash', hint: 'Del', danger: true,
      onSelect: () => { record(); game.removeNodes(group); setSel(new Set()); sfx('delete') } })
    openContextMenu(x, y, items, title)
  }

  // Keyboard
  const lastMouse = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (useUI.getState().modal) return
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
      if (ctrl && k === 'y') { e.preventDefault(); redo(); return }
      if (ctrl && k === 'c') { clipboard.current = [...selRef.current].filter(id => game.state.blueprint.nodes.some(n => n.id === id)); return }
      if (ctrl && (k === 'v' || k === 'd')) {
        e.preventDefault()
        dupNodes(k === 'd' ? [...selRef.current] : clipboard.current)
        return
      }
      if (e.key === 'Tab' && !e.shiftKey && !ctrl && !e.altKey) {
        e.preventDefault()
        openPaletteAt(lastMouse.current.x, lastMouse.current.y)
        return
      }
      if (k === 'f' && !ctrl) { fit(selRef.current.size ? [...selRef.current].map(id => ({ id })) : undefined); return }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rf, fit])

  const empty = game.state.designOrder.length === 0
  // Right button: a click acts (cut / palette), a drag pans. Some platforms fire
  // contextmenu on press, others on release, so the decision waits for the release.
  const mobile = useDevice(d => d.mobile)
  const rbtn = useRef<{ x: number; y: number; down: boolean; moved: boolean } | null>(null)
  const pendingCtx = useRef<(() => void) | null>(null)
  const onRightClick = (fn: () => void, event?: Event) => {
    if ((event as (Event & { swLongPress?: boolean }) | undefined)?.swLongPress) { fn(); return }
    const r = rbtn.current
    if (r?.down) pendingCtx.current = fn
    else if (!r || !r.moved) fn()
  }
  return (
    <div className={`bp-canvas${empty ? ' has-empty' : ''}`} ref={wrap}
      onContextMenuCapture={e => {
        const target = e.target as Element
        // React Flow suppresses the pane's native menu when right-drag pans,
        // and its replacement depends on the pan gesture's mouseup callback.
        // Observe the native event before that suppression on every platform.
        if (!target.closest('.react-flow__pane') || target.closest('.react-flow__node, .react-flow__edge, .react-flow__controls, .react-flow__nodesselection-rect')) return
        e.preventDefault(); e.stopPropagation()
        const x = e.clientX, y = e.clientY
        onRightClick(() => openPaletteAt(x, y), e.nativeEvent)
      }}
      onPointerDownCapture={e => {
        if (e.pointerType !== 'touch' && !touchContacts.current.size) touchNavigating.current = false
        if (e.pointerType === 'touch') {
          if (e.isPrimary) { touchContacts.current.clear(); touchNavigating.current = false; touchBase.current = { owner: game, positions: game.state.blueprint.nodes.map(({ id, x, y }) => ({ id, x, y })) } }
          touchContacts.current.add(e.pointerId)
          if (touchContacts.current.size === 2) cancelTouchMove()
        }
        if (e.button === 2) { rbtn.current = { x: e.clientX, y: e.clientY, down: true, moved: false }; pendingCtx.current = null }
      }}
      onPointerUpCapture={e => {
        if (e.pointerType === 'touch') { touchContacts.current.delete(e.pointerId); if (!touchContacts.current.size) touchBase.current = undefined }
        const r = rbtn.current
        if (e.button !== 2 || !r) return
        r.down = false
        const f = pendingCtx.current
        pendingCtx.current = null
        if (f && !r.moved) f()
      }}
      onPointerCancelCapture={() => { if (touchContacts.current.size) cancelTouchMove(); touchContacts.current.clear(); rbtn.current = null; pendingCtx.current = null; dragging.current = false }}
      onPointerMove={e => {
        lastMouse.current = { x: e.clientX, y: e.clientY }
        const r = rbtn.current
        if (r?.down && !r.moved && Math.hypot(e.clientX - r.x, e.clientY - r.y) > 5) r.moved = true
      }}
      onDragOver={e => { if (e.dataTransfer.types.includes(DND_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy';setDropTarget((e.target as Element).closest<HTMLElement>('.react-flow__node')?.dataset.id) } }}
      onDragLeave={e=>{if(!(e.relatedTarget instanceof window.Node)||!e.currentTarget.contains(e.relatedTarget))setDropTarget(undefined)}}
      onDrop={e => {
        const id = e.dataTransfer.getData(DND_TYPE)
        if (!id||!game.state.designs[id]) return
        e.preventDefault()
        const target=(e.target as Element).closest<HTMLElement>('.react-flow__node')?.dataset.id
        setDropTarget(undefined)
        if(target){if(!replaceNode(target,game.designNodeType(id),id))useUI.getState().toast({tone:'plain',titleKey:'bp.replace.unavailable'});return}
        place(id, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }, { snapToGrid: false }))
      }}>
      <div className="bp-graph-row" ref={graphRow}>
        <ReactFlow
          snapToGrid={snap} snapGrid={GRID}
          nodeDragThreshold={3}
          nodes={shownNodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          onNodesChange={onNodesChange} onEdgesChange={onEdgesChange as never}
          onConnect={onConnect} onConnectStart={(_, p) => { connectFrom.current = p }} onConnectEnd={onConnectEnd}
          isValidConnection={isValidConnection} onDelete={({ nodes: ns, edges: es }) => onDelete(ns, es)}
          onEdgeClick={(e, edge) => { if (e.altKey) edgeActions.cut(edge.id) }}
          onEdgeContextMenu={(e, edge) => { e.preventDefault(); onRightClick(() => edgeActions.cut(edge.id), e.nativeEvent) }}
          onEdgeMouseEnter={(_, edge) => edgeHover.enter(edge.id)} onEdgeMouseLeave={(_, edge) => edgeHover.leave(edge.id)}
          onNodeContextMenu={(e, n) => { e.preventDefault(); const x = e.clientX, y = e.clientY; onRightClick(() => nodeMenu(n.id, x, y), e.nativeEvent) }}
          onNodeDragStart={() => setPalette(null)}
          onNodeClick={(_, node) => {
            if (!multiRef.current) return
            const next = new Set(selRef.current)
            if (next.has(node.id)) next.delete(node.id); else next.add(node.id)
            setSel(next); setNodes(toNodes(next))
          }}
          onNodeDoubleClick={(_, n) => { const bn = game.state.blueprint.nodes.find(x => x.id === n.id); if (bn) editNode(bn) }}
          onPaneClick={() => { if (performance.now() - connectEndAt.current > 350) setPalette(null) }}
          panOnDrag={touch ? !boxSelect : mobile ? true : [1, 2]} selectionOnDrag={touch ? boxSelect : !mobile} nodesDraggable={!boxSelect}
          selectNodesOnDrag={!multi} connectOnClick panActivationKeyCode="Space" selectionKeyCode={null} multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          deleteKeyCode={['Delete', 'Backspace']} zoomOnDoubleClick={false} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM}
          zoomOnScroll={false} panOnScroll zoomActivationKeyCode={['Control', 'Meta']} panOnScrollSpeed={1}
          onInit={() => fit(undefined, 0)}
          defaultEdgeOptions={{ type: 'flow' }} connectionRadius={28}
        >
          {/* Dots are centered in a pattern tile by default; offset their centers to the snap origin. */}
          <Background variant={BackgroundVariant.Dots} gap={GRID} offset={[(1 - GRID[0]) / 2, (1 - GRID[1]) / 2]} size={1} color={snap ? 'var(--skin-line, rgba(232,196,122,0.3))' : 'var(--skin-hairline, rgba(232,196,122,0.11))'} />
        </ReactFlow>
        <div ref={workarea} className="bp-workarea" data-guide="blueprint-canvas"><BlueprintControls snap={snap} toggleSnap={toggleSnap} onFit={() => fit()} /></div>
      </div>
      {touch && <div className="bp-touch-controls" data-longpress="off">
        <TouchSelection enabled={multi} count={sel.size} onToggle={() => { setMulti(!multi); setBoxSelect(false) }}
          onAll={() => { const next = new Set(game.state.blueprint.nodes.map(n => n.id)); setSel(next); setNodes(toNodes(next)) }}
          onClear={() => { setSel(new Set()); setNodes(toNodes(new Set())) }} />
        <button className={`btn ghost ${boxSelect ? 'on' : ''}`} aria-pressed={boxSelect} onClick={() => { setBoxSelect(!boxSelect); setMulti(false) }}>{t('touch.box')}</button>
      </div>}
      {palette && <Palette state={palette} onClose={() => setPalette(null)} />}
      {sel.size > 0 && game.state.ward >= 3 && <div className="bp-batch panel">
        <label>{t('ui.text.b6e1099fcc')}<input aria-label={t('ui.text.a542a2d2dc')} type="number" min={1} value={copyCount} onChange={e => setCopyCount(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></label>
        <button className="btn sm" onClick={() => dupNodes([...sel], copyCount)}>{t('ui.text.e78844eb6f')}</button>
      </div>}
      {empty && (
        <div className="bp-empty">
          <div className="eyebrow">{t('bp.empty.eyebrow')}</div>
          <div className="bp-empty-title serif">{t('bp.empty.title')}</div>
          <button className="btn primary" onClick={resumeStudio}><Icon name="studio" size={16} />{t('bp.empty.cta')}</button>
        </div>
      )}
      <LibraryDock onPlace={id => place(id)} />
    </div>
  )
}

/** Desktop: the library rail on the left. Phone: the library and upgrades share one bottom drawer. */
function LibraryDock({ onPlace }: { onPlace: (id: string) => void }) {
  useLocale()
  const mobile = useDevice(d => d.mobile)
  if (!mobile) return <SidePanel id="blueprint.left" title={t('bp.library')}><Library onPlace={onPlace} /></SidePanel>
  return (
    <MobileSheet id="bp" tabs={[
      { id: 'library', label: t('bp.sheet.library'), content: <Library onPlace={onPlace} />, guide: 'sheet-library' },
      { id: 'upgrades', label: t('bp.sheet.upgrades'), content: <Upgrades />, guide: 'sheet-upgrades' },
    ]} />
  )
}

/** Fit the graph between the docks only on entry or when the player requests it. */
function fitPad(area: HTMLElement) {
  const px = (n: number) => `${Math.round(n)}px` as const
  const visible = area.getBoundingClientRect(), flow = area.parentElement!.querySelector('.react-flow')!.getBoundingClientRect()
  const mobile = isMobile(), margin = mobile ? 16 : 36
  return { left: px(visible.left - flow.left + margin), right: px(flow.right - visible.right + margin),
    top: px(visible.top - flow.top + (mobile ? 24 : 36)), bottom: px(mobile ? 64 : 60) }
}
export const FIT_MIN_ZOOM = 0.65

function BlueprintControls({ snap, toggleSnap, onFit }: { snap: boolean; toggleSnap: () => void; onFit: () => void }) {
  const { zoomIn, zoomOut } = useReactFlow()
  const minZoomReached = useStore(s => s.transform[2] <= s.minZoom)
  const maxZoomReached = useStore(s => s.transform[2] >= s.maxZoom)
  return <Controls showZoom={false} showFitView={false} showInteractive={false} position="bottom-right" aria-label={t('bp.camera')}>
    <Tip content={t('bp.zoom.in')}>
      <ControlButton className="react-flow__controls-zoomin" disabled={maxZoomReached} onClick={() => void zoomIn()}><Icon name="plus" size={16} /></ControlButton>
    </Tip>
    <Tip content={t('bp.zoom.out')}>
      <ControlButton className="react-flow__controls-zoomout" disabled={minZoomReached} onClick={() => void zoomOut()}>−</ControlButton>
    </Tip>
    <Tip content={t('studio.fit')}>
      <ControlButton className="react-flow__controls-fitview" onClick={onFit}><Icon name="fit" size={16} /></ControlButton>
    </Tip>
    <Tip content={t('bp.snap.help')}>
      <ControlButton aria-label={t('bp.snap')} aria-pressed={snap} onClick={toggleSnap}><Icon name="snap" size={16} /></ControlButton>
    </Tip>
  </Controls>
}

export function Blueprint() {
  const mobile = useDevice(d => d.mobile)
  const panelStyle = usePanelLayout('blueprint')
  // Saves that already run a blueprint have had their first deploy.
  useEffect(() => { if (game.state.blueprint.links.length && !game.state.flags[DEPLOY_FLAG]) game.state.flags[DEPLOY_FLAG] = 1 }, [])
  return (
    <div className="view blueprint" data-panel-layout="blueprint" style={panelStyle}>
      <ReactFlowProvider>
        <BlueprintDisplayProvider g={game}><Canvas /></BlueprintDisplayProvider>
      </ReactFlowProvider>
      {!mobile && <SidePanel id="blueprint.right" title={t('bp.sheet.upgrades')}><Upgrades /></SidePanel>}
    </div>
  )
}
