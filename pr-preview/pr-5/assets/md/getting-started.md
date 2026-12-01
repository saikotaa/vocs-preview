# Getting started

<AgentSetup />

Or set it up by hand with the steps below.

## Requirements

* A Vocs site built with pnpm. The defaults expect a `docs:build` script that writes to `docs/dist/public`; you can change both.
* A repository on GitHub with GitHub Pages available.

## 1. Read the base path from the environment

Each preview is served from a sub-folder, so Vocs needs to know its base path. The action sets `BASE_PATH` for the build. Read it in `vocs.config.ts`:

```ts [vocs.config.ts]
import { defineConfig } from 'vocs/config'

export default defineConfig({
  basePath: process.env.BASE_PATH ?? '/',
  // ...
})
```

## 2. Add the workflow

```yaml [.github/workflows/docs-preview.yml]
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

The `closed` event is what removes the preview. The `concurrency` group cancels a build when a newer push to the same PR starts one.

To run only when the docs change, add `paths` to the trigger:

```yaml
on:
  pull_request:
    types: [opened, synchronize, reopened, closed]
    paths:
      - 'docs/**'
      - 'vocs.config.ts'
      - 'package.json'
      - 'pnpm-lock.yaml'
```

## 3. Turn on GitHub Pages

1. Open a pull request so the action creates the `gh-pages` branch.
2. In the repository, go to **Settings > Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, then pick `gh-pages` and `/ (root)`.

The preview link in the comment works once GitHub Pages has published the branch, usually within a minute.

## Publish the main site too

The same action publishes your main docs site. When a run has no pull request, such as a push to `main`, it builds with `BASE_PATH=/<repo>` and replaces the root of `gh-pages`. It keeps the PR previews and a `CNAME` file, and it skips the comment and the deployment.

```yaml [.github/workflows/docs.yml]
name: Docs

on:
  push:
    branches: [main]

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
```

The site is then served at `https://<owner>.github.io/<repo>/`.

## Run a check after the build

Pass `verify-command` to run a command after the build, for example a link checker. If it fails, the comment shows 🔴 Failed and nothing is deployed.

```yaml
- uses: saikotaa/vocs-preview@v2
  with:
    verify-command: pnpm run docs:verify
```

## Pull requests from forks

Pull requests from forks get no preview. GitHub gives a `pull_request` run from a fork a read-only token, so the action can't push to `gh-pages` or comment. It skips the deploy with a notice in the log and still builds the site, so the PR gets a build check. It does not use `pull_request_target`, which would run untrusted fork code with a write token.
