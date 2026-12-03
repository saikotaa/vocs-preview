# vocs-preview

A reusable GitHub Action that builds your [Vocs](https://vocs.dev) docs and deploys a preview for every pull request to GitHub Pages.

<AgentSetup />

```yaml [.github/workflows/docs-preview.yml]
on:
  pull_request:
    types: [opened, synchronize, reopened, closed]

permissions:
  contents: write        # push the preview to gh-pages
  pull-requests: write   # post and update the status comment
  deployments: write     # show the View deployment button

jobs:
  preview:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: saikotaa/vocs-preview@v2
```

Keep `closed` in the trigger types. That event is what removes the preview. Without `deployments: write`, the action logs a warning and skips the button.

## What you get

* **A preview per pull request** at `https://<owner>.github.io/<repo>/pr-preview/pr-<N>/`, rebuilt on every push.
* **One status comment** on the PR that goes from 🟡 Building to 🟢 Ready (or 🔴 Failed), then ⚪ Removed when the PR closes.
* **A View deployment button** on the PR, from a GitHub deployment for each PR.
* **Cleanup on close.** The preview folder is deleted and the deployment is marked inactive. Closing a PR skips the install and build, so it takes seconds.
* **No extra services.** Previews are served by GitHub Pages from your `gh-pages` branch. Apart from `pnpm/action-setup` and `actions/setup-node`, the action uses no other actions, and its deploy script has no dependencies.

Here is how the comment looks on a pull request:

| Deployment | Preview | Updated (UTC) |
| :--- | :--- | :--- |
| 🟢 Ready | Preview | Dec 1, 2026 9:05am |

Built from `0123456`.

## Base path

Each preview is served from a sub-folder, so Vocs must build with that folder as its base path, or CSS, scripts and links break. The action sets the `BASE_PATH` environment variable for the build: `/<repo>/pr-preview/pr-<N>` for a preview, and `/<repo>` for the main site. Read it in `vocs.config.ts`. This is the only change your config needs:

```ts [vocs.config.ts]
export default defineConfig({
  basePath: process.env.BASE_PATH ?? '/',
})
```

On a custom domain, set the `base-path` input to match where Pages serves the site. See [Configuration](https://saikotaa.github.io/vocs-preview/pr-preview/pr-6/configuration) and [Troubleshooting](https://saikotaa.github.io/vocs-preview/pr-preview/pr-6/troubleshooting).

## Next steps

* [Getting started](https://saikotaa.github.io/vocs-preview/pr-preview/pr-6/getting-started): add the workflow and turn on GitHub Pages.
* [Configuration](https://saikotaa.github.io/vocs-preview/pr-preview/pr-6/configuration): every input and output.
* [How it works](https://saikotaa.github.io/vocs-preview/pr-preview/pr-6/how-it-works): the steps, the comment states, and the deployments.
