import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Classic scripts keep their original order and URLs until their controllers migrate.
const runtime = [
  'diagnostics.js',
  'config.js',
  'firebaseDb.js',
  'holidays.js',
  'exporter.js',
  'sprint.js',
  'workspace.js',
  'productivity.js',
  'planner.js',
  'reads.js',
  'reports.js',
  'operations-core.js',
  'operations.js',
  'vendor/xlsx.full.min.js',
]

export default defineConfig({
  base: './',
  publicDir: false,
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
