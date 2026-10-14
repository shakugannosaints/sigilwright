import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Relative base keeps production output portable; the Session owns preview HOST/PORT.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['HOST', 'PORT'])
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
  return {
    base: './',
    // The cinematic is lazy-loaded. Prebundle its passes before the first visit;
    // discovering them during playback would reload a cold development server.
    optimizeDeps:{include:['three/addons/postprocessing/EffectComposer.js','three/addons/postprocessing/RenderPass.js','three/addons/postprocessing/UnrealBloomPass.js','three/addons/postprocessing/OutputPass.js','three/addons/loaders/SVGLoader.js']},
    plugins: [{ name: 'reload-game-rules', enforce: 'pre', handleHotUpdate({ file, server }) {
      // Registries and Game hooks are process-wide. Reload content atomically;
      // React HMR alone would accumulate hooks and alter the measured economy.
      if (/\/src\/(core|content)\//.test(file.replaceAll('\\', '/'))) {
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
        { name: 'vendor', test: /node_modules/ },
      ] } } },
      target: ['es2020', 'safari14', 'chrome87', 'firefox78'], assetsInlineLimit: 0, chunkSizeWarningLimit: 4600, sourcemap: false,
    },
    test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx,mjs}'] },
  }
})
