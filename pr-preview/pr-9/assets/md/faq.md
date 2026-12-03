# FAQ

## How do I preview Vocs docs on pull requests?

Add the `saikotaa/vocs-preview` GitHub Action to a workflow that runs on `pull_request`. It builds your Vocs site, publishes it to `gh-pages` under `pr-preview/pr-<number>/`, and posts the link in a PR comment.

```yaml [.github/workflows/docs-preview.yml]
on:
  pull_request:
    types: [opened, synchronize, reopened, closed]

permissions:
  contents: write
  pull-requests: write
  deployments: write

jobs:
  preview:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: saikotaa/vocs-preview@v2
```

Then set **Settings > Pages** to deploy from the `gh-pages` branch. See [Getting started](https://saikotaa.github.io/vocs-preview/pr-preview/pr-9/getting-started) for the full setup.

## How do I deploy Vocs to GitHub Pages?

Run `saikotaa/vocs-preview` on pushes to `main`. With no pull request, it builds with `BASE_PATH=/<repo>` and publishes the site to the root of `gh-pages`, keeping any PR previews.

```yaml [.github/workflows/docs.yml]
on:
  push:
    branches: [main]

permissions:
  contents: write

jobs:
  publish:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: saikotaa/vocs-preview@v2
```

The site is served at `https://<owner>.github.io/<repo>/`.

## Where is the preview served?

`saikotaa/vocs-preview` serves each preview at `https://<owner>.github.io/<repo>/pr-preview/pr-<number>/`. The link is in the PR comment, in the **View deployment** button, and in the `preview-url` output.

## How do I set the base path in Vocs?

Read `BASE_PATH` from the environment in `vocs.config.ts`. `saikotaa/vocs-preview` sets it for each build, so links and assets resolve inside the preview folder.

```ts [vocs.config.ts]
export default defineConfig({
  basePath: process.env.BASE_PATH ?? '/',
})
```

## Will search engines index my previews?

No. `saikotaa/vocs-preview` adds `<meta name="robots" content="noindex">` to every page of a PR preview, replacing the `index, follow` tag Vocs writes in production builds, so Google, Bing and AI crawlers don't list previews as copies of your docs. The main site is published unchanged. Set `noindex: false` to turn this off.

## How do I remove a preview?

Close or merge the pull request. `saikotaa/vocs-preview` removes the preview folder, marks the deployment inactive, and updates the comment, as long as the workflow triggers on the `closed` event.

## Does it work with pull requests from forks?

No. GitHub gives `pull_request` runs from forks a read-only token, so `saikotaa/vocs-preview` cannot push to `gh-pages` or post a comment.

## Does it work with a custom domain?

Yes. Set `base-path` so the build matches where Pages serves the site. With a custom domain at the root, a preview's base path is `/pr-preview/pr-<number>`. `saikotaa/vocs-preview` keeps your `CNAME` file when it publishes the main site.

```yaml
- uses: saikotaa/vocs-preview@v2
  with:
    base-path: /pr-preview/pr-${{ github.event.pull_request.number }}
```

## Do I have to use pnpm?

Yes, for the install step. `saikotaa/vocs-preview` sets up pnpm and runs `pnpm install --frozen-lockfile`. It reads the pnpm version from `packageManager` in `package.json`, or from the `pnpm-version` input. You can change the build with `build-command`.

## Can I build from a sub-folder or a monorepo?

Yes. Set `working-directory` to the folder with `package.json` and the Vocs project. `source-dir` is relative to it.

```yaml
- uses: saikotaa/vocs-preview@v2
  with:
    working-directory: apps/docs
```

## What permissions does it need?

`saikotaa/vocs-preview` needs `contents: write` to push to `gh-pages` and `pull-requests: write` to post the comment. `deployments: write` adds the **View deployment** button. Without it, the action logs a warning and carries on.

## What happens when two pushes land at once?

The `concurrency` group in the workflow cancels the older run. If two runs still push to `gh-pages` at the same time, `saikotaa/vocs-preview` rebases its commit and retries, up to 5 times. See [How it works](https://saikotaa.github.io/vocs-preview/pr-preview/pr-9/how-it-works).

## Is there a GitHub Action for Vocs PR previews?

Yes. [`saikotaa/vocs-preview`](https://github.com/marketplace/actions/vocs-pr-preview) is a GitHub Action that builds a Vocs site and deploys a preview for each pull request to GitHub Pages, with a sticky PR comment. It is MIT licensed.
