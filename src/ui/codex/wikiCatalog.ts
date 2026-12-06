import type { ReferenceSource } from './mechanismReference'
import { PAINT_LAWS } from '../../core/paint/types'
import { ELEMENTS } from '../../core/sigil/types'
import { LEY_REWARD_TERMS, LEY_TOOL_TERMS } from '../kit/glossary'

export type WikiBlock =
  | { kind: 'text' | 'note' | 'formula'; key: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'code'; value: string; dimension?:2 }
  | { kind: 'calculation'; id: string }
  | { kind: 'commands' }
  | { kind: 'glossary'; ids?: readonly string[] }
  | { kind: 'reference'; source: ReferenceSource }
  | { kind: 'recipes' | 'paintProgress' | 'paintBranches' }
  | { kind:'example';id:string }
  | { kind:'leySpellcraft';id:string }
  | { kind: 'recommendation' }
export interface WikiSection { id: string; title: string; blocks: WikiBlock[] }
export interface WikiEntry { id: string; group: string; title: string; intro: string; sections: WikiSection[]; related: string[] }
export interface WikiGroup { id: string; title: string; icon: string }

export const WIKI_GROUPS: WikiGroup[] = [
  {
    "id": "start",
    "title": "wiki.group.start",
    "icon": "codex"
  },
  {
    "id": "geometry",
    "title": "wiki.group.geometry",
    "icon": "studio"
  },
  {
    "id": "flow",
    "title": "wiki.group.flow",
    "icon": "blueprint"
  },
  {
    "id": "embedding",
    "title": "wiki.group.embedding",
    "icon": "sub"
  },
  {
    "id": "progress",
    "title": "wiki.group.progress",
    "icon": "stars"
  },
  {
    "id": "console",
    "title": "wiki.group.console",
    "icon": "command"
  }
]

