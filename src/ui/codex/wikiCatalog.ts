import { SPATIAL_EXPLORATIONS } from '../../core/spatial/exploration'
import type { ReferenceSource } from './mechanismReference'
import { PAINT_LAWS } from '../../core/paint/types'
import { ELEMENTS } from '../../core/sigil/types'

export type WikiBlock =
  | { kind: 'text' | 'note' | 'formula'; key: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'code'; value: string; dimension?:2|3 }
  | { kind: 'calculation'; id: string }
  | { kind: 'commands' }
  | { kind: 'glossary' }
  | { kind: 'reference'; source: ReferenceSource }
  | { kind: 'recipes' | 'paintProgress' }
  | { kind:'example';id:string }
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
  {id:'research-reference',group:'progress',title:'wiki.catalog.research.title',intro:'wiki.catalog.research.intro',sections:[{id:'entries',title:'wiki.catalog.research.title',blocks:[{kind:'reference',source:'research'}]}],related:['research','law-reference']},
  {id:'named-reference',group:'geometry',title:'wiki.example.namedTitle',intro:'wiki.example.named',sections:[{id:'entries',title:'wiki.example.namedTitle',blocks:[{kind:'reference',source:'named'}]}],related:['geometry','trial','ley']},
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
          }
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
      }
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
          }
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
        "title": "wiki.region-rules.title",
        "blocks": [{ "kind": "text", "key": "wiki.ink-processing.mixing.0" }]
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
        "id": "calculation",
        "title": "wiki.amplifier.calculation.title",
        "blocks": [
          {
            "kind": "calculation",
            "id": "amplifier"
          }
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
          }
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
          },
          {
            "kind": "text",
            "key": "wiki.overlap.retention.2"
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
            "kind": "formula",
            "key": "wiki.ley.multiplier.2"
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
          }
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

