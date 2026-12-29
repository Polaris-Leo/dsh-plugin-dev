#!/usr/bin/env node
// Read two npm pack --json reports without loading the plugins or running build hooks.
import { readFileSync } from 'node:fs'

const usage = 'node pack-diff.mjs before.json after.json [required/path ...]'
const count = value => Number.isSafeInteger(value) && value >= 0
const label = value => typeof value === 'string' && value.trim().length > 0
const diff = (before, after) => ({ before, after, delta: (after ?? 0) - (before ?? 0) })

function readPack(file) {
  const input = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(input) || input.length !== 1) throw Error(file + ': expected one npm pack result')
  const pkg = input[0]
  if (!label(pkg?.name) || !label(pkg.version) || !count(pkg.size) || !count(pkg.unpackedSize)
      || !Array.isArray(pkg.files) || pkg.files.length !== pkg.entryCount)
    throw Error(file + ': invalid package metadata or entry count')
  const files = new Map()
  let total = 0
  for (const item of pkg.files) {
    if (!label(item?.path) || files.has(item.path) || !count(item.size))
      throw Error(file + ': invalid or duplicate file entry')
    files.set(item.path, item.size)
    total += item.size
  }
  if (!files.has('package.json') || total !== pkg.unpackedSize)
    throw Error(file + ': missing manifest or inconsistent unpacked size')
  return { ...pkg, files }
}

function main([base, candidate, ...required]) {
  if (base === '--help') return console.log(usage)
  if (!base || !candidate) throw Error(usage)
  const a = readPack(base)
  const b = readPack(candidate)
  if (a.name !== b.name) throw Error('Expected the same package name')
  const changes = []
  for (const path of new Set([...a.files.keys(), ...b.files.keys()])) {
    const before = a.files.get(path) ?? null
    const after = b.files.get(path) ?? null
    if (before !== after) changes.push({ path, ...diff(before, after) })
  }
  changes.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
  const missing = required.filter(path => !b.files.has(path))
  console.log(JSON.stringify({
    name: a.name, versions: [a.version, b.version],
    packedBytes: diff(a.size, b.size), unpackedBytes: diff(a.unpackedSize, b.unpackedSize),
    entries: diff(a.entryCount, b.entryCount), missing, changes,
  }, null, 2))
  if (missing.length) process.exitCode = 1
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
