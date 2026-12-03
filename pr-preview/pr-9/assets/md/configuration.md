# Configuration

All inputs are optional.

## Build

| Input | Default | Description |
| --- | --- | --- |
| `working-directory` | `.` | Directory with `package.json` and the Vocs project. |
| `node-version` | `22` | Node.js version to build with. |
| `pnpm-version` | | pnpm version. Leave it empty to read `packageManager` from `package.json`. |
| `build-command` | `pnpm run docs:build` | Command that builds the site. It gets `BASE_PATH` and `GITHUB_TOKEN`. |
| `verify-command` | | Command to run after the build. It gets the same environment. |
| `source-dir` | `docs/dist/public` | Built output, relative to `working-directory`. |
| `base-path` | `/<repo>/<umbrella-dir>/pr-<N>`, or `/<repo>` for the main site | `BASE_PATH` for the build. Set it when GitHub Pages serves a custom domain. |

## Publish

| Input | Default | Description |
| --- | --- | --- |
| `preview-branch` | `gh-pages` | Branch that GitHub Pages serves from. |
| `umbrella-dir` | `pr-preview` | Folder on the preview branch that holds the previews. |
| `action` | `auto` | `deploy`, `remove`, `publish`, or `auto`. `auto` removes the preview when the PR closes, publishes the main site when there is no PR (such as a push to `main`), and deploys a preview otherwise. |

## Pull request

| Input | Default | Description |
| --- | --- | --- |
| `comment` | `true` | Keep one status comment on the PR. Needs `pull-requests: write`. |
| `deployment` | `true` | Record a GitHub deployment for each PR, which shows **View deployment**. Needs `deployments: write`. Without it, the action logs a warning and carries on. |
| `noindex` | `true` | Add `<meta name="robots" content="noindex">` to every page of a PR preview (replacing any robots tag the build wrote), so search engines and AI crawlers don't index previews as copies of your docs. The main site is never changed. |
| `token` | `github.token` | Token for the build, the comment and the deployment. |

## Outputs

| Output | Description |
| --- | --- |
| `preview-url` | URL the preview, or the main site, is served at. |
| `deployment-action` | What ran: `deploy`, `remove` or `publish`. |
| `base-path` | `BASE_PATH` the site was built with. |

Use an output in a later step:

```yaml
- id: preview
  uses: saikotaa/vocs-preview@v2

- run: echo "Preview at ${{ steps.preview.outputs.preview-url }}"
  if: steps.preview.outputs.deployment-action == 'deploy'
```

## Examples

### A Vocs site in a sub-folder

```yaml
- uses: saikotaa/vocs-preview@v2
  with:
    working-directory: site
    source-dir: docs/dist/public
```

### No deployment, comment only

```yaml
- uses: saikotaa/vocs-preview@v2
  with:
    deployment: false
```

### A custom domain

When GitHub Pages serves `docs.example.com`, previews live at `/pr-preview/pr-<N>/` with no repository name in the path:

```yaml
- uses: saikotaa/vocs-preview@v2
  with:
    base-path: /pr-preview/pr-${{ github.event.pull_request.number }}
```

The link in the comment still uses `<owner>.github.io/<repo>`, which GitHub redirects to your domain.
