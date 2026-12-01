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

## Set up with an agent

Copy this prompt into Claude Code, Cursor, Codex or another coding agent, and run it in your repository. It adds both workflows and the base path, then opens a pull request.

```text
Set up saikotaa/vocs-preview in this repository. It is a GitHub Action that builds a Vocs docs site, deploys a preview for each pull request to GitHub Pages, and publishes the main site on pushes to main. Docs: https://saikotaa.github.io/vocs-preview/

1. Find the Vocs project: the folder with vocs.config.ts (or .tsx/.js) and its package.json. If it is not the repository root, pass `working-directory: <folder>` to every `uses: saikotaa/vocs-preview@v2` step below.

2. Check the build. The action installs with pnpm (`pnpm install --frozen-lockfile`), so a pnpm-lock.yaml must exist; if the repo uses another package manager, stop and tell me. It runs `pnpm run docs:build` and publishes `docs/dist/public` by default. If the build script or output folder differ, set `build-command` and `source-dir` (relative to working-directory).

3. In vocs.config.ts, read the base path from the environment. The action sets BASE_PATH to /<repo>/pr-preview/pr-<N> for a preview and /<repo> for the main site. Keep the rest of the config as it is:

   basePath: process.env.BASE_PATH ?? '/',

   If the config already has a basePath, keep its value as the fallback after `??`.

4. Create .github/workflows/docs-preview.yml:

   name: Docs preview
   on:
     pull_request:
       types: [opened, synchronize, reopened, closed]
   permissions:
     contents: write
     pull-requests: write
     deployments: write
   concurrency:
     group: docs-preview-${{ github.event.pull_request.number }}
     cancel-in-progress: true
   jobs:
     preview:
       runs-on: ubuntu-24.04
       steps:
         - uses: actions/checkout@v4
         - uses: saikotaa/vocs-preview@v2

   Keep `closed` in the types: that event removes the preview.

5. Create .github/workflows/docs.yml to publish the main site:

   name: Docs
   on:
     push:
       branches: [main]
     workflow_dispatch:
   permissions:
     contents: write
   concurrency:
     group: docs-publish
     cancel-in-progress: true
   jobs:
     publish:
       runs-on: ubuntu-24.04
       steps:
         - uses: actions/checkout@v4
         - uses: saikotaa/vocs-preview@v2

   Use the repository's default branch if it is not main. If a workflow already deploys the docs to GitHub Pages, show it to me and ask before replacing it.

6. If the site uses a custom domain (a CNAME file or a custom domain in the Pages settings), add `base-path: /pr-preview/pr-${{ github.event.pull_request.number }}` to the preview step and `base-path: /` to the publish step.

7. Run the docs build locally with BASE_PATH=/<repo>/pr-preview/pr-1 to check that it passes and writes to the source folder.

8. Commit on a new branch and open a pull request. Then tell me to set Settings > Pages > Build and deployment > Source to "Deploy from a branch", with branch gh-pages and folder / (root). The action creates gh-pages on its first run. The preview link appears in a PR comment about a minute after the run ends.
```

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
