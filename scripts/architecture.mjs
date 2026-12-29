import { globSync, readFileSync } from 'node:fs'
import { posix, sep } from 'node:path'
import { parse } from '@babel/parser'
import traverse from '@babel/traverse'

function imports(file, source) {
  const ast = parse(source, {
    sourceType: 'module',
    plugins: file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'],
  })
  const result = []
  function add({ node }) {
    if (node.source) result.push(node.source.value)
  }
  traverse(ast, {
    ImportDeclaration: add,
    ExportNamedDeclaration: add,
    ExportAllDeclaration: add,
    ImportExpression(path) {
      if (path.node.source.type !== 'StringLiteral')
        throw Error(file + ' requires a literal import path')
      add(path)
    },
    TSImportType({ node }) {
      result.push(node.argument.value)
    },
  })
  return result
}

// Paths are relative to src on both Windows and Linux.
export function check(files) {
  const errors = []
  const graph = new Map()
  for (const [from, source] of files) {
    const edges = []
    graph.set(from, edges)
    const [layer, feature] = from.split('/')
    for (const spec of imports(from, source)) {
      if (/^@?firebase(\/|$)/.test(spec) && !from.startsWith('infrastructure/firebase/'))
        errors.push(from + ' imports the Firebase SDK directly')
      if (!spec.startsWith('.') && !spec.startsWith('@/')) continue
      const path = spec.startsWith('@/')
        ? posix.normalize(spec.slice(2))
        : posix.join(posix.dirname(from), spec)
      if (path.endsWith('.css') || (from === 'main.tsx' && path === '../app.js')) continue
      const target = ['', '.ts', '.tsx', '.mts', '/index.ts', '/index.tsx', '/index.mts']
        .map((ext) => path + ext)
        .find((p) => files.has(p))
      if (!target) {
        errors.push(from + ' has unresolved import ' + spec)
        continue
      }
      edges.push(target)
      const [area, other] = target.split('/')
      if (layer === 'features' && area === 'features' && feature !== other)
        errors.push(from + ' imports another feature: ' + target)
      if (
        (layer === 'shared' && area !== 'shared') ||
        (layer === 'infrastructure' && !['infrastructure', 'shared'].includes(area)) ||
        (layer === 'features' && area === 'app') ||
        (from.endsWith('.tsx') && area === 'infrastructure')
      )
        errors.push(from + ' violates layer boundaries: ' + target)
    }
  }
  const visited = new Set()
  const stack = new Set()
  function visit(file) {
    if (stack.has(file)) {
      errors.push('Circular import: ' + [...stack, file].join(' -> '))
      return
    }
    if (visited.has(file)) return
    visited.add(file)
    stack.add(file)
    for (const next of graph.get(file)) visit(next)
    stack.delete(file)
  }
  for (const file of graph.keys()) visit(file)
  return errors
}

if (import.meta.main) {
  const files = new Map(
    globSync('**/*.{ts,tsx,mts}', { cwd: 'src' }).map((file) => [
      file.split(sep).join('/'),
      readFileSync('src/' + file, 'utf8'),
    ]),
  )
  const errors = check(files)
  if (errors.length) throw Error(errors.join('\n'))
  console.log('Checked ' + files.size + ' frontend modules')
}
