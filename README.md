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

Paste this prompt into Claude Code, Cursor, Codex or another coding agent in your repository. It shows you a plan first, sets up both workflows and the base path, checks the build, and asks before it pushes.

```text
Help me add PR previews to my Vocs docs with saikotaa/vocs-preview.

It is a GitHub Action that builds a Vocs site, deploys a preview for each pull request to GitHub Pages under /<repo>/pr-preview/pr-<N>/, and publishes the main site on pushes to the default branch. Docs: https://saikotaa.github.io/vocs-preview/

First, look at this repository and tell me your plan before you change anything:
- Where the Vocs project is (vocs.config.*) and whether it uses pnpm with a lockfile. The action installs with pnpm. If the repo uses another package manager, stop and ask me.
- The build script and its output folder. The defaults are `pnpm run docs:build` and `docs/dist/public`.
- Any workflow that already deploys the docs, and whether the site uses a custom domain.

After I agree, make these changes on a new branch:

1. In vocs.config, set `basePath: process.env.BASE_PATH ?? '/'`. The action sets BASE_PATH for each build. If there is already a basePath, keep its value as the fallback.

2. Add .github/workflows/docs-preview.yml:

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

3. Add .github/workflows/docs.yml with the same steps, triggered on push to the default branch and workflow_dispatch, with only `contents: write` and a `docs-publish` concurrency group.

4. Only if needed, pass these inputs to both steps: `working-directory` for a project in a sub-folder, `build-command` and `source-dir` for a different build, and `base-path` for a custom domain (`/pr-preview/pr-${{ github.event.pull_request.number }}` for previews, `/` for the main site).

Then check your work: run the docs build with BASE_PATH=/<repo>/pr-preview/pr-1 and confirm it passes and writes the output folder. Show me the diff.

Ask me before you push, open a pull request, or replace an existing workflow. When the pull request is open, tell me to set Settings > Pages > Source to "Deploy from a branch", with branch gh-pages and folder / (root). The action creates that branch on its first run.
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

Pull requests from forks get no preview. GitHub gives a `pull_request` run from a fork a read-only token, so the action can't push to `gh-pages` or comment. It skips the deploy with a notice in the log and still builds the site, so the PR gets a build check. It does not use `pull_request_target`, which would run untrusted fork code with a write token.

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
| `action` | `auto` | `deploy`, `remove`, `publish`, or `auto`. `auto` removes the preview when the PR closes, publishes the main site when there is no PR (such as a push to `main`), skips the deploy for a PR from a fork (it still builds), and deploys a preview otherwise. |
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
- If another run pushes to the preview branch first, the push is rejected. The action fetches the branch, rebases its one commit on top, and tries again, up to 5 attempts with a growing wait. Each run changes only its own folder, so the rebase doesn't conflict.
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
