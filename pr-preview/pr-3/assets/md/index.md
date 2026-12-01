# vocs-preview

A reusable GitHub Action that builds your [Vocs](https://vocs.dev) docs and deploys a preview for every pull request to GitHub Pages.

```yaml
- uses: actions/checkout@v4
- uses: saikotaa/vocs-preview@v2
```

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

## Next steps

* [Getting started](https://saikotaa.github.io/vocs-preview/pr-preview/pr-3/getting-started): add the workflow and turn on GitHub Pages.
* [Configuration](https://saikotaa.github.io/vocs-preview/pr-preview/pr-3/configuration): every input and output.
* [How it works](https://saikotaa.github.io/vocs-preview/pr-preview/pr-3/how-it-works): the steps, the comment states, and the deployments.
