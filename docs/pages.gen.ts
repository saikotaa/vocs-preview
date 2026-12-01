// deno-fmt-ignore-file
// biome-ignore format: generated types do not need formatting
// prettier-ignore
import type { PathsForPages } from 'waku/router'

// prettier-ignore
type Page =
  | { path: '/changelog'; render: 'static' }
  | { path: '/configuration'; render: 'static' }
  | { path: '/contributing'; render: 'static' }
  | { path: '/getting-started'; render: 'static' }
  | { path: '/how-it-works'; render: 'static' }
  | { path: '/'; render: 'static' }
  | { path: '/troubleshooting'; render: 'static' }

// prettier-ignore
declare module 'waku/router' {
  interface RouteConfig {
    paths: PathsForPages<Page>
  }
  interface CreatePagesConfig {
    pages: Page
  }
}
