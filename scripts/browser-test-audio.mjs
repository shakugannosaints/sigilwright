/** Install before the first navigation in every isolated gameplay test context. */
export async function silenceBrowserContext(context) {
  await context.addInitScript(() => {
    try {
      const key = 'sigilwright.settings.v1'
      const settings = JSON.parse(localStorage.getItem(key) ?? '{}')
      localStorage.setItem(key, JSON.stringify({ ...settings, music: 0, sfx: 0, geometrySound: false }))
    } catch { /* The output guards also cover restricted storage. */ }
    for (const key of ['AudioContext', 'webkitAudioContext']) {
      const Native = window[key]
      if (!Native) continue
      window[key] = class SilentTestAudioContext extends Native {
        constructor(...args) {
          super(...args)
          const output = super.createGain()
          output.gain.value = 0
          output.connect(super.destination)
          Object.defineProperty(this, 'destination', { value: output })
          void super.suspend().catch(() => {})
        }
        resume() { return Promise.resolve() }
      }
    }
    HTMLMediaElement.prototype.play = function () {
      this.muted = true; this.volume = 0
      return Promise.resolve()
    }
  })
}
