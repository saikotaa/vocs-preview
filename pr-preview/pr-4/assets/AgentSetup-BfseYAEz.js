import{c as e,m as t,u as n}from"./index-BiGukw2C.js";var r=t(n(),1),i=`Set up saikotaa/vocs-preview in this repository. It is a GitHub Action that builds a Vocs docs site, deploys a preview for each pull request to GitHub Pages, and publishes the main site on pushes to main. Docs: https://saikotaa.github.io/vocs-preview/

1. Find the Vocs project: the folder with vocs.config.ts (or .tsx/.js) and its package.json. If it is not the repository root, pass \`working-directory: <folder>\` to every \`uses: saikotaa/vocs-preview@v2\` step below.

2. Check the build. The action installs with pnpm (\`pnpm install --frozen-lockfile\`), so a pnpm-lock.yaml must exist; if the repo uses another package manager, stop and tell me. It runs \`pnpm run docs:build\` and publishes \`docs/dist/public\` by default. If the build script or output folder differ, set \`build-command\` and \`source-dir\` (relative to working-directory).

3. In vocs.config.ts, read the base path from the environment. The action sets BASE_PATH to /<repo>/pr-preview/pr-<N> for a preview and /<repo> for the main site. Keep the rest of the config as it is:

   basePath: process.env.BASE_PATH ?? '/',

   If the config already has a basePath, keep its value as the fallback after \`??\`.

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
     group: docs-preview-\${{ github.event.pull_request.number }}
     cancel-in-progress: true
   jobs:
     preview:
       runs-on: ubuntu-24.04
       steps:
         - uses: actions/checkout@v4
         - uses: saikotaa/vocs-preview@v2

   Keep \`closed\` in the types: that event removes the preview.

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

6. If the site uses a custom domain (a CNAME file or a custom domain in the Pages settings), add \`base-path: /pr-preview/pr-\${{ github.event.pull_request.number }}\` to the preview step and \`base-path: /\` to the publish step.

7. Run the docs build locally with BASE_PATH=/<repo>/pr-preview/pr-1 to check that it passes and writes to the source folder.

8. Commit on a new branch and open a pull request. Then tell me to set Settings > Pages > Build and deployment > Source to "Deploy from a branch", with branch gh-pages and folder / (root). The action creates gh-pages on its first run. The preview link appears in a PR comment about a minute after the run ends.
`,a=e(),o=2e3,s={AgentSetup:()=>{let[e,t]=(0,r.useState)(!1);return(0,a.jsxs)(`div`,{className:`agent-setup`,children:[(0,a.jsxs)(`div`,{className:`agent-setup-row`,children:[(0,a.jsxs)(`div`,{children:[(0,a.jsx)(`strong`,{children:`Set up with an agent`}),(0,a.jsx)(`p`,{children:`Copy a prompt for Claude Code, Cursor, Codex or another coding agent. Run it in your repository to add both workflows and the base path.`})]}),(0,a.jsx)(`button`,{type:`button`,onClick:async()=>{try{await navigator.clipboard.writeText(i),t(!0),setTimeout(()=>t(!1),o)}catch{t(!1)}},"aria-live":`polite`,children:e?`Copied`:`Copy prompt`})]}),(0,a.jsxs)(`details`,{children:[(0,a.jsx)(`summary`,{children:`Show the prompt`}),(0,a.jsx)(`pre`,{children:i})]})]})}};export{s as export_25ba8e3cd061};