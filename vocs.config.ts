import { Changelog, defineConfig } from 'vocs/config'

// PR previews build with BASE_PATH=/vocs-preview/pr-preview/pr-<N>; the
// published site lives at /vocs-preview.
const basePath = process.env.BASE_PATH ?? '/vocs-preview'

export default defineConfig({
  title: 'vocs-preview',
  description:
    'A reusable GitHub Action that builds your Vocs docs and deploys a preview for every pull request to GitHub Pages.',
  srcDir: 'docs',
  outDir: 'docs/dist',
  basePath,
  baseUrl: 'https://saikotaa.github.io',
  renderStrategy: 'full-static',
  // Brand purple from the logo mark.
  accentColor: 'light-dark(#6E56F7, #9B8AFF)',
  iconUrl: { light: '/mark-light.svg', dark: '/mark-dark.svg' },
  logoUrl: { light: '/logo-light.svg', dark: '/logo-dark.svg' },
  ogImageUrl: 'https://saikotaa.github.io/vocs-preview/og.png',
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
  ],
  sidebar: [
    { text: 'Introduction', link: '/' },
    { text: 'Getting started', link: '/getting-started' },
    { text: 'Configuration', link: '/configuration' },
    { text: 'How it works', link: '/how-it-works' },
    { text: 'Troubleshooting', link: '/troubleshooting' },
    { text: 'Contributing', link: '/contributing' },
    { text: 'Changelog', link: '/changelog' },
  ],
})
