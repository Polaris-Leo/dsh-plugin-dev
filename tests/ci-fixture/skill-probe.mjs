import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'

export const inject = ['agents', 'agentPresets', 'skills', 'tools']

export async function apply(ctx) {
  const name = 'dsh-plugin-dev'
  const cwd = process.env.SKILL_TEST_PROJECT
  const { agent, dispose } = await ctx.agents.create({
    sessionId: randomUUID(),
    meta: { cwd, agentPreset: 'standard' },
    setup: async scope => { await ctx.agentPresets.mount(scope, 'standard') },
  })
  try {
    const skill = await ctx.skills.get(name, { cwd, scope: agent })
    assert.equal(skill?.source, 'project-agents')
    const base = join(cwd, '.agents', 'skills', name)
    assert.equal(await realpath(skill.path), await realpath(join(base, 'SKILL.md')))
    assert.match(skill.content, /DSH 插件开发与适配/)
    const resources = new Set(Array.from(skill.content.matchAll(/\]\(((?:references|scripts)\/[\w.-]+)\)/g), m => m[1]))
    for (const required of [
      'references/migration-040.md', 'scripts/check-compat.mjs', 'scripts/verify-web.sh',
      'references/optimization.md', 'scripts/pack-diff.mjs',
    ]) {
      assert.ok(resources.has(required), 'Skill entry missing ' + required)
    }
    for (const file of resources) {
      const resource = join(skill.resourceBase.path, file)
      assert.equal(await realpath(resource), await realpath(join(base, file)))
      assert.ok((await readFile(resource, 'utf8')).trim(), file)
    }
    const result = await ctx.tools.execute({
      agent,
      calls: [{ id: randomUUID(), name: 'skill', arguments: { name } }],
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(result.results[0].result.isError, false)
    assert.match(JSON.stringify(result.results[0].result.content), /DSH 插件开发与适配/)
    console.log('Standalone project Skill verified')
  } finally {
    await dispose()
  }
}