export const WIKI_ENTRIES: WikiEntry[] = [
  { id: 'weekly', group: 'geometry', title: 'weekly.title', intro: 'wiki.weekly.intro', related: ['generator', 'amplifier', 'efficiency'], sections: [
    { id: 'requirements', title: 'wiki.weekly.requirements', blocks: [{ kind: 'text', key: 'wiki.weekly.environment' }] },
    { id: 'scoring', title: 'wiki.weekly.scoring', blocks: [
      { kind: 'text', key: 'wiki.weekly.measure' }, { kind: 'formula', key: 'wiki.weekly.score' }, { kind: 'text', key: 'wiki.weekly.example' },
    ] },
    { id: 'leaderboard', title: 'weekly.leaderboard', blocks: [{ kind: 'text', key: 'wiki.weekly.verification' }] },
  ] },
  { id: 'recommendation', group: 'start', title: 'recommend.title', intro: 'wiki.recommendation.intro', related: ['generator', 'amplifier', 'overlap', 'sharing'], sections: [
    { id: 'solver', title: 'wiki.recommendation.solver', blocks: [{ kind: 'recommendation' }] },
    { id: 'workflow', title: 'wiki.recommendation.workflow', blocks: [{ kind: 'steps', items: [1, 2, 3].map(i => 'wiki.recommendation.step.' + i) }] },
    { id: 'method', title: 'wiki.recommendation.method', blocks: ['scope', 'conditions', 'generator', 'amplifier', 'budget', 'limits'].map(key => ({ kind: 'text', key: 'wiki.recommendation.' + key })) },
    { id: 'metrics', title: 'wiki.recommendation.metrics', blocks: ['rates', 'load', 'refresh'].map(key => ({ kind: 'text', key: 'wiki.recommendation.' + key })) },
  ] },
  { id: 'ley-spellcraft', group: 'flow', title: 'wiki.spellcraft.title', intro: 'wiki.spellcraft.intro', related: ['ley', 'research', 'stars', 'seal'], sections: [
    { id: 'start', title: 'wiki.spellcraft.start.title', blocks: [{ kind: 'steps', items: [1, 2, 3, 4].map(i => `wiki.spellcraft.start.${i}`) }] },
    { id: 'relationships', title: 'wiki.spellcraft.rules.title', blocks: [{ kind: 'table', headers: ['wiki.spellcraft.rules.kind', 'wiki.spellcraft.rules.shape', 'wiki.spellcraft.rules.value'], rows: [
      ['ley.spellcraft.tangent', 'wiki.spellcraft.rules.tangent', 'wiki.spellcraft.rules.tangent.value'],
      ['ley.spellcraft.orbit', 'wiki.spellcraft.rules.orbit', 'wiki.spellcraft.rules.orbit.value'],
      ['ley.relation.radial', 'ley.spellcraft.radial.help', 'wiki.spellcraft.rules.radial.value'],
      ['ley.spellcraft.junction', 'wiki.spellcraft.rules.junction', 'wiki.spellcraft.rules.junction.value'],
    ] }, { kind: 'glossary', ids: ['leySpellcraft', 'leySpellcraft.tangent', 'leySpellcraft.orbit', 'leySpellcraft.radial', 'leySpellcraft.junction'] }, { kind: 'text', key: 'wiki.spellcraft.rules.space' }] },
    { id: 'examples', title: 'wiki.spellcraft.examples.title', blocks: [{ kind: 'text', key: 'wiki.spellcraft.examples.intro' },
      ...['beams', 'orbits', 'junctions', 'combined'].map(id => ({ kind: 'leySpellcraft' as const, id }))] },
    { id: 'rewards', title: 'wiki.spellcraft.reward.title', blocks: [
      { kind: 'text', key: 'wiki.spellcraft.reward.0' }, { kind: 'text', key: 'wiki.spellcraft.reward.1' },
      { kind: 'formula', key: 'wiki.spellcraft.reward.formula' }, { kind: 'text', key: 'wiki.spellcraft.reward.2' },
      { kind: 'formula', key: 'wiki.spellcraft.reward.final' }, { kind: 'text', key: 'wiki.spellcraft.reward.3' }, { kind: 'text', key: 'wiki.spellcraft.reward.4' },
    ] },
    { id: 'tools', title: 'wiki.spellcraft.tools.title', blocks: [
      { kind: 'glossary', ids: LEY_TOOL_TERMS.map(term => term.id) },
      ...[0, 1, 2].map(i => ({ kind: 'text' as const, key: `wiki.spellcraft.tools.${i}` })),
    ] },
  ] },
  {id:'research-reference',group:'progress',title:'wiki.catalog.research.title',intro:'wiki.catalog.research.intro',sections:[{id:'entries',title:'wiki.catalog.research.title',blocks:[{kind:'reference',source:'research'}]}],related:['research','law-reference']},
  {id:'upgrade-reference',group:'progress',title:'wiki.catalog.upgrades.title',intro:'wiki.catalog.upgrades.intro',sections:[{id:'entries',title:'wiki.catalog.upgrades.title',blocks:[{kind:'reference',source:'upgrades'}]}],related:['pricing','automation']},
  {id:'star-reference',group:'progress',title:'wiki.catalog.stars.title',intro:'wiki.catalog.stars.intro',sections:[{id:'entries',title:'wiki.catalog.stars.title',blocks:[{kind:'reference',source:'stars'}]}],related:['stars','coating','automation']},
  {id:'named-reference',group:'geometry',title:'wiki.example.namedTitle',intro:'wiki.named.intro',sections:[
    {id:'collection',title:'wiki.named.collection',blocks:['recognition','eligibility','rewards','examples'].map(key=>({kind:'text',key:'wiki.named.'+key}))},
    {id:'entries',title:'wiki.example.namedTitle',blocks:[{kind:'reference',source:'named'}]},
  ],related:['geometry','trial','ley']},
  { id: 'term-index', group: 'start', title: 'wiki.term-index.title', intro: 'wiki.term-index.intro',
    sections: [{ id: 'definitions', title: 'wiki.term-index.definitions', blocks: [{ kind: 'glossary' }] }], related: ['terms', 'phases', 'console-reference'] },
  {
    "id": "orientation",
    "group": "start",
    "title": "wiki.orientation.title",
    "intro": "wiki.orientation.intro",
    "sections": [
      {
        "id": "route",
        "title": "wiki.orientation.route.title",
        "blocks": [
          {
            "kind": "steps",
            "items": [
              "wiki.orientation.route.step.0",
              "wiki.orientation.route.step.1",
              "wiki.orientation.route.step.2",
              "wiki.orientation.route.step.3"
            ]
          },
          { "kind": "glossary", "ids": ["designLibrary"] }
        ]
      },
      {
        "id": "reading",
        "title": "wiki.orientation.reading.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.orientation.reading.0"
          },
          {
            "kind": "note",
            "key": "wiki.orientation.reading.1"
          }
        ]
      }
    ],
    "related": [
      "terms",
      "solve",
      "generator",
      "console-start"
    ]
  },
  {
    "id": "terms",
    "group": "start",
    "title": "wiki.terms.title",
    "intro": "wiki.terms.intro",
    "sections": [
      {
        "id": "objects",
        "title": "wiki.terms.objects.title",
        "blocks": [
          {
            "kind": "table",
            "headers": [
              "wiki.terms.objects.head.0",
              "wiki.terms.objects.head.1"
            ],
            "rows": [
              [
                "wiki.terms.objects.cell.0.0",
                "wiki.terms.objects.cell.0.1"
              ],
              [
                "wiki.terms.objects.cell.1.0",
                "wiki.terms.objects.cell.1.1"
              ],
              [
                "wiki.terms.objects.cell.2.0",
                "wiki.terms.objects.cell.2.1"
              ],
              [
                "wiki.terms.objects.cell.3.0",
                "wiki.terms.objects.cell.3.1"
              ],
              [
                "wiki.terms.objects.cell.4.0",
                "wiki.terms.objects.cell.4.1"
              ],
              [
                "wiki.terms.objects.cell.5.0",
                "wiki.terms.objects.cell.5.1"
              ]
            ]
          }
        ]
      },
      {
        "id": "symbols",
        "title": "wiki.terms.symbols.title",
        "blocks": [
          {
            "kind": "table",
            "headers": [
              "wiki.terms.symbols.head.0",
              "wiki.terms.symbols.head.1"
            ],
            "rows": [
              [
                "wiki.terms.symbols.cell.0.0",
                "wiki.terms.symbols.cell.0.1"
              ],
              [
                "wiki.terms.symbols.cell.1.0",
                "wiki.terms.symbols.cell.1.1"
              ],
              [
                "wiki.terms.symbols.cell.2.0",
                "wiki.terms.symbols.cell.2.1"
              ],
              [
                "wiki.terms.symbols.cell.3.0",
                "wiki.terms.symbols.cell.3.1"
              ],
              [
                "wiki.terms.symbols.cell.4.0",
                "wiki.terms.symbols.cell.4.1"
              ],
              [
                "wiki.terms.symbols.cell.5.0",
                "wiki.terms.symbols.cell.5.1"
              ]
            ]
          }
        ]
      }
    ],
    "related": [
      "generator",
      "efficiency",
      "sub"
    ]
  },
  {
    "id": "solve",
    "group": "start",
    "title": "wiki.solve.title",
    "intro": "wiki.solve.intro",
    "sections": [
      {
        "id": "gate",
        "title": "wiki.solve.gate.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.solve.gate.0"
          },
          {
            "kind": "steps",
            "items": [
              "wiki.solve.gate.step.0",
              "wiki.solve.gate.step.1",
              "wiki.solve.gate.step.2"
            ]
          },
          {
            "kind": "note",
            "key": "wiki.solve.gate.2"
          }
        ]
      },
      { id: 'previews', title: 'wiki.solve.previews.title', blocks: [
        { kind: 'text', key: 'wiki.solve.previews.0' },
        { kind: 'text', key: 'wiki.solve.previews.1' },
      ] }
    ],
    "related": [
      "console-start",
      "sub",
      "efficiency"
    ]
  },
  {
    "id": "geometry",
    "group": "geometry",
    "title": "wiki.geometry.title",
    "intro": "wiki.geometry.intro",
    "sections": [
      {
        "id": "basis",
        "title": "wiki.geometry.basis.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.geometry.basis.0"
          },
          {
            "kind": "text",
            "key": "wiki.geometry.basis.1"
          }
        ]
      },
      {
        "id": "precision",
        "title": "wiki.geometry.precision.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.geometry.precision.0"
          },
          { "kind": "text", "key": "studio.resonance.help" }
        ]
      }
    ],
    "related": [
      "phases",
      "region-rules",
      "console-construct",
      "solve"
    ]
  },
  {
    "id": "phases",
    "group": "geometry",
    "title": "wiki.phases.title",
    "intro": "wiki.phases.intro",
    "sections": [
      {
        "id": "pipeline",
        "title": "wiki.phases.pipeline.title",
        "blocks": [
          {
            "kind": "table",
            "headers": [
              "wiki.phases.pipeline.head.0",
              "wiki.phases.pipeline.head.1",
              "wiki.phases.pipeline.head.2"
            ],
            "rows": [
              [
                "wiki.phases.pipeline.cell.0.0",
                "wiki.phases.pipeline.cell.0.1",
                "wiki.phases.pipeline.cell.0.2"
              ],
              [
                "wiki.phases.pipeline.cell.1.0",
                "wiki.phases.pipeline.cell.1.1",
                "wiki.phases.pipeline.cell.1.2"
              ],
              [
                "wiki.phases.pipeline.cell.2.0",
                "wiki.phases.pipeline.cell.2.1",
                "wiki.phases.pipeline.cell.2.2"
              ],
              [
                "wiki.phases.pipeline.cell.3.0",
                "wiki.phases.pipeline.cell.3.1",
                "wiki.phases.pipeline.cell.3.2"
              ],
              [
                "wiki.phases.pipeline.cell.4.0",
                "wiki.phases.pipeline.cell.4.1",
                "wiki.phases.pipeline.cell.4.2"
              ],
              [
                "wiki.phases.pipeline.cell.5.0",
                "wiki.phases.pipeline.cell.5.1",
                "wiki.phases.pipeline.cell.5.2"
              ]
            ]
          },
          {
            "kind": "note",
            "key": "wiki.phases.pipeline.1"
          }
        ]
      }
    ],
    "related": [
      "geometry",
      "generator",
      "region-rules",
      "overlap",
      "inscription"
    ]
  },
  {
    "id": "generator",
    "group": "flow",
    "title": "wiki.generator.title",
    "intro": "wiki.generator.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.generator.calculation.title",
        "blocks": [
          { "kind": "glossary", "ids": ["productionBase", "resonanceBase"] },
          {
            "kind": "calculation",
            "id": "generator"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.generator.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.generator.practice.0"
          }
        ]
      },
      {
        "id": "regions",
        "title": "rule.dv.confluence",
        "blocks": [{ "kind": "text", "key": "wiki.generator.confluence" }]
      }
    ],
    "related": [
      "terms",
      "region-rules",
      "efficiency",
      "routing"
    ]
  },
  {
    "id": "amplifier",
    "group": "flow",
    "title": "wiki.amplifier.title",
    "intro": "wiki.amplifier.intro",
    "sections": [
      {
        "id": "structure",
        "title": "wiki.amplifier.structure.title",
        "blocks": [
          { "kind": "text", "key": "wiki.amplifier.structure.0" },
          { "kind": "text", "key": "wiki.amplifier.structure.1" },
          { "kind": "text", "key": "wiki.amplifier.structure.2" },
          { "kind": "example", "id": "amp-wheel" },
          { "kind": "example", "id": "amp-petals" },
          { "kind": "example", "id": "amp-align" },
          { "kind": "example", "id": "amp-outlets" }
        ]
      },
      {
        "id": "calculation",
        "title": "wiki.amplifier.calculation.title",
        "blocks": [
          { "kind": "glossary", "ids": ["multiplier", "throughput", "ampPaintFollow"] },
          {
            "kind": "calculation",
            "id": "amplifier"
          }
        ]
      },
      {
        "id": "parameters",
        "title": "wiki.amplifier.parameters.title",
        "blocks": [
          { "kind": "glossary", "ids": ["ampScore", "ampStrokeCost", "ampParticipation", "ampWeight", "ampThroughput", "ampBaseThroughput", "ampGeometricThroughput"] },
          { "kind": "text", "key": "wiki.amplifier.parameters.0" },
          { "kind": "text", "key": "wiki.amplifier.parameters.1" },
          { "kind": "text", "key": "wiki.amplifier.parameters.2" }
        ]
      },
      {
        "id": "progression",
        "title": "wiki.amplifier.progression.title",
        "blocks": [
          { "kind": "glossary", "ids": ["ampChain", "ampFullDepth", "ampEfficiency", "ampFollow"] },
          { "kind": "text", "key": "wiki.amplifier.progression.0" },
          { "kind": "text", "key": "wiki.amplifier.progression.1" }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.amplifier.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.amplifier.practice.0"
          }
        ]
      },
      {
        "id": "regions",
        "title": "wiki.region-rules.title",
        "blocks": [{ "kind": "text", "key": "wiki.ink-processing.mixing.0" }]
      }
    ],
    "related": [
      "generator",
      "region-rules",
      "routing",
      "efficiency",
      "coating",
      "ink-bonus"
    ]
  },
  {
    "id": "routing",
    "group": "flow",
    "title": "wiki.routing.title",
    "intro": "wiki.routing.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.routing.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "routing"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.routing.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.routing.practice.0"
          }
        ]
      }
    ],
    "related": [
      "amplifier",
      "condenser",
      "altar"
    ]
  },
  {
    "id": "condenser",
    "group": "flow",
    "title": "wiki.condenser.title",
    "intro": "wiki.condenser.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.condenser.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "condenser"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.condenser.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.condenser.practice.0"
          }
        ]
      }
    ],
    "related": [
      "generator",
      "routing",
      "stardust"
    ]
  },
  {
    "id": "altar",
    "group": "flow",
    "title": "wiki.altar.title",
    "intro": "wiki.altar.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.altar.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "altar"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.altar.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.altar.practice.0"
          }
        ]
      }
    ],
    "related": [
      "routing",
      "pricing",
      "research"
    ]
  },
  {
    "id": "efficiency",
    "group": "geometry",
    "title": "wiki.efficiency.title",
    "intro": "wiki.efficiency.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.efficiency.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "efficiency"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.efficiency.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.efficiency.practice.0"
          }
        ]
      }
    ],
    "related": [
      "terms",
      "overlap",
      "sub"
    ]
  },
  {
    "id": "sub",
    "group": "embedding",
    "title": "wiki.sub.title",
    "intro": "wiki.sub.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.sub.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "sub"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.sub.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.sub.practice.0"
          },
          {
            "kind": "text",
            "key": "wiki.sub.practice.1"
          }
        ]
      }
    ],
    "related": [
      "sub-transfer",
      "solve",
      "inscription"
    ]
  },
  {
    "id": "inscription",
    "group": "embedding",
    "title": "wiki.inscription.title",
    "intro": "wiki.inscription.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.inscription.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "inscription"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.inscription.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.inscription.practice.0"
          }
        ]
      }
    ],
    "related": [
      "efficiency",
      "sub-transfer",
      "generator"
    ]
  },
  {
    "id": "pricing",
    "group": "progress",
    "title": "wiki.pricing.title",
    "intro": "wiki.pricing.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.pricing.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "pricing"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.pricing.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.pricing.practice.0"
          }
        ]
      }
    ],
    "related": [
      "research",
      "stardust",
      "ink-production"
    ]
  },
  {
    "id": "stardust",
    "group": "progress",
    "title": "wiki.stardust.title",
    "intro": "wiki.stardust.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.stardust.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "stardust"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.stardust.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.stardust.practice.0"
          }
        ]
      }
    ],
    "related": [
      "crown",
      "stars",
      "condenser"
    ]
  },
  {
    "id": "crown",
    "group": "progress",
    "title": "wiki.crown.title",
    "intro": "wiki.crown.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.crown.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "crown"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.crown.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.crown.practice.0"
          }
        ]
      }
    ],
    "related": [
      "stardust",
      "seal",
      "stars"
    ]
  },
  {
    "id": "seal",
    "group": "progress",
    "title": "wiki.seal.title",
    "intro": "wiki.seal.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.seal.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "seal"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.seal.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.seal.practice.0"
          },
          { "kind": "text", "key": "curve.requirements" }
        ]
      }
    ],
    "related": [
      "crown",
      "ink-production",
      "terms"
    ]
  },
  {
    "id": "trial",
    "group": "progress",
    "title": "wiki.trial.title",
    "intro": "wiki.trial.intro",
    "sections": [
      {
        "id": "calculation",
        "title": "wiki.trial.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "trial"
          }
        ]
      },
      {
        "id": "practice",
        "title": "wiki.trial.practice.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.trial.practice.0"
          }
        ]
      }
    ],
    "related": [
      "research",
      "geometry",
      "terms"
    ]
  },
  {
    "id": "overlap",
    "group": "geometry",
    "title": "wiki.overlap.title",
    "intro": "wiki.overlap.intro",
    "sections": [
      {
        "id": "retention",
        "title": "wiki.overlap.retention.title",
        "blocks": [
          {
            "kind": "formula",
            "key": "wiki.overlap.retention.0"
          },
          {
            "kind": "text",
            "key": "wiki.overlap.retention.1"
          }
        ]
      }
    ],
    "related": [
      "phases",
      "efficiency",
      "sub-transfer"
    ]
  },
  {
    "id": "sub-transfer",
    "group": "embedding",
    "title": "wiki.sub-transfer.title",
    "intro": "wiki.sub-transfer.intro",
    "sections": [
      {
        "id": "transfer",
        "title": "wiki.sub-transfer.transfer.title",
        "blocks": [
          {
            "kind": "formula",
            "key": "wiki.sub-transfer.transfer.0"
          },
          {
            "kind": "text",
            "key": "wiki.sub-transfer.transfer.1"
          }
        ]
      },
      {
        "id": "layers",
        "title": "wiki.sub-transfer.layers.title",
        "blocks": [
          {
            "kind": "steps",
            "items": [
              "wiki.sub-transfer.layers.step.0",
              "wiki.sub-transfer.layers.step.1",
              "wiki.sub-transfer.layers.step.2",
              "wiki.sub-transfer.layers.step.3"
            ]
          }
        ]
      },
      {
        "id": "references",
        "title": "wiki.sub-transfer.references.title",
        "blocks": [
          {
            "kind": "steps",
            "items": [
              "wiki.sub-transfer.references.step.0",
              "wiki.sub-transfer.references.step.1",
              "wiki.sub-transfer.references.step.2"
            ]
          },
          {
            "kind": "text",
            "key": "wiki.sub-transfer.references.change"
          },
          {
            "kind": "text",
            "key": "wiki.sub-transfer.references.copy"
          }
        ]
      }
    ],
    "related": [
      "sub",
      "overlap",
      "inscription",
      "solve"
    ]
  },
  {
    "id": "research",
    "group": "progress",
    "title": "wiki.research.title",
    "intro": "wiki.research.intro",
    "sections": [
      {
        "id": "discovery",
        "title": "wiki.research.discovery.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.research.discovery.0"
          },
          {
            "kind": "formula",
            "key": "wiki.research.discovery.1"
          }
        ]
      },
      {
        "id": "tools",
        "title": "wiki.research.tools.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.research.tools.0"
          }
        ]
      }
    ],
    "related": [
      "phases",
      "trial",
      "pricing"
    ]
  },
  {
    "id": "stars",
    "group": "progress",
    "title": "wiki.stars.title",
    "intro": "wiki.stars.intro",
    "sections": [
      {
        "id": "navigation",
        "title": "wiki.stars.navigation.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.stars.navigation.0"
          },
          {
            "kind": "text",
            "key": "wiki.stars.navigation.1"
          }
        ]
      }
    ],
    "related": [
      "stardust",
      "crown",
      "seal"
    ]
  },
  {
    "id": "console-start",
    "group": "console",
    "title": "wiki.console-start.title",
    "intro": "wiki.console-start.intro",
    "sections": [
      {
        "id": "run",
        "title": "wiki.console-start.run.title",
        "blocks": [
          {
            "kind": "steps",
            "items": [
              "wiki.console-start.run.step.0",
              "wiki.console-start.run.step.1",
              "wiki.console-start.run.step.2"
            ]
          }
        ]
      },
      {
        "id": "example",
        "title": "wiki.console-start.example.title",
        "blocks": [
          {
            "kind": "code",
            "value": "circle r=0.5 x=0 y=0\ntri r=0.3 x=0.2 y=0 rot=90"
          },
          {
            "kind": "text",
            "key": "wiki.console-start.example.1"
          }
        ]
      }
    ],
    "related": [
      "console-reference",
      "console-expressions",
      "console-loop",
      "console-errors"
    ]
  },
  {
    "id": "console-expressions",
    "group": "console",
    "title": "wiki.console-expressions.title",
    "intro": "wiki.console-expressions.intro",
    "sections": [
      {
        "id": "syntax",
        "title": "wiki.console-expressions.syntax.title",
        "blocks": [
          {
            "kind": "table",
            "headers": [
              "wiki.console-expressions.syntax.head.0",
              "wiki.console-expressions.syntax.head.1"
            ],
            "rows": [
              [
                "wiki.console-expressions.syntax.cell.0.0",
                "wiki.console-expressions.syntax.cell.0.1"
              ],
              [
                "wiki.console-expressions.syntax.cell.1.0",
                "wiki.console-expressions.syntax.cell.1.1"
              ],
              [
                "wiki.console-expressions.syntax.cell.2.0",
                "wiki.console-expressions.syntax.cell.2.1"
              ],
              [
                "wiki.console-expressions.syntax.cell.3.0",
                "wiki.console-expressions.syntax.cell.3.1"
              ]
            ]
          },
          {
            "kind": "code",
            "value": "circle r=sqrt(3)/2\ntri r=1/3 rot=90\ncircle r=0.1 x=cos(60)*0.5 y=sin(60)*0.5"
          },
          {
            "kind": "note",
            "key": "wiki.console-expressions.syntax.2"
          }
        ]
      }
    ],
    "related": [
      "console-start",
      "console-loop",
      "console-reference"
    ]
  },
  {
    "id": "console-transform",
    "group": "console",
    "title": "wiki.console-transform.title",
    "intro": "wiki.console-transform.intro",
    "sections": [
      {
        "id": "selection",
        "title": "wiki.console-transform.selection.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.console-transform.selection.0"
          },
          {
            "kind": "code",
            "value": "circle r=0.3\nmove dx=0.2 dy=0.1\nscale f=0.8\nturn a=30"
          }
        ]
      },
      {
        "id": "cleanup",
        "title": "wiki.console-transform.cleanup.title",
        "blocks": [
          { "kind": "text", "key": "wiki.console-transform.cleanup.0" },
          { "kind": "code", "value": "circle r=0.3\ncircle r=0.3\ncleanup" }
        ]
      },
      {
        "id": "pivot",
        "title": "wiki.console-transform.pivot.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.console-transform.pivot.0"
          },
          {
            "kind": "code",
            "value": "turn #1 a=45 x=0 y=0\nscale #1 f=0.5 x=0 y=0\nguide #1"
          }
        ]
      }
    ],
    "related": [
      "console-reference",
      "console-construct",
      "console-errors"
    ]
  },
  {
    "id": "console-construct",
    "group": "console",
    "title": "wiki.console-construct.title",
    "intro": "wiki.console-construct.intro",
    "sections": [
      {
        "id": "construction",
        "title": "wiki.console-construct.construction.title",
        "blocks": [
          {
            "kind": "code",
            "value": "tri r=0.5 rot=90\nincircle"
          },
          {
            "kind": "text",
            "key": "wiki.console-construct.construction.1"
          }
        ]
      },
      {
        "id": "sub",
        "title": "wiki.console-construct.sub.title",
        "blocks": [
          {
            "kind": "code",
            "value": "sub did=1 r=0.4 x=0 y=0 rot=0"
          },
          {
            "kind": "note",
            "key": "wiki.console-construct.sub.1"
          }
        ]
      }
    ],
    "related": [
      "geometry",
      "console-transform",
      "sub"
    ]
  },
  {
    "id": "console-loop",
    "group": "console",
    "title": "wiki.console-loop.title",
    "intro": "wiki.console-loop.intro",
    "sections": [
      {
        "id": "example",
        "title": "wiki.console-loop.example.title",
        "blocks": [
          {
            "kind": "code",
            "value": "for i=0..5 {\n  circle r=0.1+i*0.05\n}"
          },
          {
            "kind": "text",
            "key": "wiki.console-loop.example.1"
          }
        ]
      },
      {
        "id": "descending",
        "title": "wiki.console-loop.descending.title",
        "blocks": [
          {
            "kind": "code",
            "value": "for i=3..1 {\n  tri r=0.1*i x=0.2*i\n  move dy=0.1\n}"
          },
          {
            "kind": "text",
            "key": "wiki.console-loop.descending.1"
          }
        ]
      },
      {
        "id": "limits",
        "title": "wiki.console-loop.limits.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.console-loop.limits.0"
          },
          {
            "kind": "note",
            "key": "wiki.console-loop.limits.1"
          }
        ]
      }
    ],
    "related": [
      "console-start",
      "console-expressions",
      "console-errors"
    ]
  },
  {
    "id": "console-errors",
    "group": "console",
    "title": "wiki.console-errors.title",
    "intro": "wiki.console-errors.intro",
    "sections": [
      {
        "id": "checks",
        "title": "wiki.console-errors.checks.title",
        "blocks": [
          {
            "kind": "steps",
            "items": [
              "wiki.console-errors.checks.step.0",
              "wiki.console-errors.checks.step.1",
              "wiki.console-errors.checks.step.2",
              "wiki.console-errors.checks.step.3"
            ]
          },
          {
            "kind": "note",
            "key": "wiki.console-errors.checks.1"
          }
        ]
      }
    ],
    "related": [
      "console-loop",
      "solve",
      "console-reference"
    ]
  },
  {
    "id": "console-reference",
    "group": "console",
    "title": "wiki.console-reference.title",
    "intro": "wiki.console-reference.intro",
    "sections": [
      {
        "id": "commands",
        "title": "wiki.console-reference.commands.title",
        "blocks": [
          {
            "kind": "commands"
          }
        ]
      },
      {
        "id": "loop",
        "title": "wiki.console-reference.loop.title",
        "blocks": [
          {
            "kind": "code",
            "value": "for i=0..5 { circle r=0.1+i*0.05 }"
          },
          {
            "kind": "text",
            "key": "wiki.console-reference.loop.1"
          }
        ]
      }
    ],
    "related": [
      "console-start",
      "console-expressions",
      "console-loop"
    ]
  },
  {
    "id": "blueprint",
    "group": "flow",
    "title": "wiki.blueprint.title",
    "intro": "wiki.blueprint.intro",
    "sections": [
      {
        "id": "flow",
        "title": "wiki.blueprint.flow.title",
        "blocks": [
          {
            "kind": "steps",
            "items": [
              "wiki.blueprint.flow.step.0",
              "wiki.blueprint.flow.step.1",
              "wiki.blueprint.flow.step.2"
            ]
          },
          {
            "kind": "note",
            "key": "wiki.blueprint.flow.1"
          }
        ]
      }
    ],
    "related": [
      "routing",
      "generator",
      "automation"
    ]
  },
  {
    "id": "ley",
    "group": "flow",
    "title": "wiki.ley.title",
    "intro": "wiki.ley.intro",
    "sections": [
      { id: 'settlement', title: 'wiki.ley.settlement.title', blocks: [
        { kind: 'steps', items: [0, 1, 2, 3].map(i => `wiki.ley.settlement.${i}`) },
        { kind: 'note', key: 'wiki.ley.settlement.example' },
      ] },
      { id: 'terms', title: 'wiki.ley.terms.title', blocks: [
        { kind: 'glossary', ids: LEY_REWARD_TERMS.map(term => term.id) },
      ] },
      {
        "id": "geometry",
        "title": "wiki.ley.geometry.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.ley.geometry.0"
          }
        ]
      },
      {
        "id": "multiplier",
        "title": "wiki.ley.multiplier.title",
        "blocks": [
          {
            "kind": "formula",
            "key": "wiki.ley.multiplier.0"
          },
          {
            "kind": "text",
            "key": "wiki.ley.multiplier.1"
          },
          {
            "kind": "text",
            "key": "wiki.ley.multiplier.3"
          }
        ]
      }
    ],
    "related": [
      "generator",
      "seal",
      "research"
    ]
  },
  {
    "id": "automation",
    "group": "progress",
    "title": "wiki.automation.title",
    "intro": "wiki.automation.intro",
    "sections": [
      {
        "id": "goals",
        "title": "wiki.automation.goals.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.automation.goals.0"
          }
        ]
      },
      {
        "id": "supply",
        "title": "wiki.automation.supply.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.automation.supply.0"
          },
          {
            "kind": "formula",
            "key": "wiki.automation.supply.1"
          },
          {
            "kind": "note",
            "key": "wiki.automation.supply.2"
          }
        ]
      }
    ],
    "related": [
      "pricing",
      "blueprint",
      "offline"
    ]
  },
  {
    "id": "offline",
    "group": "progress",
    "title": "wiki.offline.title",
    "intro": "wiki.offline.intro",
    "sections": [
      {
        "id": "simulation",
        "title": "wiki.offline.simulation.title",
        "blocks": [
          {
            "kind": "formula",
            "key": "wiki.offline.simulation.0"
          },
          {
            "kind": "text",
            "key": "wiki.offline.simulation.1"
          }
        ]
      },
      {
        "id": "estimate",
        "title": "wiki.offline.estimate.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.offline.estimate.0"
          }
        ]
      }
    ],
    "related": [
      "automation",
      "pricing",
      "generator"
    ]
  },
  {
    "id": "album",
    "group": "progress",
    "title": "wiki.album.title",
    "intro": "wiki.album.intro",
    "sections": [
      {
        "id": "requirements",
        "title": "wiki.album.requirements.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.album.requirements.0"
          },
          { "kind": "text", "key": "wiki.album.grades" },
          { "kind": "formula", "key": "wiki.album.contribution" }
        ]
      },
      {
        "id": "payment",
        "title": "wiki.album.payment.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.album.payment.0"
          }
        ]
      }
    ],
    "related": [
      "trial",
      "seal",
      "pricing"
    ]
  }
]

