import { loadEnv } from 'vite'
import { availableParallelism } from 'node:os'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Relative base keeps production output portable; the Session owns preview HOST/PORT.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['HOST', 'PORT'])
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
  return {
    base: './',
    plugins: [{
      name: 'inline-entry-scene',
      transformIndexHtml: { order: 'pre', handler(html) {
        if (!html.includes('<!-- entry-scene-style -->')) return html
        const read = (file: string) => readFileSync(new URL(`./src/ui/title/${file}`, import.meta.url), 'utf8')
        // Only the title buttons need translations before the game catalogs load.
        if (html.includes('<!-- entry-label:')) {
          const labels = ['zh-CN', 'en-US', 'ja-JP', 'ru-RU'].map(locale => ({
            lang: locale.slice(0, 2),
            copy: JSON.parse(read(`../../i18n/${locale}.json`)) as Record<string, string>,
          }))
          html = html.replace(/<!-- entry-label:([\w.]+) -->/g, (_, key: string) =>
            labels.map(({ lang, copy }) => `<span data-native-language="${lang}">${copy[key].replaceAll('&','&amp;').replaceAll('<','&lt;')}</span>`).join(''))
        }
        return html.replace('<!-- entry-scene-style -->', () => `<style id="entry-scene-style">${read('entryScene.css')}</style>`)
          .replace('<!-- entry-dial -->', () => read('entryDial.svg'))
      } },
    }, { name: 'reload-game-rules', enforce: 'pre', handleHotUpdate({ file, server }) {
      // Registries and Game hooks are process-wide. Reload content atomically;
      // React HMR alone would accumulate hooks and alter the measured economy.
      if (/\/src\/(core\/|content\/|ui\/title\/entry(?:Scene\.css|Dial\.svg)$)/.test(file.replaceAll('\\', '/'))) {
        server.ws.send({ type: 'full-reload' }); return []
      }
    } }, react()],
    server: {
      host: env.HOST ?? '127.0.0.1', port, strictPort: true,
      allowedHosts: ['.manuspre.computer', '.manus.computer', '.manus-asia.computer', '.manuscomputer.ai', '.manusvm.computer', 'localhost', '127.0.0.1'],
    },
    // Worker-only Unicode escapes compress repeated solver strings more efficiently.
    worker: { rolldownOptions: { output: { minify: { codegen: { asciiOnly: true } } } } },
    build: {
      minify: 'oxc',
      // Keep release data together for gzip reuse, without pulling in UI/solver dependencies.
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'releases', test: /\/src\/ui\/title\/(?:release\d+\.ts|releases\.en\.json)$/, includeDependenciesRecursively: false },
        { name: 'ja-locale', test: /\/src\/(?:i18n\/ja-JP|ui\/title\/releases\.ja)\.json$/, includeDependenciesRecursively: false },
        { name: 'ru-locale', test: /\/src\/(?:i18n\/ru-RU|ui\/title\/releases\.ru)\.json$/, includeDependenciesRecursively: false },
      ] } } },
      target: ['es2020', 'safari14', 'chrome87', 'firefox78'], assetsInlineLimit: 0, chunkSizeWarningLimit: 4600, sourcemap: false,
    },
    test: {
      environment: 'node', include: ['tests/**/*.test.{ts,tsx,mjs}'],
      // Each worker loads the registry and solves geometry; bound concurrent CPU and memory use.
      maxWorkers: Math.min(4, availableParallelism()),
    },
  }
})
