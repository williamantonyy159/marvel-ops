import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Deployment configuration, generated holiday data and the lazy spreadsheet vendor asset.
const runtime = ['config.js', 'holidays.js', 'vendor/xlsx.full.min.js']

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
