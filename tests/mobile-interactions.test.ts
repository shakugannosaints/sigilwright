import { afterEach, describe, expect, it, vi } from 'vitest'
import { TouchNavigation } from '../src/ui/kit/touchNavigation'
import { useDevice, visibleViewport } from '../src/ui/kit/device'
import { readTextFile } from '../src/ui/saveLoader'
import { SAVE_TEXT_LIMIT } from '../src/core/save/limits'
import { copyText } from '../src/ui/kit/FileShareButton'

afterEach(() => vi.unstubAllGlobals())
const contact = (id: number, x: number, y = 100, isPrimary = false) => ({ pointerId: id, clientX: x, clientY: y, isPrimary })
describe('touch navigation ownership', () => {
  it('keeps the remaining finger in navigation until all contacts lift', () => {
    const nav = new TouchNavigation<{ zoom: number }>()
    expect(nav.down(contact(1, 100, 100, true), { zoom: 1 })).toBe(false)
    expect(nav.down(contact(2, 200), { zoom: 2 })).toBe(true)
    expect(nav.start).toEqual({ view: { zoom: 2 }, x: 150, y: 100, distance: 100 })
    expect(nav.move(contact(2, 300))).toEqual({ x: 200, y: 100, distance: 200 })
    nav.up(2)
    expect(nav.active).toBe(true)
    expect(nav.move(contact(1, 150))).toBeUndefined()
    nav.up(1)
    expect(nav.active).toBe(false)
    expect(nav.start).toBeUndefined()
  })
  it('cancels stale contacts on a fresh primary input and tolerates extra fingers', () => {
    const nav = new TouchNavigation<number>()
    nav.down(contact(1, 100), 1); nav.down(contact(2, 200), 1); nav.down(contact(3, 250), 1)
    expect(nav.move(contact(1, 120))).toBeUndefined()
    nav.down(contact(4, 150, 100, true), 2)
    expect(nav.active).toBe(false); expect([...nav.points.keys()]).toEqual([4])
    nav.cancel(); expect(nav.points.size).toBe(0)
  })
  it('owns a three-finger sequence until every contact lifts and then accepts a fresh pinch', () => {
    const nav = new TouchNavigation<number>()
    nav.down(contact(1, 100, 100, true), 1)
    nav.down(contact(2, 200), 1)
    nav.down(contact(3, 300), 1)
    expect(nav.active).toBe(true)
    expect(nav.start).toBeUndefined()
    nav.up(1)
    expect(nav.move(contact(3, 500))).toBeUndefined()
    nav.down(contact(4, 600), 2)
    nav.up(2); nav.up(3)
    expect(nav.active).toBe(true)
    expect(nav.move(contact(4, 700))).toBeUndefined()
    nav.up(4)
    expect(nav.active).toBe(false)
    nav.down(contact(5, 100, 100, true), 3)
    expect(nav.down(contact(6, 200), 3)).toBe(true)
    expect(nav.start).toEqual({ view: 3, x: 150, y: 100, distance: 100 })
    expect(nav.move(contact(6, 300))).toEqual({ x: 200, y: 100, distance: 200 })
  })
  it('clears the extra-finger guard when a sequence is cancelled', () => {
    const nav = new TouchNavigation<number>()
    nav.down(contact(1, 100), 1); nav.down(contact(2, 200), 1); nav.down(contact(3, 300), 1)
    nav.cancel()
    expect(nav.points.size).toBe(0); expect(nav.active).toBe(false)
    nav.down(contact(4, 100, 100, true), 2)
    expect(nav.down(contact(5, 200), 2)).toBe(true)
    expect(nav.move(contact(5, 240))).toEqual({ x: 170, y: 100, distance: 140 })
  })
})

function screen(width: number, height: number, touch = true) {
  const styles = new Map<string, string>(), classes = new Set<string>()
  vi.stubGlobal('window', { innerWidth: width, innerHeight: height, screen: { width, height }, visualViewport: { width, height, offsetTop: 0, offsetLeft: 0 } })
  vi.stubGlobal('navigator', { maxTouchPoints: touch ? 5 : 0 })
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' ? touch : !touch }))
  vi.stubGlobal('document', { activeElement: null, documentElement: { classList: { toggle: (key: string, on: boolean) => on ? classes.add(key) : classes.delete(key) }, style: { setProperty: (key: string, v: string) => styles.set(key, v) } } })
  useDevice.setState({ pref: 'auto', landscape: width > height })
  return { classes, styles }
}
describe('mobile layout and visual viewport', () => {
  it('uses compact layout for a narrow touch tablet while preserving overrides and wide desktop layout', () => {
    screen(820, 1180); useDevice.getState().refresh(); expect(useDevice.getState().mobile).toBe(true)
    useDevice.getState().setPref('desktop'); expect(useDevice.getState().mobile).toBe(false)
    screen(1180, 820); useDevice.getState().refresh(); expect(useDevice.getState().mobile).toBe(false)
    screen(820, 1180, false); useDevice.getState().refresh(); expect(useDevice.getState().mobile).toBe(false)
  })
  it('tracks keyboard bounds without switching a portrait layout to landscape', () => {
    const { styles } = screen(390, 844)
    Object.assign(document, { activeElement: { matches: () => true } })
    Object.assign(window.visualViewport!, { height: 320, offsetTop: 40 })
    expect(visibleViewport().keyboard).toBe(true)
    useDevice.getState().refresh()
    expect(useDevice.getState().landscape).toBe(false)
    expect(styles.get('--visible-height')).toBe('320px'); expect(styles.get('--visible-top')).toBe('40px')
  })
})
describe('mobile file allocation limits', () => {
  it('selects the newly generated text when clipboard permission is denied', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    const field = { value: '', focus: vi.fn(), select: vi.fn() }
    expect(await copyText('SW1.fresh', field as unknown as HTMLTextAreaElement)).toBe(false)
    expect(field.value).toBe('SW1.fresh'); expect(field.focus).toHaveBeenCalledOnce(); expect(field.select).toHaveBeenCalledOnce()
  })
  it('rejects oversized files before reading and retains the established save limit', async () => {
    const text = vi.fn().mockResolvedValue('SW1.test')
    await expect(readTextFile({ size: SAVE_TEXT_LIMIT * 3 + 1, text })).rejects.toThrow('loading limit')
    expect(text).not.toHaveBeenCalled()
    await expect(readTextFile({ size: SAVE_TEXT_LIMIT, text })).resolves.toBe('SW1.test')
    await expect(readTextFile({ size: SAVE_TEXT_LIMIT * 2, text })).resolves.toBe('SW1.test')
  })
})
