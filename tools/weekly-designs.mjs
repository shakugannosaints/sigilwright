// Offline design probes for the weekly judge. Only the selected starter goes into the game.
const TAU = 2 * Math.PI
const forms = { fire: ['tri', 3], earth: ['square', 4], water: ['hex', 6], aether: ['pent', 5] }
const circle = (x, y, r) => ['circle', { cx: x, cy: y, r }]
const ray = (x, y, a) => ['ray', { x, y, a }]
const star = () => ['star', { cx: 0, cy: 0, R: 1, rot: 0, n: 7, k: 2 }]
const core = (e, x, y, r, rot = 0) => [forms[e][0], { cx: x, cy: y, R: r, rot }]
const apothem = e => Math.cos(Math.PI / forms[e][1])
const sub = (x, y, r) => ['sub', { cx: x, cy: y, r, did: 1, rot: 0 }]
const orbit = (n, d) => Array.from({ length: n }, (_, i) => {
  const a = i * TAU / n
  return [d * Math.cos(a), d * Math.sin(a), a]
})
const room = (e, x, y, r) => [core(e, x, y, r), circle(x, y, r), circle(x, y, r * apothem(e))]
const chain = (e, f, x, y, r) => [
  ...room(e, x, y, r), core(f, x, y, r * apothem(e)), circle(x, y, r * apothem(e) * apothem(f)),
]
const loose = (e, n, r) => Array.from({ length: n }, (_, i) => core(e, 0, 0, r, i * TAU / (forms[e][1] * n)))
const spokes = (x, y, r, n, rot) => orbit(n, 1).map(([, , a]) =>
  ['segment', { x1: x, y1: y, x2: x + r * Math.cos(a + rot), y2: y + r * Math.sin(a + rot) }])

export function supplyDesigns([a, b]) {
  const candidates = []
  for (let na = 1; na <= 6; na++) for (let nb = 1; nb <= 6; nb++) {
    const shapes = [...loose(a, na, 1), ...loose(b, nb, 1)]
    candidates.push({ family: 'ward', shapes }, { family: 'ward', shapes: [...shapes, circle(0, 0, apothem(a)), circle(0, 0, apothem(b))] })
  }
  for (let n = 2; n <= 7; n++) for (let na = 1; na < n; na++) {
    const r = Math.min(.34, .54 * Math.sin(Math.PI / n))
    const places = orbit(n, .59)
    const groups = places.map(([x, y], i) => room(i < na ? a : b, x, y, r))
    candidates.push({ family: 'chambers', shapes: groups.flat() },
      { family: 'chambers', shapes: [...groups.flat(), ...places.map(([x, y]) => circle(x, y, r * 1.16))] })
  }
  for (const [e, f] of [[a, b], [b, a]]) for (let n = 1; n <= 4; n++) {
    const places = orbit(n, n === 1 ? 0 : .54)
    const r = n === 1 ? 1 : .38
    const chains = places.flatMap(([x, y]) => chain(e, f, x, y, r))
    candidates.push({ family: 'chains', shapes: chains })
    for (const extra of [a, b]) for (const copies of [1, 2, 3]) {
      candidates.push({ family: 'chains', shapes: [...chains, ...loose(extra, copies, n === 1 ? .78 : 1)] })
    }
  }
  for (const [e, f] of [[a, b], [b, a]]) {
    const r = apothem(e)
    for (let outer = 1; outer <= 4; outer++) for (let inner = 1; inner <= 5; inner++) {
      const shapes = [...loose(e, outer, 1), ...loose(f, inner, r), circle(0, 0, r), circle(0, 0, r * apothem(f))]
      candidates.push({ family: 'shared-chain', shapes }, { family: 'star-chain', shapes: [...shapes, star()] })
    }
    for (const n of [2, 3, 4, 5, 6]) for (const extra of [false, true]) {
      const shapes = []
      for (const [, , a] of orbit(n, 1)) for (const [element, angle] of [[e, a], [f, a + Math.PI / n]]) {
        const x = .51 * Math.cos(angle), y = .51 * Math.sin(angle)
        const radius = Math.min(.26, .73 / n + .035)
        shapes.push(core(element, x, y, radius, angle), circle(x, y, radius))
        if (element === e || extra) shapes.push(circle(x, y, radius * apothem(element)))
      }
      candidates.push({ family: 'orbital-chambers', shapes }, { family: 'star-chambers', shapes: [...shapes, star()] })
    }
  }
  return candidates
}

