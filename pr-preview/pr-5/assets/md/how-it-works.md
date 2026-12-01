# How it works

## Steps

The action is a composite action. Every step except the pnpm and Node.js setup runs `pr-preview.mjs`.

| # | Step | Runs when | What it does |
| --- | --- | --- | --- |
| 1 | Resolve | Always | Decides `deploy`, `remove` (the PR closed) or `publish` (no PR, such as a push to `main`), and works out `BASE_PATH`. |
| 2 | Start | Deploy | Sets the comment to 🟡 Building. Creates a deployment and sets it to in progress. |
| 3 | Set up | Deploy, publish | Installs pnpm and Node.js, then runs `pnpm install --frozen-lockfile`. |
| 4 | Build | Deploy, publish | Runs `build-command`, then `verify-command` if you set one. |
| 5 | Publish | Always | Deploy: copies the build to `gh-pages`, sets the comment to 🟢 Ready, and sets the deployment to success. Remove: deletes the folder, sets the comment to ⚪ Removed, and marks the deployments inactive. Publish: replaces the root of `gh-pages`, keeping `pr-preview/` and `CNAME`. |
| 6 | Failed | Deploy, after a failed step | Sets the comment to 🔴 Failed and the deployment to failure. |

## The comment

The action keeps one comment per pull request and edits it in place. It finds the comment by a hidden marker, `<!-- pr-preview:<umbrella-dir> -->`.

| State | When | Preview column |
| --- | --- | --- |
| 🟡 Building | The run has started. | – |
| 🟢 Ready | The preview is deployed. | Link to the preview |
| 🔴 Failed | Install, build, verify or publish failed. | – |
| ⚪ Removed | The pull request was closed. | – |

The status links to the workflow run, and the Ready and Failed states link to the commit.

## The deployment

Each pull request gets a GitHub deployment in an environment named `<umbrella-dir>/pr-<N>`, so the pull request shows **This branch was successfully deployed** with a **View deployment** button.

* The deployment does not wait on other checks, and it is not a production deployment.
* Its status goes from in progress to success (with the preview URL) or failure.
* When the pull request closes, every deployment in its environment is marked inactive.

Each pull request has its own environment because GitHub marks older deployments in the same environment inactive. With one shared environment, a new pull request would hide the button on all the others. The environments stay under **Settings > Environments** after the pull requests close; you can delete them there.

## The preview branch

The action checks out `gh-pages` in a temporary git worktree, replaces only `<umbrella-dir>/pr-<N>/`, and commits as `github-actions[bot]`. Other previews and the rest of the branch stay as they are. If the branch does not exist, the first deploy creates it. The first deploy also adds an empty `.nojekyll` file at the root of the branch, so GitHub Pages serves files whose names start with `_`.

## Concurrent runs

* **Two pushes to the same pull request:** the `concurrency` group in your workflow cancels the older run. A cancelled run does not run the Failed step, so the newer run sets the final status.
* **Two pull requests at once:** each run touches only its own folder. If another run pushes to `gh-pages` first, the push is rejected, so the action fetches the branch, rebases its one commit on top, and tries again, up to five times with a growing wait. The runs touch different folders, so the rebase doesn't conflict.

## Pull requests from forks

GitHub gives a `pull_request` run from a fork a read-only token, so the action can't push to `gh-pages` or comment. With `action: auto`, it skips the deploy and the comment, logs a notice, and still installs, builds and runs `verify-command`. The PR gets a build check without a preview. The action does not use `pull_request_target`, which would build untrusted code with a write token.
