// Rewrites the block between the CREDLY markers in README.md with the badges on a public Credly profile.
// Usage: CREDLY_USER=<user> node .github/scripts/credly-readme.mjs [README.md]
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const START = '<!-- CREDLY:START -->'
const END = '<!-- CREDLY:END -->'
const COLUMNS = 4
const LEVELS = ['Foundational', 'Intermediate', 'Advanced']

export async function fetchBadges(user) {
  const badges = []
  for (let page = 1, pages = 1; page <= pages; page++) {
    const response = await fetch(`https://www.credly.com/users/${encodeURIComponent(user)}/badges.json?page=${page}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new Error(`Credly answered HTTP ${response.status}`)
    const body = await response.json()
    badges.push(...body.data)
    pages = body.metadata.total_pages
  }
  return badges
}

export function groupOf(badge) {
  const template = badge.badge_template
  const activities = (template.badge_template_activities ?? []).map((activity) => activity.activity_type)
  if (template.type_category === 'Certification') {
    return activities.includes('Credential') ? 'microcredentials' : 'certifications'
  }
  return activities.includes('Leadership') ? 'community' : 'training'
}

export function groupBadges(badges, today) {
  const groups = { certifications: [], microcredentials: [], training: [], community: [] }
  for (const badge of badges) {
    if (badge.expires_at_date && badge.expires_at_date < today) continue
    groups[groupOf(badge)].push(badge)
  }
  const level = (badge) => LEVELS.indexOf(badge.badge_template.level)
  const newestFirst = (a, b) => b.issued_at_date.localeCompare(a.issued_at_date)
  for (const group of Object.values(groups)) group.sort(newestFirst)
  groups.certifications.sort((a, b) => level(b) - level(a) || newestFirst(a, b))
  return groups
}

const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])

function badgeImage(badge, size) {
  const name = escapeHtml(badge.badge_template.name)
  const image = badge.badge_template.image_url.replace('/images/', '/size/220x220/images/')
  return `<a href="https://www.credly.com/badges/${escapeHtml(badge.id)}"><img src="${escapeHtml(image)}" width="${size}" alt="${name}" title="${name}" /></a>`
}

function certificationCell(badge) {
  const issued = new Date(`${badge.issued_at_date}T00:00:00Z`)
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return `<td align="center" width="200">${badgeImage(badge, 110)}<br /><b>${escapeHtml(badge.badge_template.name)}</b><br /><sub>${issued}</sub></td>`
}

const imageRow = (badges) => `<p align="center">\n${badges.map((badge) => `  ${badgeImage(badge, 80)}`).join('\n')}\n</p>`

const details = (title, badges) =>
  `<details>\n<summary><b>${title} (${badges.length})</b></summary>\n\n${imageRow(badges)}\n\n</details>`

export function renderBlock(badges, today) {
  const { certifications, microcredentials, training, community } = groupBadges(badges, today)
  if (certifications.length === 0) throw new Error('no certifications in the Credly response, README left unchanged')

  const rows = []
  for (let i = 0; i < certifications.length; i += COLUMNS) {
    rows.push(`<tr>\n${certifications.slice(i, i + COLUMNS).map(certificationCell).join('\n')}\n</tr>`)
  }
  const sections = [`<table align="center">\n${rows.join('\n')}\n</table>`]
  if (microcredentials.length) sections.push(`<p align="center"><b>Microcredentials</b></p>\n\n${imageRow(microcredentials)}`)
  if (training.length) sections.push(details('Training', training))
  if (community.length) sections.push(details('Community', community))
  return sections.join('\n\n')
}

export function replaceBlock(readme, block) {
  const start = readme.indexOf(START)
  const end = readme.indexOf(END)
  if (start === -1 || end < start) throw new Error('CREDLY markers not found in README')
  return `${readme.slice(0, start + START.length)}\n${block}\n${readme.slice(end)}`
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2] ?? 'README.md'
  const user = process.env.CREDLY_USER
  if (!user) throw new Error('CREDLY_USER is required')
  const block = renderBlock(await fetchBadges(user), new Date().toISOString().slice(0, 10))
  await writeFile(file, replaceBlock(await readFile(file, 'utf8'), block))
}
