import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Classic scripts keep their original order and URLs until their controllers migrate.
const runtime = [
  'diagnostics.js',
  'config.js',
  'holidays.js',
  'exporter.js',
  'sprint.js',
  'workspace.js',
  'productivity.js',
  'reads.js',
  'reports.js',
  'operations-core.js',
  'operations.js',
  'vendor/xlsx.full.min.js',
]

export default defineConfig({
  base: './',
  publicDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { modulePreload: false, assetsInlineLimit: 0 },
  plugins: [
    {
      name: 'marvel-runtime',
      apply: 'build',
      generateBundle() {
        for (const fileName of runtime) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(fileName) })
        }
      },
    },
  ],
})
