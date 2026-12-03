// JSON-LD that Vocs doesn't write itself. Vocs already adds a TechArticle to
// every page; this adds a SoftwareApplication on the home page and an
// FAQPage on the FAQ, so search engines and AI answers can tell what the
// action is and quote the answers directly. The pages render it with the
// components in components/StructuredData.tsx. It isn't added through
// `head` in vocs.config.ts because Vocs renders the head twice per page,
// and a duplicate FAQPage is an error in Search Console.

type JsonLd = Record<string, unknown>

// Same escaping Vocs uses, so the JSON can't close the <script> tag.
export const serialize = (value: JsonLd) =>
  JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

// Markdown to plain text: drops code blocks, keeps link and code text.
const plain = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim()

// Every "## question" in the FAQ page becomes a Question, with the prose
// under it (without code blocks) as the answer. Reading the page's own source
// keeps the structured data in step with what the page says.
export function faqPage(source: string, url: string): JsonLd {
  const body = source.replace(/^---[\s\S]*?\n---\n/, '')
  const sections = body.split(/^## /m).slice(1)
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url,
    mainEntity: sections.map((section) => {
      const newline = section.indexOf('\n')
      return {
        '@type': 'Question',
        name: section.slice(0, newline).trim(),
        acceptedAnswer: { '@type': 'Answer', text: plain(section.slice(newline)) },
      }
    }),
  }
}

export function softwareApplication(options: { url: string; description: string; version: string }): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'vocs-preview',
    alternateName: 'saikotaa/vocs-preview',
    description: options.description,
    url: options.url,
    applicationCategory: 'DeveloperApplication',
    applicationSubCategory: 'GitHub Action',
    operatingSystem: 'GitHub Actions',
    softwareVersion: options.version,
    license: 'https://opensource.org/licenses/MIT',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    installUrl: 'https://github.com/marketplace/actions/vocs-pr-preview',
    sameAs: ['https://github.com/saikotaa/vocs-preview', 'https://github.com/marketplace/actions/vocs-pr-preview'],
  }
}