WIKI_ENTRIES.push({id:'law-reference',group:'geometry',title:'wiki.catalog.rules.title',intro:'wiki.catalog.rules.intro',sections:[
 {id:'rules',title:'wiki.catalog.rules.title',blocks:[{kind:'reference',source:'rules'}]},
],related:['phases','term-index','research']})
WIKI_ENTRIES.push({id:'node-reference',group:'flow',title:'wiki.catalog.nodes.title',intro:'wiki.catalog.nodes.intro',sections:[
 {id:'elements',title:'wiki.catalog.elements.title',blocks:[{kind:'text',key:'wiki.catalog.elements.0'},{kind:'glossary',ids:['secondary','tertiary',...ELEMENTS]},{kind:'table',headers:['wiki.catalog.elements.name','wiki.catalog.elements.reading'],rows:ELEMENTS.map(id=>['res.'+id,'res.'+id+'.reading'])}]},
 {id:'nodes',title:'wiki.catalog.nodes.title',blocks:[{kind:'reference',source:'nodes'}]},
 {id:'recipes',title:'wiki.catalog.recipes.title',blocks:[{kind:'text',key:'wiki.catalog.recipes.0'},{kind:'recipes'}]},
 {id:'production',title:'wiki.catalog.production.title',blocks:[{kind:'text',key:'wiki.catalog.production.0'}]},
],related:['blueprint','amplifier','condenser']})
WIKI_ENTRIES.push({id:'painting',group:'geometry',title:'wiki.painting.title',intro:'wiki.painting.intro',sections:[
 ...['regions','strokes','workflow','preserve','symmetry','children'].map(id=>({id,title:'wiki.painting.'+id+'.title',blocks:[{kind:'text' as const,key:'wiki.painting.'+id+'.0'}]})),
 {id:'examples',title:'wiki.painting.examples.title',blocks:[{kind:'example',id:'paint-region'}]},
],related:['geometry','sub-transfer','coating','console-reference']})
const planarWikiLaws=['coreRegion','core','fusionRegion','boundary','ampCapacity','reference','symmetry','ampFollow'] as const
const sharedPaintIntroductions=new Set(['core','coreRegion','ampCapacity','ampFollow','symmetry'])
const paintWikiSections=(laws:readonly string[])=>laws.map(law=>({id:'law-'+law,title:'rule.paint.'+law,blocks:[{kind:'text' as const,key:sharedPaintIntroductions.has(law)?'rs.coating.law.'+law+'.desc':'wiki.coating.law.'+law+'.0'},{kind:'formula' as const,key:'wiki.coating.law.'+law+'.1'},{kind:'text' as const,key:'wiki.coating.law.'+law+'.2'}]}))
WIKI_ENTRIES.push({id:'coating',group:'geometry',title:'wiki.coating.title',intro:'coating.overview',sections:[
 {id:'progression',title:'wiki.coating.progression.title',blocks:[{kind:'text',key:'wiki.coating.refine.0'},{kind:'paintBranches'}]},
 {id:'quota',title:'wiki.coating.quota.title',blocks:[{kind:'glossary',ids:['paintQuota']},{kind:'text',key:'wiki.coating.quota.0'},{kind:'formula',key:'wiki.coating.quota.1'},{kind:'text',key:'wiki.coating.quota.2'},{kind:'example',id:'paint-decoration'}]},
 {id:'palette',title:'wiki.coating.palette.title',blocks:[{kind:'glossary',ids:['paint.color']},{kind:'text',key:'wiki.coating.palette.0'}]},
 ...paintWikiSections(planarWikiLaws),
 {id:'structure',title:'wiki.coating.structure.title',blocks:[{kind:'text',key:'wiki.coating.structure.0'},{kind:'example',id:'paint-core-choice'},{kind:'text',key:'wiki.coating.structure.1'},{kind:'example',id:'paint-pattern'},{kind:'text',key:'wiki.coating.structure.ring'},{kind:'example',id:'paint-ring'},{kind:'example',id:'paint-ring-fill'},{kind:'text',key:'wiki.coating.structure.scope'}]},
 {id:'refine',title:'wiki.coating.refine.title',blocks:[{kind:'formula',key:'wiki.coating.refine.1'},{kind:'text',key:'wiki.coating.refine.2'},{kind:'text',key:'wiki.coating.refine.upgradeExample'},{kind:'paintProgress'}]},
 {id:'amplifier',title:'wiki.amplifier.title',blocks:[{kind:'text',key:'wiki.coating.amplifier.0'},{kind:'text',key:'wiki.coating.amplifier.example'}]},
 {id:'reading',title:'wiki.coating.reading.title',blocks:[{kind:'glossary',ids:['paint.strength','paint.retention','paint.effective','paint.coverage','paint.score','paint.contribution']},{kind:'formula',key:'wiki.coating.reading.1'},{kind:'text',key:'wiki.coating.refine.example'}]},
 {id:'editing',title:'wiki.coating.editing.title',blocks:[{kind:'text',key:'wiki.coating.editing.0'}]},
],related:['amplifier','sub','confluence','research']})
const currentWikiIds=new Set(WIKI_ENTRIES.map(e=>e.id))
const addExamples=(entry:string,section:string,ids:string[])=>{
  const article=WIKI_ENTRIES.find(e=>e.id===entry)!,target=article.sections.find(s=>s.id===section)!
  target.blocks.push(...ids.map(id=>({kind:'example' as const,id})))
}
addExamples('geometry','basis',['circum','incircle'])
addExamples('generator','practice',['triangle'])
addExamples('amplifier','calculation',['amplifier'])
addExamples('overlap','retention',['overlap'])
addExamples('sub','practice',['sub','nest'])
addExamples('inscription','practice',['ins-word','ins-period','ins-mirror','ins-close'])
addExamples('generator','regions',['fusion'])
addExamples('ley','geometry',['ley-line','ley-cross','ley-ratio','ley-quad','ley-grid','ley-pappus','ley-desargues','ley-trio','ley-hub'])
WIKI_ENTRIES.find(e=>e.id==='ley')!.sections.push({id:'laws',title:'wiki.example.leyTitle',blocks:[{kind:'reference',source:'ley'}]})
WIKI_ENTRIES.find(e=>e.id==='ley')!.sections.push({id:'spellcraft',title:'wiki.spellcraft.title',blocks:[{kind:'text',key:'wiki.ley.spellcraft.link'}]})
WIKI_ENTRIES.find(e=>e.id==='ley')!.related.push('ley-spellcraft')
WIKI_ENTRIES.find(e=>e.id==='automation')!.sections.push({id:'familiars',title:'up.familiars',blocks:[{kind:'reference',source:'familiars'}]})
WIKI_ENTRIES.find(e => e.id === 'painting')!.sections.find(s => s.id === 'regions')!.blocks.unshift({ kind: 'glossary', ids: ['regionFill'] })
WIKI_ENTRIES.find(e => e.id === 'painting')!.sections.find(s => s.id === 'strokes')!.blocks.unshift({ kind: 'glossary', ids: ['strokePaint'] })
WIKI_ENTRIES.find(e=>e.id==='pricing')!.related.push('upgrade-reference')
WIKI_ENTRIES.find(e=>e.id==='stars')!.related.push('star-reference')
WIKI_ENTRIES.find(e=>e.id==='amplifier')!.related.push('research-reference','law-reference')
addExamples('coating','refine',['paint-core'])
addExamples('coating','amplifier',['paint-amplifier'])
for(const law of PAINT_LAWS)addExamples('coating','law-'+law,['paint-'+law])
addExamples('coating','law-fusionRegion',['paint-fusion-band'])
addExamples('coating','law-boundary',['paint-boundary-band'])
for(const entry of WIKI_ENTRIES){entry.related=entry.related.filter(id=>currentWikiIds.has(id));for(const section of entry.sections)section.blocks=section.blocks.filter(b=>!('key' in b)||!b.key.startsWith('wiki.ink-'));entry.sections=entry.sections.filter(s=>s.blocks.length)}

