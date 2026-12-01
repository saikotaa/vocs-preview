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
