import type { Game } from '../../core/economy/game'
import type { WorldAnalysis } from '../../core/spatial/worldTypes'
import { deserialize } from '../../core/save/save'
import { Game as PreviewGame } from '../../core/economy/game'
import { SnapshotPreviewClient } from '../snapshotPreviewClient'
import { packShell, unpackShell } from '../shell/shellPreview'
import { packPreview, unpackPreview, type PreviewResult } from '../studio/preview'
import { blueprintPreviewKey, computeBlueprintPreview, unpackBlueprintPreview, type BlueprintPreview, type BlueprintDisplay } from '../blueprint/blueprintPreview'
export interface WorldWire { world?: string; geometry?: PreviewResult; flow: BlueprintPreview }
export interface WorldDisplay { world?: WorldAnalysis; flow: BlueprintDisplay }
export const worldPreviewKey = (g: Game) => g.worldAnalysisKey() + '|' + blueprintPreviewKey(g)
export function unpackWorld(w: WorldWire): WorldDisplay {
  const world = w.world && w.geometry ? { ...unpackShell<Omit<WorldAnalysis,'analysis'>>(w.world), analysis: unpackPreview(w.geometry) } : undefined
  return { world, flow: unpackBlueprintPreview(w.flow) }
}
export class WorldPreviewEngine {
  private game?: Game
  evaluate(request: {seq:number;key:string;snapshot?:string}) {
    if (request.snapshot !== undefined) { const next = new PreviewGame(deserialize(request.snapshot)); if(this.game) next.reuseAnalysisCaches(this.game); this.game = next }
    const g = this.game
    if(!g || worldPreviewKey(g)!==request.key) throw new Error('World snapshot context mismatch')
    const world = g.worldAnalysis(), flow = computeBlueprintPreview(g)
    let metadata: Omit<WorldAnalysis,'analysis'>|undefined
    if(world) { const {analysis:_analysis,...rest}=world; metadata=rest }
    return { seq:request.seq,key:request.key, preview:{world:metadata && packShell(metadata),geometry:world && packPreview(0,world.analysis),flow} satisfies WorldWire }
  }
}
const clients = new WeakMap<Game,SnapshotPreviewClient<WorldWire,WorldDisplay,Record<string,never>>>()
export function worldPreviewsFor(g:Game) {
  let client=clients.get(g)
  if(!client) { client=new SnapshotPreviewClient(g,{role:'world',key:worldPreviewKey,unpack:unpackWorld,inventory:()=>({}),adopt:(_g,display)=>{if(display.world)_g.adoptWorldAnalysis(display.world)}}); clients.set(g,client) }
  return client
}
