// Pure SEO text builders shared by the build scripts (scripts/seo/) and the
// Seo React component. No React and no `import.meta`, so Node 26 can import
// this file directly when the scripts run.

export interface SitemapRoute {
  path: string
  changeFrequency?: string
  priority?: number
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function trimBase(siteUrl: string): string {
  return siteUrl.replace(/\/$/, '')
}

export function canonicalUrl(siteUrl: string, path: string): string {
  const base = trimBase(siteUrl)
  return path === '/' ? `${base}/` : `${base}${path}`
}

export function buildSitemap(routes: SitemapRoute[], siteUrl: string, lastmod?: string): string {
  const urls = routes.map((route) => {
    const lines = [`    <loc>${escapeXml(canonicalUrl(siteUrl, route.path))}</loc>`]
    if (lastmod) lines.push(`    <lastmod>${escapeXml(lastmod)}</lastmod>`)
    if (route.changeFrequency) lines.push(`    <changefreq>${route.changeFrequency}</changefreq>`)
    if (typeof route.priority === 'number') {
      lines.push(`    <priority>${route.priority.toFixed(1)}</priority>`)
    }
    return `  <url>\n${lines.join('\n')}\n  </url>`
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

export function buildRobots(siteUrl: string, disallow: string[]): string {
  const lines = ['User-agent: *', 'Allow: /']
  for (const path of disallow) lines.push(`Disallow: ${path}`)
  lines.push('', `Sitemap: ${canonicalUrl(siteUrl, '/sitemap.xml')}`, '')
  return lines.join('\n')
}

// Crawl-file readers for the build verifier: they parse what buildRobots and
// buildSitemap wrote, so the sitemap and robots.txt can be checked against each
// other after the build.
export function parseDisallowPaths(robotsTxt: string): string[] {
  return robotsTxt
    .split('\n')
    .filter((line) => line.startsWith('Disallow:'))
    .map((line) => line.slice('Disallow:'.length).trim())
}

export interface SitemapLocation {
  path: string
  // False when the <loc> was not an absolute URL. The raw text stays in `path`
  // so the caller can report it.
  valid: boolean
}

export function parseSitemapPaths(sitemapXml: string): SitemapLocation[] {
  return [...sitemapXml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, loc]) => {
    try {
      return { path: new URL(loc).pathname, valid: true }
    } catch {
      return { path: loc, valid: false }
    }
  })
}

// Schema.org JSON-LD for the landing page. `SoftwareApplication` is declared
// free (the app has no paid tier).
export function siteJsonLd(siteUrl: string): Record<string, unknown>[] {
  const base = trimBase(siteUrl)
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Role by Post',
      url: `${base}/`,
      logo: `${base}/pwa-512x512.png`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Role by Post',
      url: `${base}/`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Role by Post',
      applicationCategory: 'GameApplication',
      operatingSystem: 'Web',
      url: `${base}/`,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
  ]
}

// FAQPage structured data for /features (issue #644). The items must match the
// visible FAQ section rendered by the page, so both read the same source.
export function faqJsonLd(
  items: Array<{ question: string; answer: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }
}