WIKI_ENTRIES.push({id:'post-elements',group:'geometry',title:'wiki.postElements.title',intro:'wiki.postElements.intro',sections:[
 {id:'geometry',title:'wiki.postElements.geometry.title',blocks:[{kind:'text',key:'wiki.postElements.geometry.0'},{kind:'formula',key:'wiki.postElements.formula'},{kind:'example',id:'threefold'}]},
 {id:'paint',title:'wiki.postElements.paint.title',blocks:[{kind:'text',key:'wiki.postElements.paint.0'},{kind:'example',id:'paint-threefold'}]},
],related:['phases','coating','node-reference']})


// Canonical destinations for concise interface help; full explanations stay searchable here.
WIKI_ENTRIES.push({ id: 'workshop-analysis', group: 'geometry', title: 'wiki.analysis.title', intro: 'wiki.analysis.intro', sections: [
  { id: 'quality', title: 'studio.sub.qualityTitle', blocks: [{ kind: 'text', key: 'studio.sub.qualityHelp' }, { kind: 'text', key: 'studio.bonuses.trial' }, { kind: 'text', key: 'wiki.analysis.quality.0' }] },
  { id: 'cores', title: 'studio.geometry.coreBreakdown', blocks: ['studio.geometry.coreBreakdown.help', 'studio.geometry.coreSub.help', 'studio.geometry.coreLocateHelp'].map(key => ({ kind: 'text' as const, key })) },
  { id: 'curves', title: 'studio.curve.contribution', blocks: [{ kind: 'text', key: 'studio.curve.benchmark' }, { kind: 'text', key: 'wiki.analysis.curves.0' }] },
  { id: 'comparison', title: 'studio.delta', blocks: [{ kind: 'text', key: 'studio.delta.help' }, { kind: 'text', key: 'wiki.analysis.comparison.0' }] },
  { id: 'attributes', title: 'studio.bonuses.tab.global', blocks: ['studio.bonuses.help', 'studio.bonuses.effective.help', 'studio.bonuses.four', 'studio.bonuses.conditions.help', 'studio.bonuses.conditions.trial', 'studio.bonuses.final.help', 'studio.bonuses.final.trial', 'wiki.analysis.attributes.0'].map(key => ({ kind: 'text' as const, key })) },
  { id: 'instances', title: 'studio.bonuses.instances', blocks: ['studio.bonuses.instances.help', 'studio.bonuses.instance.inactive.help', 'studio.bonuses.ley.help', 'studio.bonuses.ley.sum'].map(key => ({ kind: 'text' as const, key })) },
], related: ['generator', 'amplifier', 'overlap', 'sub-transfer', 'efficiency', 'trial', 'law-reference'] })
WIKI_ENTRIES.push({ id: 'sharing', group: 'start', title: 'wiki.sharing.title', intro: 'wiki.sharing.intro', sections: [
  { id: 'code', title: 'share.format.code', blocks: ['share.code.help', 'wiki.sharing.code.0', 'share.album.code.help', 'wiki.sharing.code.1'].map(key => ({ kind: 'text' as const, key })) },
  { id: 'images', title: 'wiki.sharing.images.title', blocks: ['share.media.help', 'share.svg.help', 'wiki.sharing.images.0', 'wiki.sharing.images.1'].map(key => ({ kind: 'text' as const, key })) },
], related: ['saves', 'album', 'sub-transfer', 'ley'] })
WIKI_ENTRIES.push({ id: 'saves', group: 'start', title: 'settings.slots.title', intro: 'wiki.saves.intro', sections: [
  { id: 'slots', title: 'settings.slots.title', blocks: [{ kind: 'text', key: 'settings.slots.help' }, { kind: 'text', key: 'wiki.saves.slots.0' }] },
  { id: 'files', title: 'wiki.saves.files.title', blocks: [{ kind: 'text', key: 'wiki.saves.files.0' }, { kind: 'text', key: 'wiki.saves.files.1' }] },
], related: ['sharing', 'offline', 'speedrun'] })
WIKI_ENTRIES.push({ id: 'speedrun', group: 'progress', title: 'speedrun.name', intro: 'speedrun.brief', sections: [
  { id: 'timing', title: 'wiki.speedrun.timing.title', blocks: [{ kind: 'text', key: 'speedrun.help' }] },
  { id: 'records', title: 'wiki.speedrun.records.title', blocks: [{ kind: 'text', key: 'speedrun.scope' }, { kind: 'text', key: 'wiki.speedrun.records.0' }] },
], related: ['offline', 'saves', 'album'] })
const overlapArticle = WIKI_ENTRIES.find(e => e.id === 'overlap')!
overlapArticle.sections.unshift({ id: 'counting', title: 'wiki.overlap.counting.title', blocks: [0, 1, 2, 3].map(i => ({ kind: 'text' as const, key: 'wiki.overlap.counting.' + i })) })
overlapArticle.sections.push({ id: 'inspection', title: 'wiki.overlap.inspection.title', blocks: [{ kind: 'text', key: 'wiki.overlap.inspection.0' }] })
overlapArticle.sections.find(s => s.id === 'retention')!.blocks.push({ kind: 'text', key: 'wiki.overlap.example' })
WIKI_ENTRIES.find(e => e.id === 'sub-transfer')!.sections.push({ id: 'inspection', title: 'studio.sub.title', blocks: ['studio.sub.help', 'studio.sub.mergedHelp', 'wiki.sub.inspection.0'].map(key => ({ kind: 'text' as const, key })) })
WIKI_ENTRIES.find(e => e.id === 'painting')!.sections.push({ id: 'precision', title: 'paint.editor.details', blocks: ['paint.editor.symmetricHint', 'paint.editor.preciseHint', 'paint.editor.economyHint'].map(key => ({ kind: 'text' as const, key })) })
WIKI_ENTRIES.find(e => e.id === 'painting')!.sections.find(s => s.id === 'strokes')!.blocks.push(...['whole', 'section', 'range'].map(id => ({ kind: 'text' as const, key: 'paint.editor.hint.' + id })))
WIKI_ENTRIES.find(e => e.id === 'painting')!.sections.find(s => s.id === 'regions')!.blocks.push(...['fill', 'band', 'confluence'].map(id => ({ kind: 'text' as const, key: 'paint.editor.hint.' + id })))
WIKI_ENTRIES.find(e => e.id === 'painting')!.sections.find(s => s.id === 'workflow')!.blocks.push({ kind: 'text', key: 'paint.editor.hint.picker' })
WIKI_ENTRIES.find(e => e.id === 'coating')!.sections.find(s => s.id === 'quota')!.blocks.push({ kind: 'text', key: 'coating.usage.note' })
WIKI_ENTRIES.find(e => e.id === 'coating')!.sections.find(s => s.id === 'refine')!.blocks.push({ kind: 'text', key: 'coating.marginal' }, { kind: 'text', key: 'wiki.coating.preview.0' })
WIKI_ENTRIES.find(e => e.id === 'coating')!.sections.find(s => s.id === 'law-core')!.blocks.push({ kind: 'text', key: 'wiki.coating.windCoverage' })
WIKI_ENTRIES.find(e => e.id === 'ley')!.sections.find(s => s.id === 'settlement')!.blocks.push(...['studio.bonuses.ley.sum', 'studio.bonuses.ley.help', 'ley.node.generator.help', 'ley.node.amplifier.help', 'ley.node.lens.help'].map(key => ({ kind: 'text' as const, key })))
WIKI_ENTRIES.find(e => e.id === 'ley')!.sections.push(
  { id: 'layouts', title: 'ley.presets', blocks: [{ kind: 'text', key: 'ley.preset.help' }, { kind: 'text', key: 'wiki.ley.layouts.0' }] },
  { id: 'sharing', title: 'ley.share.title', blocks: [{ kind: 'text', key: 'ley.share.help' }, { kind: 'text', key: 'wiki.ley.sharing.0' }] },
  { id: 'controls', title: 'ley.tools.guide.title', blocks: ['ley.tools.guide.move', 'ley.tools.guide.line', 'wiki.ley.controls.0'].map(key => ({ kind: 'text' as const, key })) },
)
WIKI_ENTRIES.find(e => e.id === 'blueprint')!.sections.push({ id: 'editing', title: 'bp.replace', blocks: [{ kind: 'text', key: 'bp.replace.help' }, { kind: 'text', key: 'wiki.blueprint.editing.0' }] })
WIKI_ENTRIES.find(e => e.id === 'album')!.sections.find(s => s.id === 'payment')!.blocks.push({ kind: 'text', key: 'album.review.direct' }, { kind: 'text', key: 'album.mul.help' }, { kind: 'text', key: 'album.legacy.help' })

WIKI_ENTRIES.find(e => e.id === 'automation')!.sections.find(s => s.id === 'goals')!.blocks.push({ kind: 'text', key: 'up.qty.target.help' })
