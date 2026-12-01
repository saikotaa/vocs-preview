# vocs-preview

A reusable GitHub Action that deploys a preview of your [Vocs](https://vocs.dev) docs for each pull request.

On every push to a PR, it publishes the built site to `gh-pages` under `pr-preview/pr-<number>/` and posts one PR comment with the link. When the PR closes, it removes the preview and updates the comment.

It has no dependencies and uses no other actions. It needs only `git` and Node.js 20 or later, which GitHub-hosted runners have.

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

concurrency:
  group: docs-preview-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  preview:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        if: github.event.action != 'closed'
        with:
          node-version: 22

      - name: Build docs
        if: github.event.action != 'closed'
        run: |
          npm ci
          npx vocs build
        env:
          # Serve the build from the preview folder, not the site root.
          BASE_PATH: /${{ github.event.repository.name }}/pr-preview/pr-${{ github.event.pull_request.number }}

      - uses: saikotaa/vocs-preview@v1
        with:
          source-dir: docs/dist   # the folder `vocs build` writes to
```

Set `basePath` in `vocs.config.ts` from the environment, so links and assets resolve inside the preview folder:

```ts
export default defineConfig({
  basePath: process.env.BASE_PATH,
  // ...
})
```

The preview is served at `https://<owner>.github.io/<repo>/pr-preview/pr-<number>/`.

## Setup

1. In the repository settings, under **Pages**, set the source to **Deploy from a branch** and pick `gh-pages`. The action creates the branch on the first deploy if it does not exist.
2. Under **Actions > General > Workflow permissions**, allow read and write permissions, or keep the `permissions` block from the example above.

Previews from forks do not work: a `pull_request` run from a fork gets a read-only token and cannot push.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `source-dir` | | Directory with the built site. Required to deploy. |
| `preview-branch` | `gh-pages` | Branch that GitHub Pages serves from. |
| `umbrella-dir` | `pr-preview` | Folder on the preview branch that holds the PR previews. |
| `action` | `auto` | `deploy`, `remove`, or `auto`. `auto` removes the preview when the PR closes and deploys otherwise. |
| `comment` | `true` | Post and update one sticky PR comment with the preview link. |
| `token` | `github.token` | Token for the PR comment. It needs `pull-requests: write`. |

## Outputs

| Output | Description |
| --- | --- |
| `preview-url` | URL the preview is served at. |
| `deployment-action` | What ran: `deploy` or `remove`. |

## How it works

- It checks out the preview branch in a temporary git worktree, replaces only `<umbrella-dir>/pr-<number>/`, and commits as `github-actions[bot]`. Other PRs' previews and the rest of the branch stay as they are.
- If another run pushes to the preview branch first, it fetches, rebases its one commit on top, and tries again (up to 5 attempts).
- The PR comment is found by a hidden marker, so each PR has one comment that is edited in place.

## Development

```sh
npm test
```

The tests run deploys against a local bare repository, including a push race between two runs, and test the PR comment with a mock `fetch`.

## License

[MIT](LICENSE)
