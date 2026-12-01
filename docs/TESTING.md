# Testing vocs-preview

This page explains how the action runs, how to run the unit tests, and how to check a change on a real pull request before you release it.

## How the action runs

`action.yml` is a composite action. Every step except the pnpm and Node.js setup calls `pr-preview.mjs`.

| # | Step | Runs when | What it does |
| --- | --- | --- | --- |
| 1 | `mode` | always | Works out `deploy` or `remove` (`remove` on `pull_request` `closed`) and the `BASE_PATH` (`/<repo>/<umbrella-dir>/pr-<N>`). |
| 2 | `start` | deploy | Sets the PR comment to 🟡 Building. Creates a GitHub deployment and sets it to `in_progress`. Outputs `deployment-id`. |
| 3 | Set up pnpm, Node.js, install | deploy | Reads the pnpm version from `packageManager` when `pnpm-version` is empty. |
| 4 | Build, verify | deploy | Runs `build-command`, then `verify-command` if it is set. Both get `BASE_PATH` and `GITHUB_TOKEN`. |
| 5 | publish (no command) | always | Deploy: copies `source-dir` to `<preview-branch>/<umbrella-dir>/pr-<N>/`, sets the comment to 🟢 Ready, and sets the deployment to `success` with the preview URL. Remove: deletes that folder, sets the comment to ⚪ Removed, and sets every deployment in the PR's environment to `inactive`. |
| 6 | `failed` | deploy, and an earlier step failed | Sets the comment to 🔴 Failed and the deployment to `failure`. It does not run when a newer push cancels the run. |

The push in step 5 uses a temporary git worktree. If another run pushed first, it rebases its one commit and tries again, up to 5 times. Deployment API errors, such as a 403 when `deployments: write` is missing, only log a warning. Comment and git errors fail the run.

## Unit tests

```sh
npm test
```

You need Node.js 20 or later and `git`. There is nothing to install. The tests use a local bare repository as `origin` and a mock `fetch`, so they do not touch the network. CI runs them on Node.js 20, 22 and 24 for every push and PR.

To run one test by name:

```sh
node --test --test-name-pattern "rebases and retries" tests/pr-preview.test.js
```

## End-to-end check on a real PR

Use a repository that has a Vocs site and a workflow like the one in the [README](../README.md). In the workflow, point `uses:` at the branch or commit you want to test, for example `saikotaa/vocs-preview@my-branch`. Set GitHub Pages to deploy from the `gh-pages` branch.

1. **Open a PR that changes the docs.**
   - The comment shows 🟡 Building as soon as the job reaches the action.
   - When the job ends, the comment shows 🟢 Ready, a Preview link, and "Built from" with the short SHA.
   - The PR shows "This branch was successfully deployed" with **View deployment**.
   - `gh-pages` has a new commit by `github-actions[bot]` that adds `pr-preview/pr-<N>/`.
   - The Preview link opens the site, and its links and assets load under `/pr-preview/pr-<N>/`. GitHub Pages can take a minute to update.
2. **Push again.**
   - The comment is edited in place, with no second comment. The SHA and the time change.
   - The deployment box points at the new deployment.
3. **Push twice quickly.**
   - The first run is cancelled. The comment ends as 🟢 Ready for the second push, not 🔴 Failed.
4. **Break the build** (for example, a syntax error in `vocs.config.ts`) and push.
   - The comment shows 🔴 Failed, with a link to the run.
   - The deployment shows as failed.
   - The last good preview on `gh-pages` is not changed.
5. **Fix the build and push.** The comment returns to 🟢 Ready.
6. **Close the PR.**
   - The job skips pnpm, Node.js, install and build.
   - The comment shows ⚪ Removed.
   - The deployment is inactive, and the PR no longer shows **View deployment**.
   - `gh-pages` has a commit that removes `pr-preview/pr-<N>/`, and other PRs' folders are still there.
7. **Remove `deployments: write`** from the workflow permissions and push.
   - The job passes, with a warning about `deployments: write` in the log. The comment still updates.

## Release

1. Bump `version` in `package.json`: patch for fixes, minor for backward-compatible changes, major for breaking changes.
2. Merge to `main`. `release.yml` runs the tests, tags `vX.Y.Z`, moves the major tag (such as `v2`), and creates a GitHub release with generated notes.
3. To publish the version to the GitHub Marketplace, edit that release on GitHub and select **Publish this Action to the GitHub Marketplace**.