export function fusionDesigns([a, b]) {
  const candidates = []
  const third = Object.keys(forms).find(e => e !== a && e !== b)
  for (let n = 1; n <= 4; n++) {
    const r = n === 1 ? .46 : n === 2 ? .29 : .23
    for (const trim of [0, 1, 2]) {
      const shapes = []
      for (const [x, y, angle] of orbit(n, n === 1 ? 0 : .54)) {
        for (const [side, e] of [[-1, a], [1, b]]) {
          // Each core lies exclusively on its side of this lens.
          const dx = side * Math.cos(angle), dy = side * Math.sin(angle)
          const cx = x + dx * r * .85, cy = y + dy * r * .85
          const radius = r * .6
          shapes.push(circle(x + dx * r / 2, y + dy * r / 2, r), core(e, cx, cy, radius))
          if (trim >= 1) shapes.push(circle(cx, cy, radius))
          if (trim >= 2) shapes.push(circle(cx, cy, radius * apothem(e)))
        }
      }
      const family = n === 1 ? 'single-lens' : 'lens-array'
      candidates.push({ family, shapes }, { family: 'star-lenses', shapes: [...shapes, star()] })
      for (const e of [a, b, third]) for (const copies of [1, 2, 3, 4]) {
        candidates.push({ family: 'lens-and-ward', shapes: [...shapes, ...loose(e, copies, 1)] })
      }
      const chamber = room(third, 0, 0, .31)
      candidates.push({ family: 'central-chamber', shapes: [...shapes, ...chamber, star()] })
    }
  }
  // Strengthen one side of the same confluence instead of spending those shapes on more lenses.
  for (const [e, f] of [[a, b], [b, a]]) for (const r of [.36, .52]) {
    for (const extra of [0, 1, 2, 3]) {
      const x = r * .85, radius = r * .60
      const shapes = [circle(-r / 2, 0, r), circle(r / 2, 0, r), ...chain(e, f, -x, 0, radius),
        ...room(f, x, 0, radius), ...loose(e, extra, 1)]
      candidates.push({ family: 'chain-lens', shapes }, { family: 'star-chain-lens', shapes: [...shapes, star()] })
    }
  }
  return candidates
}

export function windDesigns(e) {
  const candidates = []
  for (const arms of [3, 4, 5, 6, 8, 12]) for (const copies of [1, 2, 3, 4]) {
    const ward = [...spokes(0, 0, 1, arms, 0), ...loose(e, copies, 1)]
    candidates.push({ family: 'shared-rim', shapes: ward },
      { family: 'shared-rim', shapes: [...ward, circle(0, 0, apothem(e))] })
    const r = apothem(e)
    const hub = [...spokes(0, 0, r, arms, 0), ...loose(e, copies, 1), circle(0, 0, r)]
    candidates.push({ family: 'inner-hub', shapes: hub }, { family: 'star-hub', shapes: [...hub, star()] })
    for (const n of [2, 3, 4]) {
      const hubs = orbit(n, .46).flatMap(([x, y, a]) => [...spokes(x, y, .24, arms, a), circle(x, y, .24)])
      candidates.push({ family: 'separate-hubs', shapes: [...hubs, ...loose(e, copies, 1)] },
        { family: 'star-hubs', shapes: [...hubs, ...loose(e, copies, .35), circle(0, 0, .35), star()] })
    }
  }
  return candidates
}

