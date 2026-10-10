export const MAX_LOOP_ITERATIONS = 100, MAX_LOOP_COMMANDS = 1000, MAX_LOOP_SHAPES = 512
export type ScriptStatement = { source: string; loop?: { variable: string; start: number; end: number; body: string[] } }

/** Braces belong only to a counted loop; newlines and semicolons split its body. */
export function parseScript(src: string): ScriptStatement[] {
  const statements: ScriptStatement[] = []
  let depth = 0, start = 0
  const add = (end: number) => {
    const source = src.slice(start, end).trim()
    if (!source) return
    if (!/^for\b/i.test(source)) {
      if (/[{}]/.test(source)) throw new Error('syntax')
      statements.push({ source }); return
    }
    const match = /^for\s+([a-z_][a-z_0-9]*)\s*=\s*(-?\d+)\s*\.\.\s*(-?\d+)\s*\{([\s\S]*)\}$/i.exec(source)
    if (!match || /[{}]/.test(match[4])) throw new Error('syntax')
    const variable = match[1].toLowerCase(), a = Number(match[2]), b = Number(match[3])
    if (['pi', 'tau', 'phi', 'e', 'sqrt', 'abs', 'sin', 'cos', 'tan', 'min', 'max', 'deg', 'rad'].includes(variable)
      || !Number.isSafeInteger(a) || !Number.isSafeInteger(b)) throw new Error('syntax')
    const body = match[4].split(/[\r\n;；]+/).map(s => s.trim()).filter(Boolean)
    if (!body.length || body.some(s => /^for\b/i.test(s))) throw new Error('syntax')
    if (Math.abs(b - a) + 1 > MAX_LOOP_ITERATIONS || (Math.abs(b - a) + 1) * body.length > MAX_LOOP_COMMANDS) throw new Error('limit')
    statements.push({ source, loop: { variable, start: a, end: b, body } })
  }
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '{') { if (++depth > 1) throw new Error('syntax') }
    else if (src[i] === '}') { if (--depth < 0) throw new Error('syntax') }
    else if (!depth && /[\r\n;；]/.test(src[i])) { add(i); start = i + 1 }
  }
  if (depth) throw new Error('syntax')
  add(src.length)
  return statements
}
