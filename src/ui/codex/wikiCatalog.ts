export type WikiBlock =
  | { kind: 'text' | 'note' | 'formula'; key: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'code'; value: string }
  | { kind: 'calculation'; id: string }
  | { kind: 'commands' }
  | { kind: 'glossary' }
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
    "id": "ink",
    "title": "wiki.group.ink",
    "icon": "inscription"
  },
  {
    "id": "console",
    "title": "wiki.group.console",
    "icon": "command"
  }
]

export const WIKI_ENTRIES: WikiEntry[] = [
  { id: 'region-rules', group: 'geometry', title: 'wiki.region-rules.title', intro: 'wiki.region-rules.intro',
    sections: [...['enclosure', 'annulus', 'shared', 'tangent', 'rotation', 'opposition']
      .map(kind => ({ id: kind, title: `rule.st.region.${kind}`, blocks: [{ kind: 'text' as const, key: `rule.st.region.${kind}.desc` }] })),
      { id: 'color', title: 'wiki.region-rules.color', blocks: [{ kind: 'text', key: 'wiki.ink-processing.coating.1' }, { kind: 'text', key: 'wiki.ink-processing.mixing.0' }] }],
    related: ['ink-processing', 'ink-bonus', 'amplifier', 'phases'] },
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
    "id": "ink-processing",
    "group": "ink",
    "title": "wiki.ink-processing.title",
    "intro": "processing.help",
    "sections": [
      { "id": "use", "title": "wiki.ink-processing.use.title", "blocks": [
        { "kind": "text", "key": "wiki.ink-processing.intro" },
        { "kind": "text", "key": "wiki.ink-processing.purpose" },
        { "kind": "text", "key": "processing.analysis.help" }
      ] },
      {"id":"methods","title":"processing.methods","blocks":[
        {"kind":"text","key":"processing.methods.help"},
        {"kind":"text","key":"wiki.processing.method.incircle"},
        {"kind":"text","key":"wiki.processing.method.circum"},
        {"kind":"text","key":"wiki.processing.method.partition"},
        {"kind":"text","key":"wiki.processing.method.closed-tangent"},
        {"kind":"text","key":"wiki.processing.method.annulus"},
        {"kind":"text","key":"wiki.processing.method.smooth"},
        {"kind":"text","key":"wiki.processing.method.equiangular"},
        {"kind":"text","key":"wiki.processing.method.multi-hole"},
        {"kind":"text","key":"wiki.processing.method.relay"},
        {"kind":"text","key":"wiki.processing.method.coaxial"},
        {"kind":"text","key":"wiki.processing.method.scaled"},
        {"kind":"text","key":"wiki.processing.method.spiral"}
      ]},
      {"id":"spatial","title":"processing.spatial","blocks":[
        {"kind":"text","key":"processing.spatial.help"},
        {"kind":"text","key":"wiki.processing.spatial.rooms"},
        {"kind":"text","key":"wiki.processing.spatial.weave"},
        {"kind":"text","key":"wiki.processing.spatial.hole"},
        {"kind":"text","key":"wiki.processing.spatial.compound"},
        {"kind":"formula","key":"wiki.processing.spatial.settlement"},
        {"kind":"text","key":"wiki.processing.spatial.phase"},
        {"kind":"text","key":"wiki.processing.spatial.compatibility"}
      ]},
      { "id": "progression", "title": "wiki.ink-processing.progression.title", "blocks": [
        { "kind": "text", "key": "wiki.ink-processing.progression.0" },
        { "kind": "text", "key": "wiki.ink-processing.progression.1" }
      ] },
      { "id": "trials", "title": "wiki.ink-processing.trials.title", "blocks": [
        { "kind": "text", "key": "wiki.ink-processing.trials.0" },
        { "kind": "formula", "key": "wiki.ink-processing.trials.1" },
        { "kind": "text", "key": "wiki.ink-processing.trials.2" }
      ] },
      { "id": "structure", "title": "processing.structure", "blocks": [
        { "kind": "text", "key": "processing.geometry.help" },
        { "kind": "table", "headers": ["processing.structure", "wiki.ui.context"], "rows": [
          ["processing.law.interweave", "processing.law.interweave.desc"],
          ["processing.law.harmony", "processing.law.harmony.desc"],
          ["processing.law.cycle", "processing.law.cycle.desc"],
          ["processing.law.enclosure", "processing.law.enclosure.desc"],
          ["processing.law.hierarchy", "processing.law.hierarchy.desc"],
          ["processing.law.correspondence", "processing.law.correspondence.desc"]
        ] }
      ] },
      {
        "id": "network",
        "title": "wiki.ink-processing.network.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.ink-processing.network.0"
          },
          { "kind": "text", "key": "processing.references" },
          {
            "kind": "note",
            "key": "wiki.ink-processing.network.1"
          }
        ]
      },
      {
        "id": "coating",
        "title": "wiki.ink-processing.coating.title",
        "blocks": [
          { "kind": "text", "key": "processing.color.help" },
          {
            "kind": "formula",
            "key": "wiki.ink-processing.coating.0"
          },
          {
            "kind": "text",
            "key": "wiki.ink-processing.coating.1"
          }
        ]
      },
      {
        "id": "mixing",
        "title": "wiki.ink-processing.mixing.title",
        "blocks": [
          { "kind": "text", "key": "processing.basic.help" },
          { "kind": "text", "key": "processing.mixing.help" },
          {
            "kind": "text",
            "key": "wiki.ink-processing.mixing.0"
          }
        ]
      },
      {
        "id": "settlement",
        "title": "wiki.ink-processing.settlement.title",
        "blocks": [
          { "kind": "text", "key": "processing.factor.help" },
          { "kind": "text", "key": "processing.yield.help" },
          {
            "kind": "formula",
            "key": "wiki.ink-processing.settlement.0"
          },
          {
            "kind": "text",
            "key": "wiki.ink-processing.settlement.1"
          },
          {
            "kind": "note",
            "key": "wiki.ink-processing.settlement.2"
          }
        ]
      },
      { "id": "preview", "title": "processing.preview", "blocks": [
        { "kind": "text", "key": "processing.preview.help" },
        { "kind": "steps", "items": ["processing.warning.kind", "processing.warning.locked", "processing.warning.empty", "processing.warning.limit"] },
        { "kind": "note", "key": "processing.limit" }
      ] }
    ],
      "related": [
        "region-rules",
        "ink-production",
        "ink-paint",
        "ink-bonus",
        "research"
      ]
  },
  {
    "id": "ink-production",
    "group": "ink",
    "title": "wiki.ink-production.title",
    "intro": "wiki.ink-production.intro",
    "sections": [
      {
        "id": "supply",
        "title": "wiki.ink-production.supply.title",
        "blocks": [
          {
            "kind": "text",
            "key": "ink.source.help"
          },
          {
            "kind": "formula",
            "key": "wiki.ink-production.supply.0"
          },
          {
            "kind": "text",
            "key": "wiki.ink-production.supply.1"
          }
        ]
      },
      {
        "id": "devices",
        "title": "wiki.ink-production.devices.title",
        "blocks": [
          { "kind": "text", "key": "ink.dyer.help" },
          { "kind": "text", "key": "ink.mixer.help" },
          {
            "kind": "text",
            "key": "wiki.ink-production.devices.0"
          }
        ]
      },
      {
        "id": "budget",
        "title": "wiki.ink-production.budget.title",
        "blocks": [
          { "kind": "formula", "key": "wiki.ink-production.budget.0" },
          { "kind": "text", "key": "wiki.ink-production.budget.1" }
        ]
      }
    ],
    "related": [
      "ink-paint",
      "ink-bonus",
      "ink-processing",
      "pricing"
    ]
  },
  {
    "id": "ink-paint",
    "group": "ink",
    "title": "wiki.ink-paint.title",
    "intro": "wiki.ink-paint.intro",
    "sections": [
      {
        "id": "material",
        "title": "wiki.ink-paint.material.title",
        "blocks": [
          { "kind": "text", "key": "ink.paint.help" },
          { "kind": "text", "key": "ink.precision.help" },
          {
            "kind": "text",
            "key": "wiki.ink-paint.material.0"
          }
        ]
      },
      {
        "id": "color",
        "title": "wiki.ink-paint.color.title",
        "blocks": [
          {
            "kind": "text",
            "key": "wiki.ink-paint.color.0"
          }
        ]
      },
      { "id": "billing", "title": "ink.preview", "blocks": [{ "kind": "text", "key": "ink.preview.help" }] },
      { "id": "sub", "title": "ink.sub.mode", "blocks": [{ "kind": "text", "key": "ink.sub.help" }] }
    ],
    "related": [
      "ink-production",
      "ink-bonus",
      "geometry"
    ]
  },
  {
    "id": "ink-bonus",
    "group": "ink",
    "title": "wiki.ink-bonus.title",
    "intro": "wiki.ink-bonus.intro",
    "sections": [
      {
        "id": "core",
        "title": "wiki.ink-bonus.core.title",
        "blocks": [
          {
            "kind": "formula",
            "key": "wiki.ink-bonus.core.0"
          },
          {
            "kind": "text",
            "key": "wiki.ink-bonus.core.1"
          },
          { "kind": "note", "key": "studio.ink.help" }
        ]
      },
      {
        "id": "amplifier",
        "title": "wiki.ink-bonus.amplifier.title",
        "blocks": [
          { "kind": "text", "key": "studio.ink.amp.help" },
          {
            "kind": "formula",
            "key": "wiki.ink-bonus.amplifier.0"
          },
          {
            "kind": "text",
            "key": "wiki.ink-bonus.amplifier.1"
          },
          {
            "kind": "text",
            "key": "wiki.ink-bonus.amplifier.2"
          }
        ]
      },
      {
        "id": "coupling",
        "title": "wiki.ink-bonus.coupling.title",
        "blocks": [
          {
            "kind": "formula",
            "key": "wiki.ink-bonus.coupling.0"
          },
          {
            "kind": "text",
            "key": "wiki.ink-bonus.coupling.1"
          }
        ]
      },
      {
        "id": "regions",
        "title": "wiki.region-rules.title",
        "blocks": [{ "kind": "formula", "key": "wiki.ink-processing.coating.0" }, { "kind": "text", "key": "wiki.ink-processing.mixing.0" }]
      }
    ],
    "related": [
      "ink-paint",
      "region-rules",
      "amplifier",
      "sub-transfer",
      "terms"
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
