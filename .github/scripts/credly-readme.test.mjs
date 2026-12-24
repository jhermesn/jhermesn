import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupBadges, renderBlock, replaceBlock } from './credly-readme.mjs'

const badge = (name, { category = 'Certification', activity = 'Assessment', level = null, issued = '2026-01-01', expires = null } = {}) => ({
  id: name,
  issued_at_date: issued,
  expires_at_date: expires,
  badge_template: {
    name,
    level,
    type_category: category,
    image_url: 'https://images.credly.com/images/x/image.png',
    badge_template_activities: [{ activity_type: activity }],
  },
})
const names = (badges) => badges.map((b) => b.badge_template.name)

test('groups by category and orders certifications by level, then date', () => {
  const groups = groupBadges([
    badge('old', { level: 'Foundational', issued: '2025-01-01' }),
    badge('new', { level: 'Foundational' }),
    badge('pro', { level: 'Advanced', issued: '2024-01-01' }),
    badge('micro', { activity: 'Credential' }),
    badge('leader', { category: '', activity: 'Leadership' }),
    badge('course', { category: 'Learning' }),
  ], '2026-06-01')
  assert.deepEqual(names(groups.certifications), ['pro', 'new', 'old'])
  assert.deepEqual(names(groups.microcredentials), ['micro'])
  assert.deepEqual(names(groups.community), ['leader'])
  assert.deepEqual(names(groups.training), ['course'])
})

test('drops expired badges and keeps one that expires today', () => {
  const groups = groupBadges([badge('gone', { expires: '2026-05-31' }), badge('last-day', { expires: '2026-06-01' })], '2026-06-01')
  assert.deepEqual(names(groups.certifications), ['last-day'])
})

test('escapes badge names', () => {
  assert.ok(!renderBlock([badge('<script>"x"')], '2026-06-01').includes('<script>'))
})

test('refuses an empty response instead of wiping the README', () => {
  assert.throws(() => renderBlock([], '2026-06-01'))
})

test('replaces only the block, and is idempotent', () => {
  const readme = 'a\n<!-- CREDLY:START -->\nold\n<!-- CREDLY:END -->\nb'
  const once = replaceBlock(readme, 'new')
  assert.equal(once, 'a\n<!-- CREDLY:START -->\nnew\n<!-- CREDLY:END -->\nb')
  assert.equal(replaceBlock(once, 'new'), once)
  assert.throws(() => replaceBlock('no markers', 'new'))
})
