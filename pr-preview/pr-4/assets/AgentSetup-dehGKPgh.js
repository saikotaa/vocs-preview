import{c as e,m as t,u as n}from"./index-H3iW7ELC.js";var r=t(n(),1),i=`Help me add PR previews to my Vocs docs with saikotaa/vocs-preview.

It is a GitHub Action that builds a Vocs site, deploys a preview for each pull request to GitHub Pages under /<repo>/pr-preview/pr-<N>/, and publishes the main site on pushes to the default branch. Docs: https://saikotaa.github.io/vocs-preview/

First, look at this repository and tell me your plan before you change anything:
- Where the Vocs project is (vocs.config.*) and whether it uses pnpm with a lockfile. The action installs with pnpm. If the repo uses another package manager, stop and ask me.
- The build script and its output folder. The defaults are \`pnpm run docs:build\` and \`docs/dist/public\`.
- Any workflow that already deploys the docs, and whether the site uses a custom domain.

After I agree, make these changes on a new branch:

1. In vocs.config, set \`basePath: process.env.BASE_PATH ?? '/'\`. The action sets BASE_PATH for each build. If there is already a basePath, keep its value as the fallback.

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
     group: docs-preview-\${{ github.event.pull_request.number }}
     cancel-in-progress: true
   jobs:
     preview:
       runs-on: ubuntu-24.04
       steps:
         - uses: actions/checkout@v4
         - uses: saikotaa/vocs-preview@v2

3. Add .github/workflows/docs.yml with the same steps, triggered on push to the default branch and workflow_dispatch, with only \`contents: write\` and a \`docs-publish\` concurrency group.

4. Only if needed, pass these inputs to both steps: \`working-directory\` for a project in a sub-folder, \`build-command\` and \`source-dir\` for a different build, and \`base-path\` for a custom domain (\`/pr-preview/pr-\${{ github.event.pull_request.number }}\` for previews, \`/\` for the main site).

Then check your work: run the docs build with BASE_PATH=/<repo>/pr-preview/pr-1 and confirm it passes and writes the output folder. Show me the diff.

Ask me before you push, open a pull request, or replace an existing workflow. When the pull request is open, tell me to set Settings > Pages > Source to "Deploy from a branch", with branch gh-pages and folder / (root). The action creates that branch on its first run.
`,a=e(),o=2e3,s=()=>(0,a.jsxs)(`svg`,{viewBox:`0 0 24 24`,width:`16`,height:`16`,"aria-hidden":`true`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.75`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,a.jsx)(`path`,{d:`M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z`}),(0,a.jsx)(`path`,{d:`M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z`})]}),c=()=>(0,a.jsxs)(`svg`,{viewBox:`0 0 24 24`,width:`16`,height:`16`,"aria-hidden":`true`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.75`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,a.jsx)(`rect`,{x:`8`,y:`8`,width:`13`,height:`13`,rx:`2`}),(0,a.jsx)(`path`,{d:`M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3`})]}),l=()=>(0,a.jsx)(`svg`,{viewBox:`0 0 24 24`,width:`16`,height:`16`,"aria-hidden":`true`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,children:(0,a.jsx)(`path`,{d:`M5 12.5l4.5 4.5L19 7.5`})}),u={AgentSetup:()=>{let[e,t]=(0,r.useState)(!1);return(0,a.jsxs)(`button`,{type:`button`,className:`agent-setup`,onClick:async()=>{try{await navigator.clipboard.writeText(i),t(!0),setTimeout(()=>t(!1),o)}catch{t(!1)}},title:`Copy a setup prompt for Claude Code, Cursor, Codex or another coding agent`,children:[(0,a.jsx)(s,{}),(0,a.jsx)(`span`,{children:`Set up with your agent`}),(0,a.jsxs)(`span`,{className:`agent-setup-state`,"aria-live":`polite`,children:[e?(0,a.jsx)(l,{}):(0,a.jsx)(c,{}),(0,a.jsx)(`span`,{className:`agent-setup-sr`,children:e?`Prompt copied`:`Copy prompt`})]})]})}};export{u as export_25ba8e3cd061};