WIKI_GROUPS.push({id:'dimension',title:'wiki.group.dimension',icon:'sub'})
WIKI_ENTRIES.push({id:'law-reference',group:'geometry',title:'wiki.catalog.rules.title',intro:'wiki.catalog.rules.intro',sections:[
 {id:'rules',title:'wiki.catalog.rules.title',blocks:[{kind:'reference',source:'rules'}]},
],related:['phases','term-index','research']})
WIKI_ENTRIES.push({id:'node-reference',group:'flow',title:'wiki.catalog.nodes.title',intro:'wiki.catalog.nodes.intro',sections:[
 {id:'elements',title:'wiki.catalog.elements.title',blocks:[{kind:'text',key:'wiki.catalog.elements.0'},{kind:'table',headers:['wiki.catalog.elements.name','wiki.catalog.elements.reading'],rows:ELEMENTS.map(id=>['res.'+id,'res.'+id+'.reading'])}]},
 {id:'nodes',title:'wiki.catalog.nodes.title',blocks:[{kind:'reference',source:'nodes'}]},
 {id:'recipes',title:'wiki.catalog.recipes.title',blocks:[{kind:'text',key:'wiki.catalog.recipes.0'},{kind:'recipes'}]},
 {id:'production',title:'wiki.catalog.production.title',blocks:[{kind:'text',key:'wiki.catalog.production.0'}]},
],related:['blueprint','amplifier','condenser','dimension']})
WIKI_ENTRIES.push({id:'spatial-tools',group:'dimension',title:'wiki.catalog.spatial.title',intro:'wiki.catalog.spatial.intro',sections:[
 {id:'tools',title:'wiki.catalog.spatial.title',blocks:[{kind:'reference',source:'spatialTools'}]},
 {id:'editing',title:'wiki.dimension.editing.title',blocks:[{kind:'reference',source:'editorFunctions'},{kind:'text',key:'wiki.dimension.parameters.0'}]},
],related:['dimension','spatial-console','console-reference','solve']})
WIKI_ENTRIES.push({id:'spatial-console',group:'console',title:'wiki.spatialConsole.title',intro:'wiki.spatialConsole.intro',sections:[
 {id:'syntax',title:'wiki.example.method',blocks:[{kind:'text',key:'wiki.spatialConsole.syntax'},{kind:'code',dimension:3,value:'sphere x=0 y=0 z=0 r=0.4\nsolid kind=cube x=0 y=0 z=0 r=0.2\ncircle x=0 y=0 z=0 r=0.4 rx=90'},{kind:'text',key:'wiki.spatialConsole.derive'},{kind:'code',dimension:3,value:'sphere r=0.5\nplane z=0.3\nderive spherePlane #1 #2'},{kind:'text',key:'wiki.spatialConsole.paint'},{kind:'code',dimension:3,value:'circle r=0.4\npaint #1 color=fire from=0.25 to=0.75 strength=1'}]},
 {id:'permissions',title:'wiki.spatialConsole.permissions.title',blocks:[{kind:'text',key:'wiki.spatialConsole.permissions'}]},
],related:['spatial-tools','dimension','console-expressions','coating']})
WIKI_ENTRIES.push({id:'dimension',group:'dimension',title:'wiki.dimension.title',intro:'wiki.dimension.intro',sections:[
 {id:'chapters',title:'wiki.dimension.chapters.title',blocks:[{kind:'text',key:'wiki.dimension.chapters.0'},{kind:'text',key:'wiki.dimension.chapters.1'}]},
 {id:'world',title:'wiki.dimension.world.title',blocks:[{kind:'text',key:'wiki.dimension.world.0'},{kind:'text',key:'wiki.dimension.results.0'},{kind:'text',key:'wiki.dimension.world.1'},{kind:'formula',key:'wiki.dimension.world.2'}]},
 {id:'ending',title:'wiki.dimension.ending.title',blocks:[{kind:'text',key:'wiki.dimension.ending.0'},{kind:'formula',key:'wiki.dimension.ending.demand'},{kind:'text',key:'wiki.dimension.ending.1'}]},
 {id:'geometry',title:'wiki.dimension.geometry.title',blocks:[{kind:'text',key:'wiki.dimension.geometry.0'},{kind:'text',key:'wiki.dimension.objects.0'}]},
 {id:'planes',title:'wiki.dimension.planes.title',blocks:[{kind:'text',key:'wiki.dimension.planes.0'}]},
 {id:'navigation',title:'wiki.dimension.navigation.title',blocks:[{kind:'text',key:'wiki.dimension.navigation.0'}]},
 {id:'workbench',title:'wiki.dimension.workbench.title',blocks:[{kind:'text',key:'wiki.dimension.workbench.0'},{kind:'text',key:'wiki.dimension.workbench.1'}]},
 {id:'fusion',title:'wiki.dimension.fusion.title',blocks:[{kind:'text',key:'wiki.dimension.fusion.0'},{kind:'formula',key:'wiki.dimension.fusion.1'},{kind:'text',key:'wiki.dimension.normal.0'},{kind:'text',key:'wiki.dimension.metrics.0'},{kind:'text',key:'wiki.dimension.sources.0'}]},
 {id:'links',title:'wiki.dimension.links.title',blocks:[{kind:'text',key:'wiki.dimension.links.0'},{kind:'formula',key:'wiki.dimension.links.1'}]},
 {id:'duality',title:'wiki.dimension.duality.title',blocks:[{kind:'text',key:'wiki.dimension.duality.0'}]},
 {id:'solids',title:'spatial.kind.solid',blocks:[{kind:'text',key:'wiki.dimension.solids.0'},{kind:'reference',source:'solids'}]},
 {id:'growth',title:'stat.dimension.solidGrowth',blocks:[{kind:'text',key:'wiki.dimension.growth.0'},{kind:'formula',key:'wiki.dimension.growth.1'},{kind:'text',key:'wiki.dimension.growth.example'}]},
 {id:'exploration',title:'wiki.dimension.exploration.title',blocks:[{kind:'table',headers:['wiki.dimension.exploration.name','wiki.dimension.exploration.condition'],rows:SPATIAL_EXPLORATIONS.map(e=>['dimension.explore.'+e.id,'dimension.explore.'+e.id+'.desc'])}]},
 {id:'previews',title:'wiki.dimension.previews.title',blocks:[{kind:'text',key:'wiki.dimension.previews.0'}]},
 {id:'furnace',title:'wiki.dimension.furnace.title',blocks:[{kind:'text',key:'wiki.dimension.furnace.0'}]},
 {id:'migration',title:'wiki.dimension.migration.title',blocks:[{kind:'text',key:'wiki.dimension.migration.0'}]},
],related:['spatial-tools','node-reference','confluence','sub','research','blueprint']})
WIKI_ENTRIES.push({id:'painting',group:'geometry',title:'wiki.painting.title',intro:'wiki.painting.intro',sections:[
 ...['regions','strokes','workflow','preserve','symmetry','children'].map(id=>({id,title:'wiki.painting.'+id+'.title',blocks:[{kind:'text' as const,key:'wiki.painting.'+id+'.0'}]})),
 {id:'examples',title:'wiki.painting.examples.title',blocks:[{kind:'example',id:'paint-region'}]},
],related:['geometry','sub-transfer','coating','console-reference']})
const planarWikiLaws=['coreRegion','core','fusionRegion','boundary','ampCapacity','reference','symmetry','ampFollow'] as const
const spatialWikiLaws=['weave','domain','link','duality'] as const
const paintWikiSections=(laws:readonly string[])=>laws.map(law=>({id:'law-'+law,title:'rule.paint.'+law,blocks:[{kind:'text' as const,key:'wiki.coating.law.'+law+'.0'},{kind:'formula' as const,key:'wiki.coating.law.'+law+'.1'},{kind:'text' as const,key:'wiki.coating.law.'+law+'.2'}]}))
WIKI_ENTRIES.push({id:'coating',group:'geometry',title:'wiki.coating.title',intro:'coating.overview',sections:[
 {id:'progression',title:'wiki.coating.progression.title',blocks:[{kind:'text',key:'wiki.coating.progression.0'},{kind:'table',headers:['wiki.coating.progression.stage','wiki.coating.progression.study','wiki.coating.progression.use'],rows:[1,2,3,4,5,6].map(i=>['wiki.coating.progression.stage.'+i,'wiki.coating.progression.study.'+i,'wiki.coating.progression.use.'+i])},{kind:'text',key:'wiki.coating.progression.1'}]},
 {id:'quota',title:'wiki.coating.quota.title',blocks:[{kind:'text',key:'wiki.coating.quota.0'},{kind:'formula',key:'wiki.coating.quota.1'},{kind:'text',key:'wiki.coating.quota.2'},{kind:'example',id:'paint-decoration'}]},
 {id:'palette',title:'wiki.coating.palette.title',blocks:[{kind:'text',key:'wiki.coating.palette.0'}]},
 {id:'laws',title:'wiki.coating.laws.title',blocks:planarWikiLaws.map(law=>({kind:'text' as const,key:'rs.coating.law.'+law+'.desc'}))},
 ...paintWikiSections(planarWikiLaws),
 {id:'structure',title:'wiki.coating.structure.title',blocks:[{kind:'text',key:'wiki.coating.structure.0'},{kind:'example',id:'paint-core-choice'},{kind:'text',key:'wiki.coating.structure.1'},{kind:'example',id:'paint-pattern'},{kind:'text',key:'wiki.coating.structure.ring'},{kind:'example',id:'paint-ring'},{kind:'example',id:'paint-ring-fill'},{kind:'text',key:'wiki.coating.structure.scope'}]},
 {id:'spatial-extension',title:'wiki.coating.spatial.title',blocks:[{kind:'text',key:'wiki.coating.spatial.0'}]},
 ...paintWikiSections(spatialWikiLaws),
 {id:'refine',title:'wiki.coating.refine.title',blocks:[{kind:'text',key:'wiki.coating.refine.0'},{kind:'table',headers:['wiki.coating.coefficient.law','wiki.coating.coefficient.base','wiki.coating.coefficient.step','wiki.coating.coefficient.max'],rows:PAINT_LAWS.map(law=>['rule.paint.'+law,...['base','step','max'].map(part=>'wiki.coating.coefficient.'+law+'.'+part)])},{kind:'formula',key:'wiki.coating.refine.1'},{kind:'text',key:'wiki.coating.refine.2'},{kind:'text',key:'wiki.coating.refine.upgradeExample'},{kind:'paintProgress'}]},
 {id:'amplifier',title:'wiki.amplifier.title',blocks:[{kind:'text',key:'wiki.coating.amplifier.0'},{kind:'text',key:'wiki.coating.amplifier.example'}]},
 {id:'reading',title:'wiki.coating.reading.title',blocks:[{kind:'text',key:'wiki.coating.reading.0'},{kind:'formula',key:'wiki.coating.reading.1'},{kind:'text',key:'wiki.coating.refine.example'}]},
 {id:'editing',title:'wiki.coating.editing.title',blocks:[{kind:'text',key:'wiki.coating.editing.0'}]},
],related:['dimension','amplifier','sub','confluence','research']})
const currentWikiIds=new Set(WIKI_ENTRIES.map(e=>e.id))
const addExamples=(entry:string,section:string,ids:string[])=>{
  const article=WIKI_ENTRIES.find(e=>e.id===entry)!,target=article.sections.find(s=>s.id===section)??article.sections[0]
  target.blocks.push(...ids.map(id=>({kind:'example' as const,id})))
}
addExamples('geometry','basis',['circum','incircle'])
addExamples('generator','practice',['triangle'])
addExamples('amplifier','calculation',['amplifier'])
addExamples('overlap','geometry',['overlap'])
addExamples('sub','reference',['sub','nest'])
addExamples('inscription','inscription',['ins-word','ins-period','ins-mirror','ins-close'])
addExamples('generator','regions',['fusion'])
addExamples('ley','geometry',['ley-line','ley-cross','ley-ratio','ley-quad','ley-grid','ley-pappus','ley-desargues','ley-trio','ley-hub'])
WIKI_ENTRIES.find(e=>e.id==='ley')!.sections.push({id:'laws',title:'wiki.example.leyTitle',blocks:[{kind:'reference',source:'ley'}]})
addExamples('dimension','geometry',['orthogonal','skew'])
addExamples('dimension','planes',['plane-points'])
addExamples('dimension','fusion',['binary','ternary'])
addExamples('dimension','links',['linked'])
addExamples('dimension','duality',['duality','space-symmetry'])
addExamples('dimension','growth',['tetrahedron'])
addExamples('coating','refine',['paint-core'])
addExamples('coating','amplifier',['paint-amplifier'])
addExamples('dimension','world',['support-shell','support-solid','support-dual','noncoplanar'])
for(const law of PAINT_LAWS)addExamples('coating','law-'+law,['paint-'+law])
addExamples('coating','law-fusionRegion',['paint-fusion-band'])
addExamples('coating','law-boundary',['paint-boundary-band'])
for(const entry of WIKI_ENTRIES){entry.related=entry.related.filter(id=>currentWikiIds.has(id));for(const section of entry.sections)section.blocks=section.blocks.filter(b=>!('key' in b)||!b.key.startsWith('wiki.ink-'));entry.sections=entry.sections.filter(s=>s.blocks.length)}
