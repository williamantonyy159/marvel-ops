import { cp, mkdir } from 'node:fs/promises'
const dest = process.argv[2]
if (!dest) throw new Error('Pass an unused output directory')
await mkdir(dest)
await cp('dist', dest, { recursive: true })