export function threeElementDesigns(elements) {
  const candidates = []
  for (let i = 0; i < elements.length; i++) {
    const [a, b, c] = [0, 1, 2].map(offset => elements[(i + offset) % elements.length])
    for (const n of [1, 2, 3]) for (const m of [1, 2, 3]) {
      candidates.push({ family: 'ward', shapes: [...loose(a, n, 1), ...loose(b, m, 1), ...loose(c, 1, 1)] })
      candidates.push({ family: 'chains', shapes: [...chain(a, b, 0, 0, 1), ...loose(c, n, 1), ...loose(b, m, .65)] })
      const chambers = [a, ...Array(n).fill(b), ...Array(m).fill(c)]
      candidates.push({ family: 'chambers', shapes: orbit(chambers.length, .59).flatMap(([x, y], j) => room(chambers[j], x, y, .22)) })
    }
  }
  return candidates
}

export function subarrayDesigns([a, b]) {
  const candidates = []
  for (const [e, f] of [[a, b], [b, a]]) for (const n of [1, 2, 3, 4]) {
    const places = orbit(n, n === 1 ? 0 : .46)
    for (const r of n === 1 ? [.72, .95] : [.3, .50]) {
      const refs = places.map(([x, y]) => sub(x, y, r))
      for (const copies of [1, 2, 3]) {
        candidates.push(
          { family: 'single-element-child', child: [...loose(e, copies, 1), circle(0, 0, apothem(e))],
            shapes: [...refs, ...room(f, 0, 0, 1)] },
          { family: 'mixed-child', child: chain(e, f, 0, 0, 1), shapes: [...refs, ...loose(f, copies, 1)] },
          { family: 'parent-chain', child: room(f, 0, 0, 1), shapes: [...refs, ...chain(e, f, 0, 0, 1), ...loose(e, copies, .7)] },
        )
      }
    }
  }
  return candidates
}

export function amplifierDesigns() {
  const candidates = []
  for (let rings = 1; rings <= 26; rings += 2) for (let leads = 0; leads <= 16; leads += 2) {
    candidates.push({ family: 'rings-and-leads', shapes: [
      ...Array.from({ length: rings }, (_, i) => circle(0, 0, .06 + .92 * i / Math.max(1, rings - 1))),
      ...orbit(leads, .99).map(([x, y, a]) => ray(x, y, a)),
    ] })
  }
  for (let n = 3; n <= 14; n++) for (const tangent of [false, true]) for (const leads of [false, true]) {
    const ratio = Math.sin(Math.PI / n) * (tangent ? 1 : 1.5)
    if (ratio >= 1) continue
    const d = .95 / (1 + ratio), r = d * ratio
    const places = orbit(n, d)
    const shapes = places.flatMap(([x, y, a]) => {
      const member = circle(x, y, r)
      return leads ? [member, ray(.95 * Math.cos(a), .95 * Math.sin(a), a)] : [member]
    })
    const family = tangent ? 'tangent' : 'petals'
    candidates.push({ family, shapes }, { family, shapes: [...shapes, circle(0, 0, d - r)] })
  }
  return candidates
}

export function mixedWindDesigns(elements) {
  const designs = []
  for (let i = 0; i < elements.length; i++) {
    const [a, b, c] = elements.map((_, j) => elements[(i + j) % elements.length])
    for (const arms of [3, 4, 6, 8]) for (const copies of [1, 2, 3]) {
      const rim = [...loose(a, copies, 1), ...loose(b, 1, 1), ...(c ? loose(c, 1, 1) : [])]
      const centered = [...spokes(0, 0, 1, arms, 0), ...rim]
      const inner = [...spokes(0, 0, apothem(a), arms, 0), ...rim, circle(0, 0, apothem(a))]
      designs.push({ family: 'shared-rim', shapes: centered }, { family: 'inner-hub', shapes: inner })
      for (const n of [1, 2, 3]) {
        const hubs = orbit(n, n === 1 ? 0 : .45).flatMap(([x, y, angle]) =>
          [...spokes(x, y, .25, arms, angle), circle(x, y, .25)])
        const crown = c ? room(c, 0, 0, .42) : []
        designs.push({ family: 'separate-hubs', shapes: [...hubs, ...rim] },
          { family: 'chain-and-hubs', shapes: [...hubs, ...chain(a, b, 0, 0, 1), ...loose(a, copies, .6), ...crown] },
          { family: 'star-hubs', shapes: [...hubs, star(), ...room(a, -.32, 0, .28), ...room(b, .32, 0, .28), ...crown] })
      }
    }
  }
  return designs
}

