import { Changelog, defineConfig } from 'vocs/config'

// PR previews build with BASE_PATH=/vocs-preview/pr-preview/pr-<N>; the
// published site lives at /vocs-preview.
const basePath = process.env.BASE_PATH ?? '/vocs-preview'
// Absolute URL of this build, without a trailing slash.
const site = `https://saikotaa.github.io${basePath.replace(/\/+$/, '')}`

// Vocs writes llms.txt and the .md exports with links relative to the domain
// root, which drops the GitHub Pages base path. Make them absolute, leaving
// code alone.
const absolutizeLinks = (markdown: string) =>
  markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/\]\(\/(?!\/)/g, `](${site}/`)))
    .join('')

// Canonical URL, og:url, and the Google Search Console and Bing Webmaster
// Tools verification tags for each page. Vocs serializes config functions and
// runs them elsewhere, so the function can't close over `site`; it is embedded
// in the function body instead.
// eslint-disable-next-line no-new-func
const head = new Function(
  'path',
  `const site = ${JSON.stringify(site)};
const route = !path || path === '/' ? '/' : path.replace(/\\/$/, '');
const url = route === '/' ? site + '/' : site + route;
return { canonical: url, meta: { ogUrl: url, googleSiteVerification: 'jG6FsvpSwkxFGPRWJJd4m5c_EvaKV4tgNwO7c9gAItU', 'msvalidate.01': '844C45EBBCA5768A3CA2DA1246309477' } };`,
) as (path: string) => { canonical: string; meta: { ogUrl: string; googleSiteVerification: string; 'msvalidate.01': string } }

export default defineConfig({
  title: 'vocs-preview',
  description:
    'A reusable GitHub Action that builds your Vocs docs and deploys a preview for every pull request to GitHub Pages.',
  srcDir: 'docs',
  outDir: 'docs/dist',
  basePath,
  // Used for sitemap.xml and robots.txt.
  baseUrl: site,
  head,
  sitemap: { include: (path: string) => path !== '/404' },
  markdown: {
    output: {
      transform: ({ index, pages }) => ({
        index: absolutizeLinks(index),
        pages: Object.fromEntries(Object.entries(pages).map(([route, body]) => [route, absolutizeLinks(body)])),
      }),
    },
  },
  renderStrategy: 'full-static',
  // Brand purple from the logo mark.
  accentColor: 'light-dark(#6E56F7, #9B8AFF)',
  iconUrl: { light: '/mark-light.svg', dark: '/mark-dark.svg' },
  logoUrl: { light: '/logo-light.svg', dark: '/logo-dark.svg' },
  ogImageUrl: `${site}/og.png`,
  // The Changelog page lists GitHub releases. GITHUB_TOKEN, when set, avoids
  // the unauthenticated rate limit.
  changelog: Changelog.github({ repo: 'saikotaa/vocs-preview' }),
  socials: [{ icon: 'github', link: 'https://github.com/saikotaa/vocs-preview' }],
  editLink: {
    link: 'https://github.com/saikotaa/vocs-preview/edit/main/docs/pages/:path',
    text: 'Edit on GitHub',
  },
  topNav: [
    { text: 'Getting started', link: '/getting-started' },
    { text: 'Changelog', link: '/changelog' },
    { text: 'Marketplace', link: 'https://github.com/marketplace/actions/vocs-pr-preview' },
    { text: 'GitHub', link: 'https://github.com/saikotaa/vocs-preview' },
  ],
  sidebar: [
    {
      text: 'Guide',
      items: [
        { text: 'Introduction', link: '/' },
        { text: 'Getting started', link: '/getting-started' },
        { text: 'Configuration', link: '/configuration' },
        { text: 'How it works', link: '/how-it-works' },
      ],
    },
    {
      text: 'Reference',
      items: [
        { text: 'FAQ', link: '/faq' },
        { text: 'Troubleshooting', link: '/troubleshooting' },
        { text: 'Contributing', link: '/contributing' },
        { text: 'Changelog', link: '/changelog' },
      ],
    },
  ],
})
