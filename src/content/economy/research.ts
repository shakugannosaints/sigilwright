import { defineResearch } from '../../core/registry'
import { BAL } from './balance'

// Layout: col = tier (left → right), row = lane.
defineResearch({
  id: 'r.square', nameKey: 'rs.square', descKey: 'rs.square.desc', flavorKey: 'flavor.rs.square', icon: 'square',
  cost: BAL.research['r.square'], requires: [], unlocks: { prims: ['square'], rules: ['core.square'] }, col: 0, row: 0,
})
defineResearch({
  id: 'r.rotcopy', nameKey: 'rs.rotcopy', descKey: 'rs.rotcopy.desc', icon: 'rotate',
  cost: BAL.research['r.rotcopy'], requires: [], unlocks: { constructs: ['rotate'] }, col: 0, row: 1,
})
defineResearch({
  id: 'r.concentric', nameKey: 'rs.concentric', descKey: 'rs.concentric.desc', icon: 'ring',
  cost: BAL.research['r.concentric'], requires: [], unlocks: { rules: ['st.echo'], constructs: ['ring'] }, col: 0, row: 2,
})
defineResearch({
  id: 'r.splitter', nameKey: 'rs.splitter', descKey: 'rs.splitter.desc', icon: 'splitter',
  cost: BAL.research['r.splitter'], requires: [], unlocks: { nodes: ['splitter'] }, col: 0, row: 3,
})
defineResearch({
  id: 'r.hex', nameKey: 'rs.hex', descKey: 'rs.hex.desc', flavorKey: 'flavor.rs.hex', icon: 'hex',
  cost: BAL.research['r.hex'], requires: ['r.square'], unlocks: { prims: ['hex'], rules: ['core.hex'] }, col: 1, row: 0,
})
defineResearch({
  id: 'r.mirrorTool', nameKey: 'rs.mirrorTool', descKey: 'rs.mirrorTool.desc', icon: 'mirror',
  cost: BAL.research['r.mirrorTool'], requires: ['r.rotcopy'], unlocks: { constructs: ['mirror'] }, col: 1, row: 1,
})
defineResearch({
  id: 'r.amplifier', nameKey: 'rs.amplifier', descKey: 'rs.amplifier.desc', flavorKey: 'flavor.rs.amplifier', icon: 'amplifier',
  cost: BAL.research['r.amplifier'], requires: ['r.concentric'], unlocks: { tools: ['amplifier'] }, col: 1, row: 2,
})
defineResearch({
  id: 'r.orbit', nameKey: 'rs.orbit', descKey: 'rs.orbit.desc', icon: 'orbit',
  cost: BAL.research['r.orbit'], requires: ['r.concentric'], unlocks: { constructs: ['orbit'] }, col: 1, row: 3,
})
defineResearch({
  id: 'r.segment', nameKey: 'rs.segment', descKey: 'rs.segment.desc', flavorKey: 'flavor.rs.segment', icon: 'spokes',
  cost: BAL.research['r.segment'], requires: ['r.hex'], unlocks: { prims: ['segment'], rules: ['core.spokes'] }, col: 2, row: 0,
})
defineResearch({
  id: 'r.symbrush', nameKey: 'rs.symbrush', descKey: 'rs.symbrush.desc', icon: 'symbrush',
  cost: BAL.research['r.symbrush'], requires: ['r.mirrorTool'], unlocks: { tools: ['symbrush'] }, col: 2, row: 1,
})
defineResearch({
  id: 'r.vesica', nameKey: 'rs.vesica', descKey: 'rs.vesica.desc', flavorKey: 'flavor.rs.vesica', icon: 'vesica',
  cost: BAL.research['r.vesica'], requires: [], gateRule: 'st.vesica', unlocks: { rules: ['st.vesica'] }, col: 2, row: 2,
})
defineResearch({
  id: 'r.anchor', nameKey: 'rs.anchor', descKey: 'rs.anchor.desc', icon: 'anchor',
  cost: BAL.research['r.anchor'], requires: [], gateRule: 'ld.anchor', unlocks: { rules: ['ld.anchor'] }, col: 2, row: 3,
})
defineResearch({
  id: 'r.ray', nameKey: 'rs.ray', descKey: 'rs.ray.desc', flavorKey: 'flavor.rs.ray', icon: 'ray',
  cost: BAL.research['r.ray'], requires: ['r.segment'], unlocks: { prims: ['ray'], rules: ['gl.lead'] }, col: 3, row: 0,
})
defineResearch({
  id: 'r.star', nameKey: 'rs.star', descKey: 'rs.star.desc', flavorKey: 'flavor.rs.star', icon: 'star',
  cost: BAL.research['r.star'], requires: ['r.symbrush'], unlocks: { prims: ['star'], rules: ['st.starglow'] }, col: 3, row: 1,
})
defineResearch({
  id: 'r.junction', nameKey: 'rs.junction', descKey: 'rs.junction.desc', icon: 'junction',
  cost: BAL.research['r.junction'], requires: [], gateRule: 'gl.junction', unlocks: { rules: ['gl.junction'] }, col: 3, row: 2,
})
defineResearch({
  id: 'r.symcap', nameKey: 'rs.symcap', descKey: 'rs.symcap.desc', icon: 'symcap',
  cost: BAL.research['r.symcap'], requires: ['r.symbrush', 'r.hex'], unlocks: {}, mods: [{ stat: 'symCap', op: 'add', value: 2, source: 'r.symcap' }],
  col: 3, row: 3,
})
