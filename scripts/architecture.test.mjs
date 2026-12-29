import assert from 'node:assert/strict'
import test from 'node:test'
import { ESLint } from 'eslint'
import { check } from './architecture.mjs'

test('lint rejects explicit any, including nested generics', async () => {
  const [result] = await new ESLint().lintText('type Unsafe = Promise<any>', {
    filePath: 'src/shared/example.mts',
  })
  assert.equal(result.messages[0]?.ruleId, 'no-restricted-syntax')
})
test('UI cannot bypass module checks through global Firebase or require', async () => {
  const [result] = await new ESLint().lintText("window.firebase.auth(); require('firebase/auth')", {
    filePath: 'src/app/example.tsx',
  })
  assert.deepEqual(
    result.messages.map((m) => m.ruleId),
    ['no-restricted-properties', 'no-restricted-globals'],
  )
})
test('rejects cross-feature reexports and cycles across aliases and relative paths', () => {
  const errors = check(
    new Map([
      ['features/a/ui.tsx', "export * from '@/features/b/data'"],
      ['features/b/data.ts', "import '../a/ui'"],
    ]),
  )
  assert.equal(errors.filter((e) => e.includes('another feature')).length, 2)
  assert.ok(errors.some((e) => e.includes('Circular import')))
})
test('UI cannot import adapters or the Firebase SDK', () => {
  const errors = check(
    new Map([
      ['app/App.tsx', "import 'firebase/auth'; import('@/infrastructure/firebase/db')"],
      ['infrastructure/firebase/db.ts', "import 'firebase/auth'"],
    ]),
  )
  assert.equal(errors.length, 2)
  assert.ok(errors.some((e) => e.includes('layer boundaries')))
  assert.ok(errors.some((e) => e.includes('Firebase SDK')))
})
