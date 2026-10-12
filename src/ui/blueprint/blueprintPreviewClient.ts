import type { Game } from '../../core/economy/game'
import { SnapshotPreviewClient } from '../snapshotPreviewClient'
import { blueprintPreviewKey, unpackBlueprintPreview, type BlueprintPreview, type BlueprintDisplay } from './blueprintPreview'
import type { BlueprintInventory } from './blueprintPreviewEngine'

export class BlueprintPreviewClient extends SnapshotPreviewClient<BlueprintPreview, BlueprintDisplay, BlueprintInventory> {
  constructor(g: Game) { super(g, { role: 'blueprint', key: blueprintPreviewKey, unpack: unpackBlueprintPreview,
    // Inventory frames cannot change these bodies or production modifiers.
    // Keep thumbnail props stable instead of repainting every nested drawing.
    settle: (display, previous) => ({ ...display, designs: previous.designs }),
    inventory: game => ({ resources: Object.fromEntries(Object.entries(game.state.res).map(([id, n]) => [id, n.toString()])),
      queued: Object.fromEntries(game.state.blueprint.nodes.filter(n => n.cfg?.queued !== undefined).map(n => [n.id, n.cfg!.queued])) }) }) }
}
const clients = new WeakMap<Game, BlueprintPreviewClient>()
export function blueprintPreviewsFor(g: Game) {
  let client = clients.get(g)
  if (!client) { client = new BlueprintPreviewClient(g); clients.set(g, client) }
  return client
}
