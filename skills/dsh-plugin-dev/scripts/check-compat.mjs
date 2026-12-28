#!/usr/bin/env node
// Static preflight. Do not import the target plugin, execute lifecycle hooks or extract its archive.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const help = 'node check-compat.mjs --runtime <npm-prefix> [--expect-dsh VERSION] [--node-version VERSION] [--json] <package.json|bundle.tgz> ...'
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const issue = (field, expected, actual) => ({ field, expected, actual })
const validName = /^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/

function semverLibrary() {
  // Only use the current Node distribution's npm, never code from the inspected directory.
  const home = dirname(process.execPath)
  for (const path of [join(home, '../lib/node_modules/npm'), join(home, 'node_modules/npm')]) {
    if (existsSync(join(path, 'package.json'))) return createRequire(import.meta.url)(join(path, 'node_modules/semver'))
  }
  throw Error('Use an official Node distribution with bundled npm and semver.')
}

function manifest(file) {
  if (basename(file) === 'package.json') return { pkg: read(file) }
  if (!file.endsWith('.tgz')) throw Error('Expected package.json or .tgz')
  const tar = (...args) => execFileSync('tar', args, {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const entries = tar('-tzf', file).split('\n')
  if (entries.filter(x => x === 'package/package.json').length !== 1) throw Error('Expected one package/package.json')
  return { pkg: JSON.parse(tar('-xOzf', file, 'package/package.json')), entries }
}

function main() {
  const { values, positionals } = parseArgs({
    options: { runtime: { type: 'string' }, 'expect-dsh': { type: 'string' },
      'node-version': { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean' } },
    allowPositionals: true,
  })
  if (values.help) return console.log(help)
  if (!values.runtime || !positionals.length) throw Error(help)
  const semver = semverLibrary()
  const modules = join(resolve(values.runtime), 'node_modules')
  const hostName = '@deepseek-ai/dsh'
  const host = read(join(modules, hostName, 'package.json'))
  const node = values['node-version'] ?? process.versions.node
  if (host.name !== hostName || !semver.valid(host.version) || !semver.valid(node)) throw Error('Invalid DSH or Node version')
  const check = (errors, field, range, version) => {
    if (typeof range !== 'string' || !range.trim() || !semver.satisfies(version, range))
      errors.push(issue(field, range ?? '(missing)', version))
  }
  const errors = []
  if (values['expect-dsh'] !== undefined && values['expect-dsh'] !== host.version)
    errors.push(issue('runtime.dsh', values['expect-dsh'], host.version))
  check(errors, 'runtime.node', host.engines?.node, node)
  const plugins = positionals.map(input => {
    const result = { input, errors: [], warnings: [] }
    const { errors, warnings } = result
    try {
      const { pkg, entries } = manifest(resolve(input))
      if (typeof pkg.name !== 'string' || !validName.test(pkg.name) || !semver.valid(pkg.version)) throw Error('Invalid package identity')
      result.name = pkg.name
      result.version = pkg.version
      check(errors, 'engines.dsh', pkg.engines?.dsh, host.version)
      if (pkg.engines?.node !== undefined) check(errors, 'engines.node', pkg.engines.node, node)
      const patch = pkg.dsh?.bundle?.patch
      const patches = Array.isArray(patch) ? patch : [patch]
      if (!patches.length) errors.push(issue('dsh.bundle.patch', 'nonempty list', patch))
      for (const p of patches) {
        const path = typeof p === 'string' ? p.replace(/^\.\//, '') : ''
        if (!path || /[\\:\x00-\x1f]/.test(path) || path.split('/').some(s => !s || s === '..' || s === '.'))
          errors.push(issue('dsh.bundle.patch', 'relative file', p ?? null))
        else if (entries && entries.filter(x => x === 'package/' + path).length !== 1)
          errors.push(issue('dsh.bundle.patch', path, 'missing or duplicate archive entry'))
      }
      if (pkg.peerDependencies !== undefined && (!pkg.peerDependencies || typeof pkg.peerDependencies !== 'object' || Array.isArray(pkg.peerDependencies)))
        throw Error('Invalid peerDependencies')
      for (const [name, range] of Object.entries(pkg.peerDependencies ?? {})) {
        if (!validName.test(name)) throw Error('Invalid peer name')
        const field = 'peerDependencies.' + name
        const path = join(modules, name, 'package.json')
        if (!existsSync(path)) {
          const optional = pkg.peerDependenciesMeta?.[name]?.optional === true
          const issues = optional ? warnings : errors
          issues.push(issue(field, range, 'not found at runtime root'))
          continue
        }
        const peer = read(path)
        if (peer.name !== name || !semver.valid(peer.version)) throw Error('Invalid runtime peer ' + name)
        check(errors, field, range, peer.version)
      }
    } catch (error) {
      errors.push(issue('input', 'readable DSH bundle', error.code ?? (error.name === 'Error' && !error.cmd ? error.message : error.name)))
    }
    return result
  })
  const ok = !errors.length && plugins.every(p => !p.errors.length)
  const report = { ok, dsh: host.version, node, errors, plugins }
  if (values.json) console.log(JSON.stringify(report))
  else {
    const show = (issues, level) => {
      for (const { field, expected, actual } of issues) console.log(level, field, JSON.stringify({ expected, actual }))
    }
    console.log('Static preflight — DSH', host.version, 'Node', node)
    show(errors, 'FAIL')
    for (const plugin of plugins) {
      console.log(plugin.errors.length ? 'FAIL' : 'OK', plugin.name ?? plugin.input, plugin.version ?? '')
      show(plugin.errors, 'FAIL')
      show(plugin.warnings, 'WARN')
    }
    console.log(ok ? 'PASS: metadata only. Verify in an isolated host.' : 'FAIL: review the mismatches above.')
  }
  if (!ok) process.exitCode = 1
}
try { main() } catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