export function pentagonDesigns(designs) {
  const result = [...designs]
  for (const { family, shapes } of designs) {
    const crowns = shapes.filter(([prim]) => prim === 'pent').map(([, p]) => ['star', { ...p, n: 5, k: 2 }])
    if (!crowns.length) continue
    result.push({ family: family + '-pentad', shapes: [...shapes, crowns[0]] })
    if (crowns.length > 1) result.push({ family: family + '-pentad', shapes: [...shapes, ...crowns] })
  }
  return result
}

// Equal circles are the production domains. The three layouts spend different numbers
// of shapes on domains, source cores and supports. A binary confluence can use a core only once.
export function confluenceDesigns(shared, left, right) {
  const results = []
  function source(e, x, y, r, trim, angle = 0) {
    const pieces = e === 'wind' ? spokes(x, y, r, 4, angle) : [core(e, x, y, r, angle)]
    if (trim) pieces.push(circle(x, y, r))
    if (trim === 2) pieces.push(circle(x, y, r * (e === 'wind' ? 1.3 : apothem(e))))
    return pieces
  }
  function triad(x, y, r, trim, double) {
    return [shared, left, right].flatMap((e, i) => {
      const a = i * TAU / 3, dx = Math.cos(a), dy = Math.sin(a), d = r / Math.sqrt(3)
      const sx = x + (d + .36 * r) * dx, sy = y + (d + .36 * r) * dy
      const pieces = [circle(x + d * dx, y + d * dy, r), ...source(e, sx, sy, r * .56, trim[i], a)]
      if (double && i === 0) pieces.push(...source(e, sx - dy * r * .31, sy + dx * r * .31, r * .48, 0, a + .2))
      return pieces
    })
  }
  for (const trim of [[0, 0, 0], [1, 1, 1], [2, 1, 1], [1, 2, 0], [1, 0, 2], [2, 2, 1], [2, 1, 2], [2, 2, 2]]) {
    const r = .45, side = r * .52
    const linked = [-r, 0, r].map(x => circle(x, 0, r)).concat(
      source(left, -1.36 * r, 0, side, trim[1]), source(right, 1.36 * r, 0, side, trim[2]),
      source(shared, .20 * r, .25 * r, side, trim[0]), source(shared, -.20 * r, -.25 * r, side, trim[0]))
    const separate = [[-.46, left, trim[1]], [.46, right, trim[2]]].flatMap(([x, e, support]) =>
      [circle(x, -.155, .31), circle(x, .155, .31), ...source(e, x, -.27, .178, support), ...source(shared, x, .27, .178, trim[0])])
    const layouts = [
      ['linked-lenses', linked], ['separate-lenses', separate], ['triad', triad(0, 0, .51, trim, false)],
      ['split-source-triad', triad(0, 0, .51, trim, true)],
      ['two-triads', [...triad(-.46, 0, .30, trim, false), ...triad(.46, 0, .30, trim, false)]],
    ]
    for (const [family, shapes] of layouts) {
      results.push({ family, shapes }, { family: 'star-' + family, shapes: [...shapes, star()] })
      for (const e of [shared, left, right]) {
        const rim = e === 'wind' ? spokes(0, 0, 1, 4, 0) : loose(e, 2, 1)
        results.push({ family: 'rim-' + family, shapes: [...shapes, ...rim] })
      }
    }
    for (const [e, support] of [[left, trim[1]], [right, trim[2]]]) for (const n of [1, 2]) {
      const radius = n === 1 ? .52 : .30
      const shapes = orbit(n, n === 1 ? 0 : .46).flatMap(([x]) => [
        circle(x, -.5 * radius, radius), circle(x, .5 * radius, radius),
        ...source(shared, x, -.85 * radius, .59 * radius, trim[0]), ...source(e, x, .85 * radius, .59 * radius, support),
      ])
      results.push({ family: 'dedicated-lenses', shapes }, { family: 'star-dedicated-lenses', shapes: [...shapes, star()] })
    }
    const main = triad(-.37, 0, .37, trim, false)
    for (const [e, support] of [[left, trim[1]], [right, trim[2]]]) {
      const side = [circle(.48, -.15, .30), circle(.48, .15, .30),
        ...source(shared, .48, -.26, .18, trim[0]), ...source(e, .48, .26, .18, support)]
      results.push({ family: 'triad-and-lens', shapes: [...main, ...side] },
        { family: 'star-triad-and-lens', shapes: [...main, ...side, star()] })
    }
    const auxiliary = source(shared, .53, 0, .38, 2)
    results.push({ family: 'triad-and-chamber', shapes: [...main, ...auxiliary] },
      { family: 'star-triad-and-chamber', shapes: [...main, ...auxiliary, star()] })
  }
  // Divide two to five independent production lenses between the orders. Supports
  // may reinforce just one product, or the same shapes can buy another lens.
  for (const n of [2, 3, 4, 5]) for (let first = 1; first < n; first++) {
    const r = n <= 3 ? .32 : .26
    for (const [leftTrim, rightTrim] of [[0, 0], [2, 0], [0, 2], [1, 1], [2, 1], [1, 2], [2, 2]]) {
      const shapes = orbit(n, n <= 3 ? .48 : .58).flatMap(([x, y, angle], i) => {
        const trim = i < first ? leftTrim : rightTrim
        const dx = Math.cos(angle + Math.PI / 2), dy = Math.sin(angle + Math.PI / 2)
        return [[shared, -1], [i < first ? left : right, 1]].flatMap(([e, sign]) =>
          [circle(x + sign * dx * .5 * r, y + sign * dy * .5 * r, r),
            ...source(e, x + sign * dx * .85 * r, y + sign * dy * .85 * r, .59 * r, trim, angle)])
      })
      results.push({ family: 'orbital-lenses', shapes }, { family: 'star-orbital-lenses', shapes: [...shapes, star()] })
    }
  }
  return results
}

export function layeredAmplifiers() {
  const results = amplifierDesigns()
  for (const n of [4, 5, 6, 8, 10, 12]) for (const q of [.24, Math.sin(Math.PI / n), 1.45 * Math.sin(Math.PI / n)]) {
    for (const ratio of [2.25, 2.85]) {
      if ((1 + q) / ratio >= 1 - q) continue
      const d = .96 / (1 + q)
      for (const ports of [false, true]) {
        const outer = orbit(n, d).flatMap(([x, y, a]) => ports
          ? [circle(x, y, d * q), ray(.96 * Math.cos(a), .96 * Math.sin(a), a)] : [circle(x, y, d * q)])
        const inner = orbit(n, d / ratio).map(([, , a]) =>
          circle(Math.cos(a + Math.PI / n) * d / ratio, Math.sin(a + Math.PI / n) * d / ratio, d * q / ratio))
        const family = ports ? 'aligned-outlets' : 'aligned-layers'
        results.push({ family, shapes: [...outer, ...inner] },
          { family, shapes: [...outer, ...inner, circle(0, 0, d * (1 - q) / ratio)] })
      }
    }
  }
  return results
}
