import { defineConfig, type Plugin } from 'vite'
import { resolve, dirname, join } from 'path'
import { existsSync, readFileSync, readdirSync } from 'fs'

/**
 * THIRD-PARTY-LICENSES.txt next to the module: every npm package the bundle (and its worker) carries,
 * with its version, licence and licence text — the Redwood jar redistributes them.
 */
// shared by the page build and the worker's (built during the page's): the page's build writes it
const packages = new Map<string, string>()
const thirdPartyNotices = (emit = true): Plugin => {
  const packageDirOf = (id: string): string | null => {
    const m = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id.replace(/^\0/, '').split('?')[0])
    return m ? m[1] : null
  }
  return {
    name: 'mateu-third-party-notices',
    moduleParsed(info) {
      const dir = packageDirOf(info.id)
      if (dir && existsSync(join(dir, 'package.json'))) packages.set(dir, dir)
    },
    generateBundle() {
      if (!emit) return
      const sections = [...packages.keys()].sort((a, b) => a.localeCompare(b)).map((dir) => {
        const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
        const licenceFile = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f))
        const text = licenceFile ? readFileSync(join(dir, licenceFile), 'utf8').trim() : `License: ${pkg.license ?? 'see the package'}`
        return `${pkg.name}@${pkg.version} — ${pkg.license ?? 'see below'}\n${'-'.repeat(72)}\n${text}\n`
      })
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD-PARTY-LICENSES.txt',
        source: `Third-party software in Mateu's offline module for the Redwood renderer\n(libs/mateu src/mateu/ui/infra/offline/redwood, built by vite.redwood-offline.config.ts)\n\n${sections.join('\n')}`,
      })
    },
  }
}

/**
 * The Redwood renderer's offline module (src/mateu/ui/infra/offline/redwood/redwoodOffline.ts): one ES
 * module + the SQLite worker + its wasm, written to apps/redwood/offline-module (`npm run offline` in
 * apps/redwood; committed, like the bridge). NOT inside the VB app's sources: the VB build's optimizer
 * parses every .js there as a classic script and fails on `import.meta`. `npm run copy` puts it in the
 * jar at `_redwood/resources/offline/`. Loaded by the bridge (poc/offline.mjs) only for an app that
 * declares offline data.
 */
export default defineConfig({
  plugins: [thirdPartyNotices()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      '@assets': resolve(__dirname, './src/assets'),
      '@components': resolve(__dirname, './src/mateu/ui/infra/ui'),
      '@mateu': resolve(__dirname, './src/mateu'),
      '@application': resolve(__dirname, './src/mateu/ui/application'),
      '@domain': resolve(__dirname, './src/mateu/ui/domain'),
      '@infra': resolve(__dirname, './src/mateu/ui/infra'),
    },
  },
  // the asset urls stay relative to the module (it is served under the VB app's version folder)
  base: './',
  // nothing of libs/mateu's public/ (the icons) belongs next to the module
  publicDir: false,
  worker: {
    // an ES module worker: @sqlite.org/sqlite-wasm finds its .wasm through import.meta.url
    format: 'es',
    plugins: () => [thirdPartyNotices(false)],
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
  build: {
    outDir: resolve(__dirname, '../../apps/redwood/offline-module'),
    emptyOutDir: true,
    target: 'es2022',
    // not lib mode: lib mode inlines every asset (the 900 kB wasm would travel as a data: url,
    // which a page's CSP may refuse); an app build keeps it a file next to the worker
    rollupOptions: {
      input: resolve(__dirname, 'src/mateu/ui/infra/offline/redwood/redwoodOffline.ts'),
      preserveEntrySignatures: 'exports-only',
      output: {
        format: 'es',
        entryFileNames: 'mateu-offline.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
})
