# Contributing

## Tests

```bash
npm test
```

You need Node.js 20 or later and `git`. The tests use a local bare repository as `origin` and a mock `fetch`, so they need no network and no install. CI runs them on Node.js 20, 22 and 24.

To run one test:

```bash
node --test --test-name-pattern "rebases and retries" tests/pr-preview.test.js
```

## Docs

This site is built with Vocs and is previewed by vocs-preview itself.

```bash
pnpm install
pnpm docs:dev
```

## Releases

1. Bump `version` in `package.json`: patch for fixes, minor for new backward-compatible features, major for breaking changes.
2. Merge to `main`. The release workflow runs the tests, tags `vX.Y.Z`, moves the major tag (such as `v2`), and creates a GitHub release.
3. The release workflow then rebuilds this site, so the [Changelog](https://saikotaa.github.io/vocs-preview/pr-preview/pr-5/changelog) shows the new release.
4. To publish the version on the GitHub Marketplace, edit the release on GitHub and select **Publish this Action to the GitHub Marketplace**.
