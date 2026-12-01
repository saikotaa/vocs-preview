# Troubleshooting

## The preview link shows a 404

* Check that **Settings > Pages** deploys from the `gh-pages` branch.
* GitHub Pages takes up to a minute to publish after the run ends. Check the **pages build and deployment** run on the **Actions** tab.

## The preview loads without styles, or links go to the wrong page

Vocs is not using the base path. Make sure `vocs.config.ts` reads it:

```ts
basePath: process.env.BASE_PATH ?? '/',
```

If your build script runs Vocs in a sub-process, check that it passes `BASE_PATH` through.

## "could not create a deployment" warning

The workflow is missing `deployments: write`. Add it to `permissions`, or set `deployment: false` to turn deployments off. The preview and the comment still work without it.

## "Resource not accessible by integration"

The token cannot comment or push. Check that:

* The workflow grants `contents: write` and `pull-requests: write`.
* The pull request does not come from a fork. Runs from forks get a read-only token, so the action skips the deploy and logs a notice.

## The comment stays on 🟡 Building

The run was cancelled and no newer run finished. Push again, or re-run the latest workflow run.

## Old environments pile up

Each pull request leaves an environment named `pr-preview/pr-<N>`. Delete them under **Settings > Environments**.
