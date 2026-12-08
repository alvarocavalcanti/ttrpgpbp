// Post-build verification for the SEO prerender (issue #643). Fails CI if any
// public route HTML is missing content or metadata, or if the crawl files are
// absent. Run after `npm run build:seo`.
//
// Run: node scripts/seo/verify-prerender.mjs
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PUBLIC_ROUTES, isDisallowedByRobots } from '../../src/lib/publicRoutes.ts'
import { parseDisallowPaths, parseSitemapPaths } from '../../src/lib/seo.ts'
import { jsonLdForRoute } from '../../src/lib/structuredData.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const dist = join(root, 'dist')
const errors = []

function read(relative) {
  const file = join(dist, relative)
  if (!existsSync(file)) {
    errors.push(`missing ${relative}`)
    return null
  }
  return readFileSync(file, 'utf8')
}

function outputFile(path) {
  return path === '/' ? 'index.html' : `${path.replace(/^\//, '')}.html`
}

// Cloudflare Pages refuses to deploy a single asset larger than 25 MiB, and the
// failure only shows up at the deploy step. A committed video is the one asset
// that can reach it, so fail the local check instead.
const MAX_ASSET_BYTES = 25 * 1024 * 1024

function checkAssetSizes(dir, relative = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name)
    const name = relative ? `${relative}/${entry.name}` : entry.name
    if (entry.isDirectory()) checkAssetSizes(file, name)
    else if (statSync(file).size > MAX_ASSET_BYTES) {
      errors.push(`${name}: larger than the 25 MiB Cloudflare Pages file limit`)
    }
  }
}

if (existsSync(dist)) checkAssetSizes(dist)

// The snapshot serializes `&` as `&amp;` inside `<title>` (e.g. "D&D"), so
// compare entity-decoded text against the registry's plain string.
function decodeEntities(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

for (const route of PUBLIC_ROUTES) {
  const relative = outputFile(route.path)
  const html = read(relative)
  if (!html) continue

  const titles = html.match(/<title>[^<]*<\/title>/g) ?? []
  if (titles.length !== 1) {
    errors.push(`${relative}: expected exactly one <title>, found ${titles.length}`)
  } else if (!decodeEntities(titles[0]).includes(route.title)) {
    errors.push(`${relative}: title does not match the route registry`)
  }
  if (!html.includes('rel="canonical"')) errors.push(`${relative}: missing canonical link`)
  if (!html.includes('property="og:title"')) errors.push(`${relative}: missing og:title`)
  const h1Count = (html.match(/<h1[\s>]/g) ?? []).length
  if (h1Count !== 1) {
    errors.push(`${relative}: expected exactly one <h1>, found ${h1Count}`)
  }
  if (!html.includes('id="root"')) errors.push(`${relative}: missing the React root`)
  if (route.path === '/' && !html.includes('application/ld+json')) {
    errors.push(`${relative}: missing JSON-LD`)
  }
  if (route.path === '/features' && !html.includes('FAQPage')) {
    errors.push(`${relative}: missing FAQPage JSON-LD`)
  }
  // Structured data on the guide/help routes (#645).
  const structuredData = jsonLdForRoute(route.path, 'https://rolebypost.com')
  if (structuredData.length > 0 && !html.includes('application/ld+json')) {
    errors.push(`${relative}: missing structured data`)
  }
  for (const node of structuredData) {
    const type = node['@type']
    if (!html.includes(`"@type":"${type}"`)) {
      errors.push(`${relative}: missing ${type} JSON-LD`)
    }
  }
}

for (const required of ['404.html', '_redirects', 'app-shell/index.html']) {
  read(required)
}

// The sitemap asks for indexing; robots.txt must not refuse it. This is the
// check that catches a prefix rule (e.g. `/game`) swallowing a public route.
// `read()` returns '' for an empty file, so emptiness is an error of its own:
// an empty robots.txt allows every app route through.
const robotsTxt = read('robots.txt')
const sitemapXml = read('sitemap.xml')
if (robotsTxt !== null && robotsTxt.trim() === '') errors.push('robots.txt: empty')
if (sitemapXml !== null && sitemapXml.trim() === '') errors.push('sitemap.xml: empty')
if (robotsTxt && sitemapXml) {
  const disallow = parseDisallowPaths(robotsTxt)
  const paths = parseSitemapPaths(sitemapXml)
  if (paths.length === 0) errors.push('sitemap.xml: no <loc> entries')
  for (const { path, valid } of paths) {
    if (!valid) {
      errors.push(`sitemap.xml: invalid <loc> "${path}"`)
    } else if (isDisallowedByRobots(path, disallow)) {
      errors.push(`sitemap.xml: ${path} is blocked by robots.txt`)
    }
  }
}

const shell = read('app-shell/index.html')
if (shell && !/<div id="root">\s*<\/div>/.test(shell)) {
  errors.push('app-shell/index.html: #root must be empty (it is the app shell)')
}
const prerendered = read('index.html')
if (prerendered && prerendered.includes('<div id="root"></div>')) {
  errors.push('index.html: should be the prerendered landing page, not the empty shell')
}

if (errors.length > 0) {
  console.error('Prerender verification failed:')
  for (const error of errors) console.error(`  - ${error}`)
  process.exit(1)
}
console.log(`Prerender verified for ${PUBLIC_ROUTES.length} routes`)
