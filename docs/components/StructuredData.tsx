import faqSource from '../pages/faq.mdx?raw'
import { version } from '../../package.json'
import { faqPage, serialize, softwareApplication } from '../structured-data'

// Same base path logic as vocs.config.ts, so PR previews point at themselves.
const site = `https://saikotaa.github.io${(process.env.BASE_PATH ?? '/vocs-preview').replace(/\/+$/, '')}`

const description =
  'A reusable GitHub Action that builds your Vocs docs and deploys a preview for every pull request to GitHub Pages.'

const JsonLd = ({ data }: { data: Record<string, unknown> }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serialize(data) }} />
)

export const SoftwareApplicationJsonLd = () => (
  <JsonLd data={softwareApplication({ url: `${site}/`, description, version })} />
)

export const FaqJsonLd = () => <JsonLd data={faqPage(faqSource, `${site}/faq`)} />
