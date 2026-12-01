<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/vocs-preview-logo-on-dark.svg">
    <img alt="vocs-preview" src=".github/assets/vocs-preview-logo-on-light.svg" height="56">
  </picture>
</p>

A reusable GitHub Action that deploys a preview of your [Vocs](https://vocs.dev) docs for each pull request.

**Docs:** https://saikotaa.github.io/vocs-preview/

On every push to a PR, it installs your dependencies with pnpm, builds the site with a PR-scoped `BASE_PATH`, and publishes it to `gh-pages` under `pr-preview/pr-<number>/`. One PR comment shows the status (building, ready or failed) with the preview link, and a GitHub deployment adds a **View deployment** button to the PR. When the PR closes, it skips the setup and build, removes the preview, marks the deployment inactive, and updates the comment.

Besides `pnpm/action-setup` and `actions/setup-node` (used only to build), it uses no other actions. Deploy, retry, cleanup and the PR comment run in one dependency-free Node.js script.

## Usage

```yaml
# .github/workflows/docs-preview.yml
name: Docs preview

on:
  pull_request:
    types: [opened, synchronize, reopened, closed]

permissions:
  contents: write        # push to gh-pages
  pull-requests: write   # post the preview comment
  deployments: write     # show "View deployment" on the PR

concurrency:
  group: docs-preview-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  preview:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: saikotaa/vocs-preview@v2
```

Run the same step on pushes to `main` to publish your main docs site. With no pull request, it builds with `BASE_PATH=/<repo>` and replaces the root of `gh-pages`, keeping the PR previews.

By default it runs `pnpm run docs:build` and publishes `docs/dist/public`. Change these with `build-command` and `source-dir`.

Read `BASE_PATH` in `vocs.config.ts`, so links and assets resolve inside the preview folder:

```ts
export default defineConfig({
  basePath: process.env.BASE_PATH,
  // ...
})
```

The preview is served at `https://<owner>.github.io/<repo>/pr-preview/pr-<number>/`.

## Setup

1. In the repository settings, under **Pages**, set the source to **Deploy from a branch** and pick `gh-pages`. The action creates the branch on the first deploy if it does not exist.
2. Keep the `permissions` block from the example above, or allow read and write permissions under **Actions > General > Workflow permissions**.

Previews from forks do not work: a `pull_request` run from a fork gets a read-only token and cannot push.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `working-directory` | `.` | Directory with `package.json` and the Vocs project. |
| `node-version` | `22` | Node.js version to build with. |
| `pnpm-version` | | pnpm version. Leave empty to read `packageManager` from `package.json`. |
| `build-command` | `pnpm run docs:build` | Command that builds the site. It gets `BASE_PATH` and `GITHUB_TOKEN`. |
| `verify-command` | | Optional command to run after the build. It gets the same environment. |
| `source-dir` | `docs/dist/public` | Built output, relative to `working-directory`. |
| `preview-branch` | `gh-pages` | Branch that GitHub Pages serves from. |
| `umbrella-dir` | `pr-preview` | Folder on the preview branch that holds the PR previews. |
| `base-path` | `/<repo>/<umbrella-dir>/pr-<N>`, or `/<repo>` for the main site | `BASE_PATH` for the build. Set it when you serve Pages from a custom domain. |
| `action` | `auto` | `deploy`, `remove`, `publish`, or `auto`. `auto` removes the preview when the PR closes, publishes the main site when there is no PR (such as a push to `main`), and deploys a preview otherwise. |
| `comment` | `true` | Post and update one sticky PR comment with the preview link. |
| `deployment` | `true` | Record a GitHub deployment for each PR, in an environment named `<umbrella-dir>/pr-<N>`. Needs `deployments: write`. Without that permission, the action logs a warning and carries on. |
| `token` | `github.token` | Token for the build and the PR comment. It needs `pull-requests: write`. |

## Outputs

| Output | Description |
| --- | --- |
| `preview-url` | URL the preview is served at. |
| `deployment-action` | What ran: `deploy`, `remove` or `publish`. |
| `base-path` | `BASE_PATH` the site was built with. |

## How it works

- It checks out the preview branch in a temporary git worktree, replaces only `<umbrella-dir>/pr-<number>/`, and commits as `github-actions[bot]`. Other PRs' previews and the rest of the branch stay as they are.
- If another run pushes to the preview branch first, it fetches, rebases its one commit on top, and tries again (up to 5 attempts).
- The PR comment is found by a hidden marker, so each PR has one comment that is edited in place:

  | Deployment | Preview | Updated (UTC) |
  | :--- | :--- | :--- |
  | 🟢 Ready | Preview | Dec 1, 2026 9:05am |

  It shows 🟡 Building as soon as the run starts, then 🟢 Ready or 🔴 Failed, and ⚪ Removed after the PR closes. A run that is cancelled by a newer push leaves the comment to the newer run.
- Each PR gets its own deployment environment, because GitHub marks older deployments in a shared environment inactive. The environments stay listed under **Settings > Environments** after the PR closes; you can delete them there.

## Versions

- `v2` installs, builds and deploys.
- `v1` only deploys a site you built in an earlier step (`with: source-dir: <folder>`).

## Releasing

Bump `version` in `package.json` and push to `main`. The release workflow runs the tests, tags `vX.Y.Z`, moves the major tag (such as `v2`), and creates a GitHub release with generated notes. If the tag already exists, it does nothing.

## Development

```sh
npm test          # unit tests, no install needed
pnpm install
pnpm docs:dev     # the docs site, at http://localhost:5173/vocs-preview/
```

The tests run deploys against a local bare repository, including a push race between two runs, and test the PR comment with a mock `fetch`.


## License

[MIT](LICENSE)
