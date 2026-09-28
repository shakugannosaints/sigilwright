/**
 * Safe arithmetic expression evaluator for numeric fields and the command bar.
 * Supports + - * / ^, parentheses, unary minus, constants (pi, tau, phi, e) and
 * functions (sqrt, sin, cos, tan, abs, min, max, deg, rad). Trig functions take degrees.
 */
type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string }

const CONSTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  e: Math.E,
}
const D = Math.PI / 180
const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: x => Math.sin(x * D),
  cos: x => Math.cos(x * D),
  tan: x => Math.tan(x * D),
  min: Math.min,
  max: Math.max,
  deg: x => x / D,
  rad: x => x * D,
}

function lex(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (/[0-9.]/.test(c)) {
      let j = i
      while (j < src.length && /[0-9.eE]/.test(src[j])) {
        if ((src[j] === 'e' || src[j] === 'E') && !/[0-9]/.test(src[j + 1] ?? '') && !/[+-]/.test(src[j + 1] ?? '')) break
        if ((src[j] === 'e' || src[j] === 'E') && /[+-]/.test(src[j + 1] ?? '')) j++
        j++
      }
      const n = Number(src.slice(i, j))
      if (!Number.isFinite(n)) throw new Error('bad number')
      out.push({ k: 'num', v: n })
      i = j
      continue
    }
    if (/[a-zA-Z_√π]/.test(c)) {
      if (c === 'π') { out.push({ k: 'id', v: 'pi' }); i++; continue }
      if (c === '√') { out.push({ k: 'id', v: 'sqrt' }); i++; continue }
      let j = i
      while (j < src.length && /[a-zA-Z_0-9]/.test(src[j])) j++
      out.push({ k: 'id', v: src.slice(i, j).toLowerCase() })
      i = j
      continue
    }
    if ('+-*/^(),'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue }
    throw new Error(`unexpected ${c}`)
  }
  return out
}

export function evaluate(src: string): number {
  const toks = lex(src)
  let p = 0
  const peek = () => toks[p]
  const eat = (v?: string) => {
    const t = toks[p]
    if (!t || (v !== undefined && !(t.k === 'op' && t.v === v))) throw new Error('syntax')
    p++
    return t
  }
  const expr = (): number => {
    let l = term()
    for (;;) {
      const t = peek()
      if (t?.k === 'op' && (t.v === '+' || t.v === '-')) { p++; const r = term(); l = t.v === '+' ? l + r : l - r } else return l
    }
  }
  const term = (): number => {
    let l = unary()
    for (;;) {
      const t = peek()
      if (t?.k === 'op' && (t.v === '*' || t.v === '/')) { p++; const r = unary(); l = t.v === '*' ? l * r : l / r } else if (t && (t.k === 'num' || t.k === 'id' || (t.k === 'op' && t.v === '('))) {
        l = l * unary() // implicit multiplication: 2pi, 3(1+x)
      } else return l
    }
  }
  const unary = (): number => {
    const t = peek()
    if (t?.k === 'op' && t.v === '-') { p++; return -unary() }
    if (t?.k === 'op' && t.v === '+') { p++; return unary() }
    return power()
  }
  const power = (): number => {
    const b = atom()
    const t = peek()
    if (t?.k === 'op' && t.v === '^') { p++; return b ** unary() }
    return b
  }
  const atom = (): number => {
    const t = eat()
    if (t.k === 'num') return t.v
    if (t.k === 'op' && t.v === '(') { const x = expr(); eat(')'); return x }
    if (t.k === 'id') {
      if (t.v in FUNCS) {
        const nt = peek()
        if (nt?.k === 'op' && nt.v === '(') {
          p++
          const args = [expr()]
          while (peek()?.k === 'op' && (peek() as Tok).v === ',') { p++; args.push(expr()) }
          eat(')')
          return FUNCS[t.v](...args)
        }
        return FUNCS[t.v](atom())
      }
      if (t.v in CONSTS) return CONSTS[t.v]
    }
    throw new Error('syntax')
  }
  const result = expr()
  if (p !== toks.length) throw new Error('syntax')
  if (!Number.isFinite(result)) throw new Error('nan')
  return result
}

/** Evaluate, returning undefined on any error. */
export function tryEvaluate(src: string): number | undefined {
  try {
    return evaluate(src)
  } catch {
    return undefined
  }
}
