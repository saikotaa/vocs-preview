import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, test } from "node:test"
import { Worker } from "node:worker_threads"

import {
  addNoindex,
  commentBody,
  createDeployment,
  deactivateDeployments,
  deployOrRemove,
  formatStamp,
  resolveConfig,
  resolveMode,
  run,
  setDeploymentStatus,
  upsertComment,
} from "../pr-preview.mjs"

const NOINDEX = '<meta name="robots" content="noindex">'

const WORKER_URL = new URL("./deploy-worker.mjs", import.meta.url)

const git = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
const gitUser = ["-c", "user.name=Test", "-c", "user.email=test@example.com"]

let root
before(() => {
  root = mkdtempSync(join(tmpdir(), "pr-preview-test-"))
})
after(() => {
  rmSync(root, { recursive: true, force: true })
})

let counter = 0
const scratch = name => {
  const dir = join(root, `${name}-${++counter}`)
  mkdirSync(dir, { recursive: true })
  return dir
}

// A bare "origin", a clone of it standing in for the actions/checkout workspace,
// and (optionally) a gh-pages branch with one existing file.
const setupRepo = ({ withPagesBranch = true } = {}) => {
  const origin = scratch("origin.git")
  git(["init", "--quiet", "--bare", "-b", "main"], origin)

  const seed = scratch("seed")
  git(["init", "--quiet", "-b", "main"], seed)
  writeFileSync(join(seed, "README.md"), "# site\n")
  git(["add", "."], seed)
  git([...gitUser, "commit", "--quiet", "-m", "init"], seed)
  git(["remote", "add", "origin", origin], seed)
  git(["push", "--quiet", "origin", "main"], seed)

  if (withPagesBranch) {
    git(["switch", "--quiet", "--orphan", "gh-pages"], seed)
    writeFileSync(join(seed, "index.html"), "<h1>main site</h1>\n")
    git(["add", "."], seed)
    git([...gitUser, "commit", "--quiet", "-m", "pages"], seed)
    git(["push", "--quiet", "origin", "gh-pages"], seed)
  }

  const checkout = scratch("checkout")
  git(["clone", "--quiet", origin, checkout])
  return { origin, checkout }
}

const makeSite = (html = "<h1>preview</h1>\n") => {
  const dir = scratch("site")
  mkdirSync(join(dir, "assets"))
  writeFileSync(join(dir, "index.html"), html)
  writeFileSync(join(dir, "assets", "app.js"), "console.log('hi')\n")
  return dir
}

const filesOn = (origin, branch = "gh-pages") =>
  git(["ls-tree", "-r", "--name-only", branch], origin).split("\n").filter(Boolean).sort()

const cfgFor = (overrides = {}) => ({
  ...resolveConfig({
    INPUT_ACTION: "deploy",
    INPUT_SOURCE_DIR: overrides.sourceDir ?? makeSite(),
    PR_NUMBER: "1",
    PR_HEAD_SHA: "0123456789abcdef0123456789abcdef01234567",
    GITHUB_REPOSITORY: "acme/docs",
  }),
  ...overrides,
})

describe("resolveMode", () => {
  const env = { PR_NUMBER: "42", GITHUB_REPOSITORY: "acme/docs" }

  test("deploys by default with a PR-scoped BASE_PATH", () => {
    assert.deepEqual(resolveMode({ ...env, EVENT_ACTION: "opened" }), { action: "deploy", basePath: "/docs/pr-preview/pr-42" })
  })

  test("removes on closed, without needing a build", () => {
    assert.deepEqual(resolveMode({ ...env, EVENT_ACTION: "closed" }), { action: "remove", basePath: "/docs/pr-preview/pr-42" })
  })

  test("uses umbrella-dir and an explicit base-path", () => {
    assert.equal(resolveMode({ ...env, INPUT_UMBRELLA_DIR: "/previews/" }).basePath, "/docs/previews/pr-42")
    assert.equal(resolveMode({ ...env, INPUT_BASE_PATH: "/pr-preview/pr-42" }).basePath, "/pr-preview/pr-42")
  })

  test("publishes the main site when there is no pull request", () => {
    assert.deepEqual(resolveMode({ GITHUB_REPOSITORY: "acme/docs" }), { action: "publish", basePath: "/docs" })
    assert.deepEqual(resolveMode({ GITHUB_REPOSITORY: "acme/docs", INPUT_BASE_PATH: "/" }), { action: "publish", basePath: "/" })
    assert.equal(resolveMode({ ...env, INPUT_ACTION: "publish" }).basePath, "/docs")
  })

  test("validates like resolveConfig", () => {
    assert.throws(() => resolveMode({ ...env, INPUT_ACTION: "ship" }), /unknown action/)
    assert.throws(() => resolveMode({ ...env, INPUT_ACTION: "deploy", PR_NUMBER: "" }), /invalid PR_NUMBER/)
    assert.throws(() => resolveMode({ ...env, INPUT_UMBRELLA_DIR: "../x" }), /invalid umbrella-dir/)
  })

  test("`pr-preview.mjs mode` writes step outputs", async () => {
    const out = join(scratch("out"), "github_output")
    writeFileSync(out, "")
    await run({ ...env, EVENT_ACTION: "closed", GITHUB_OUTPUT: out }, ["mode"])
    assert.equal(readFileSync(out, "utf8"), "action=remove\nbase-path=/docs/pr-preview/pr-42\n")
  })
})

describe("addNoindex", () => {
  test("goes right after <head>, keeping its attributes", () => {
    assert.equal(addNoindex('<html><head lang="en"><title>a</title></head>'), `<html><head lang="en">${NOINDEX}<title>a</title></head>`)
  })

  test("replaces existing robots tags instead of adding a contradicting one", () => {
    assert.equal(
      addNoindex(`<head><meta name="robots" content="index, follow"/><meta content="all" name='ROBOTS'></head>`),
      `<head>${NOINDEX}${NOINDEX}</head>`,
    )
  })

  test("leaves other meta tags alone", () => {
    const html = '<head><meta name="robots-extra" content="x"><meta name="googlebot-news" content="y"></head>'
    assert.equal(addNoindex(html), html.replace("<head>", `<head>${NOINDEX}`))
  })

  test("falls back to <html>, then the doctype, then the start of the file", () => {
    assert.equal(addNoindex("<html><body></body></html>"), `<html>${NOINDEX}<body></body></html>`)
    assert.equal(addNoindex("<!DOCTYPE html><p>x</p>"), `<!DOCTYPE html>${NOINDEX}<p>x</p>`)
    assert.equal(addNoindex("<p>x</p>"), `${NOINDEX}<p>x</p>`)
  })

  test("is idempotent", () => {
    const once = addNoindex("<head></head>")
    assert.equal(addNoindex(once), once)
  })
})

describe("resolveConfig", () => {
  const site = () => makeSite()
  const base = () => ({
    INPUT_SOURCE_DIR: site(),
    PR_NUMBER: "42",
    PR_HEAD_SHA: "abc1234def",
    GITHUB_REPOSITORY: "acme/docs",
  })

  test("auto deploys on non-closed events and builds the URL", () => {
    const cfg = resolveConfig({ ...base(), EVENT_ACTION: "synchronize" })
    assert.equal(cfg.action, "deploy")
    assert.equal(cfg.pr, 42)
    assert.equal(cfg.branch, "gh-pages")
    assert.equal(cfg.dir, "pr-preview/pr-42")
    assert.equal(cfg.url, "https://acme.github.io/docs/pr-preview/pr-42/")
    assert.equal(cfg.comment, true)
    assert.equal(cfg.noindex, true)
    assert.equal(resolveConfig({ ...base(), INPUT_NOINDEX: "false" }).noindex, false)
    assert.equal(cfg.apiUrl, "https://api.github.com")
  })

  test("auto removes on closed, and remove does not need source-dir", () => {
    const cfg = resolveConfig({ PR_NUMBER: "7", PR_HEAD_SHA: "abc", GITHUB_REPOSITORY: "acme/docs", EVENT_ACTION: "closed" })
    assert.equal(cfg.action, "remove")
    assert.equal(cfg.sourceDir, "")
  })

  test("explicit action, branch, umbrella, comment and API URL", () => {
    const cfg = resolveConfig({
      ...base(),
      INPUT_ACTION: "remove",
      INPUT_PREVIEW_BRANCH: "pages",
      INPUT_UMBRELLA_DIR: "/previews/docs/",
      INPUT_COMMENT: "false",
      GITHUB_API_URL: "https://ghe.example.com/api/v3/",
    })
    assert.equal(cfg.action, "remove")
    assert.equal(cfg.branch, "pages")
    assert.equal(cfg.umbrella, "previews/docs")
    assert.equal(cfg.dir, "previews/docs/pr-42")
    assert.equal(cfg.comment, false)
    assert.equal(cfg.apiUrl, "https://ghe.example.com/api/v3")
  })

  test("publish targets the branch root and the site URL", () => {
    const cfg = resolveConfig({ INPUT_SOURCE_DIR: site(), GITHUB_REPOSITORY: "acme/docs", GITHUB_SHA: "feedface" })
    assert.equal(cfg.action, "publish")
    assert.equal(cfg.pr, null)
    assert.equal(cfg.dir, ".")
    assert.equal(cfg.sha, "feedface")
    assert.equal(cfg.url, "https://acme.github.io/docs/")
    assert.throws(() => resolveConfig({ GITHUB_REPOSITORY: "acme/docs", GITHUB_SHA: "feedface" }), /source-dir "" does not exist/)
  })

  test("rejects an unknown action", () => {
    assert.throws(() => resolveConfig({ ...base(), INPUT_ACTION: "ship" }), /unknown action "ship"/)
  })

  test("rejects a bad PR number", () => {
    for (const PR_NUMBER of [undefined, "", "0", "-3", "1.5", "abc"]) {
      assert.throws(() => resolveConfig({ ...base(), INPUT_ACTION: "deploy", PR_NUMBER }), /invalid PR_NUMBER/)
    }
  })

  test("rejects an umbrella-dir that escapes or is empty", () => {
    for (const INPUT_UMBRELLA_DIR of ["..", "a/../b", "./x", "a//b", "///"]) {
      assert.throws(() => resolveConfig({ ...base(), INPUT_UMBRELLA_DIR }), /invalid umbrella-dir/)
    }
  })

  test("deploy needs an existing source-dir", () => {
    assert.throws(() => resolveConfig({ ...base(), INPUT_SOURCE_DIR: "" }), /source-dir "" does not exist/)
    assert.throws(() => resolveConfig({ ...base(), INPUT_SOURCE_DIR: join(root, "missing") }), /does not exist/)
  })
})

describe("deployOrRemove", () => {
  test("deploys into the PR folder and keeps the rest of the branch", async () => {
    const { origin, checkout } = setupRepo()
    const result = await deployOrRemove(cfgFor(), { cwd: checkout })
    assert.equal(result.changed, true)
    assert.equal(result.attempts, 1)
    assert.match(result.message, /^Deploy preview for PR #1 from 0123456/)
    assert.deepEqual(filesOn(origin), [".nojekyll", "index.html", "pr-preview/pr-1/assets/app.js", "pr-preview/pr-1/index.html"])
    assert.equal(git(["log", "-1", "--format=%an", "gh-pages"], origin), "github-actions[bot]")
    // The temporary worktree is cleaned up.
    assert.equal(git(["worktree", "list"], checkout).split("\n").length, 1)
  })

  test("marks every preview page noindex, and leaves other files alone", async () => {
    const { origin, checkout } = setupRepo()
    const site = makeSite('<!doctype html><html><head><title>x</title></head><body>hi</body></html>\n')
    mkdirSync(join(site, "guide"))
    writeFileSync(join(site, "guide", "index.html"), '<html><head><meta name="robots" content="index, follow"></head></html>\n')
    await deployOrRemove(cfgFor({ sourceDir: site }), { cwd: checkout })
    assert.equal(
      git(["show", "gh-pages:pr-preview/pr-1/index.html"], origin),
      `<!doctype html><html><head>${NOINDEX}<title>x</title></head><body>hi</body></html>`,
    )
    assert.equal(git(["show", "gh-pages:pr-preview/pr-1/guide/index.html"], origin), `<html><head>${NOINDEX}</head></html>`)
    assert.equal(git(["show", "gh-pages:pr-preview/pr-1/assets/app.js"], origin), "console.log('hi')")
    // The source build is left as it was.
    assert.match(readFileSync(join(site, "guide", "index.html"), "utf8"), /index, follow/)
  })

  test("noindex: false deploys the preview pages unchanged", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor({ noindex: false }), { cwd: checkout })
    assert.equal(git(["show", "gh-pages:pr-preview/pr-1/index.html"], origin), "<h1>preview</h1>")
  })

  test("publish never adds noindex to the main site", async () => {
    const { origin, checkout } = setupRepo()
    const site = makeSite("<html><head></head></html>\n")
    const publish = { ...cfgFor({ sourceDir: site }), action: "publish", dir: ".", pr: null }
    await deployOrRemove(publish, { cwd: checkout })
    assert.equal(git(["show", "gh-pages:index.html"], origin), "<html><head></head></html>")
  })

  test("adds .nojekyll once, and keeps one the branch already has", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor(), { cwd: checkout })
    const first = git(["log", "-1", "--format=%H", "gh-pages", "--", ".nojekyll"], origin)
    assert.match(first, /^[0-9a-f]{40}$/)
    await deployOrRemove(cfgFor({ pr: 2, dir: "pr-preview/pr-2" }), { cwd: checkout })
    assert.equal(git(["log", "-1", "--format=%H", "gh-pages", "--", ".nojekyll"], origin), first)
    assert.equal(git(["log", "--format=%H", "gh-pages", "--", ".nojekyll"], origin).split("\n").length, 1)
  })

  test("a redeploy replaces stale files, and an identical redeploy is a no-op", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor(), { cwd: checkout })

    const site = scratch("site2")
    writeFileSync(join(site, "index.html"), "<h1>v2</h1>\n")
    const second = await deployOrRemove(cfgFor({ sourceDir: site }), { cwd: checkout })
    assert.equal(second.changed, true)
    assert.deepEqual(filesOn(origin), [".nojekyll", "index.html", "pr-preview/pr-1/index.html"])

    const third = await deployOrRemove(cfgFor({ sourceDir: site }), { cwd: checkout })
    assert.equal(third.changed, false)
    assert.match(third.message, /already up to date/)
  })

  test("publish replaces the site but keeps PR previews and CNAME", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor(), { cwd: checkout })

    // A custom domain and a stale page from an older build of the site.
    const other = scratch("other")
    git(["clone", "--quiet", "--branch", "gh-pages", origin, other])
    writeFileSync(join(other, "CNAME"), "docs.example.com\n")
    writeFileSync(join(other, "old.html"), "<h1>old</h1>\n")
    git(["add", "."], other)
    git([...gitUser, "commit", "--quiet", "-m", "domain"], other)
    git(["push", "--quiet", "origin", "gh-pages"], other)

    const site = scratch("main-site")
    writeFileSync(join(site, "index.html"), "<h1>main v2</h1>\n")
    const publish = { ...cfgFor({ sourceDir: site }), action: "publish", dir: ".", pr: null, sha: "feedfacefeedface" }
    const result = await deployOrRemove(publish, { cwd: checkout })
    assert.equal(result.changed, true)
    assert.equal(result.message, "Publish site from feedfac")
    assert.deepEqual(filesOn(origin), [".nojekyll", "CNAME", "index.html", "pr-preview/pr-1/assets/app.js", "pr-preview/pr-1/index.html"])
    assert.equal(git(["show", "gh-pages:index.html"], origin), "<h1>main v2</h1>")

    const again = await deployOrRemove(publish, { cwd: checkout })
    assert.equal(again.changed, false)
    assert.equal(again.message, "The site is already up to date on gh-pages")
  })

  test("remove deletes only this PR's folder", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor({ pr: 1, dir: "pr-preview/pr-1" }), { cwd: checkout })
    await deployOrRemove(cfgFor({ pr: 2, dir: "pr-preview/pr-2" }), { cwd: checkout })

    const result = await deployOrRemove(cfgFor({ action: "remove", pr: 1, dir: "pr-preview/pr-1" }), { cwd: checkout })
    assert.equal(result.changed, true)
    assert.equal(result.message, "Remove preview for PR #1")
    assert.deepEqual(filesOn(origin), [".nojekyll", "index.html", "pr-preview/pr-2/assets/app.js", "pr-preview/pr-2/index.html"])
  })

  test("creates the preview branch when it does not exist yet", async () => {
    const { origin, checkout } = setupRepo({ withPagesBranch: false })
    const result = await deployOrRemove(cfgFor(), { cwd: checkout })
    assert.equal(result.changed, true)
    assert.deepEqual(filesOn(origin), [".nojekyll", "pr-preview/pr-1/assets/app.js", "pr-preview/pr-1/index.html"])
    // Only main and gh-pages exist locally; the temporary orphan branch is gone.
    assert.deepEqual(git(["branch", "--format=%(refname:short)"], checkout).split("\n"), ["main"])
  })

  test("remove on a missing preview branch does nothing", async () => {
    const { checkout } = setupRepo({ withPagesBranch: false })
    const result = await deployOrRemove(cfgFor({ action: "remove" }), { cwd: checkout })
    assert.equal(result.changed, false)
    assert.match(result.message, /does not exist/)
  })

  test("rebases and retries when another push lands first", async () => {
    const { origin, checkout } = setupRepo()

    // Another workflow run, deploying PR 2 from its own checkout.
    const other = scratch("other")
    git(["clone", "--quiet", "--branch", "gh-pages", origin, other])
    mkdirSync(join(other, "pr-preview", "pr-2"), { recursive: true })
    writeFileSync(join(other, "pr-preview", "pr-2", "index.html"), "<h1>pr 2</h1>\n")
    git(["add", "."], other)
    git([...gitUser, "commit", "--quiet", "-m", "Deploy preview for PR #2"], other)

    // The pre-push hook fires after our fetch and commit, right before our push:
    // the other run pushes first, so our first push is rejected as stale.
    const marker = join(root, `raced-${++counter}`)
    const hook = join(checkout, ".git", "hooks", "pre-push")
    writeFileSync(hook, `#!/bin/sh\nif [ ! -e "${marker}" ]; then\n  touch "${marker}"\n  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR\n  git -C "${other}" push --quiet origin gh-pages >&2\nfi\nexit 0\n`)
    chmodSync(hook, 0o755)

    const delays = []
    const result = await deployOrRemove(cfgFor(), {
      cwd: checkout,
      retryDelayMs: n => {
        delays.push(n)
        return 0
      },
    })

    assert.ok(existsSync(marker), "the race was triggered")
    assert.deepEqual(delays, [1])
    assert.equal(result.changed, true)
    assert.equal(result.attempts, 2)
    assert.deepEqual(filesOn(origin), [
      ".nojekyll",
      "index.html",
      "pr-preview/pr-1/assets/app.js",
      "pr-preview/pr-1/index.html",
      "pr-preview/pr-2/index.html",
    ])
    // History stays linear: our commit sits on top of the other run's.
    assert.deepEqual(git(["log", "--format=%s", "gh-pages"], origin).split("\n"), [
      "Deploy preview for PR #1 from 0123456",
      "Deploy preview for PR #2",
      "pages",
    ])
  })

  test("gives up after maxAttempts", async () => {
    const { checkout } = setupRepo()
    const hook = join(checkout, ".git", "hooks", "pre-push")
    writeFileSync(hook, "#!/bin/sh\nexit 1\n")
    chmodSync(hook, 0o755)
    await assert.rejects(
      deployOrRemove(cfgFor(), { cwd: checkout, maxAttempts: 3, retryDelayMs: () => 0 }),
      /push to gh-pages failed after 3 attempts/,
    )
    assert.equal(git(["worktree", "list"], checkout).split("\n").length, 1)
  })

  test("parallel runs for different PRs all land", async () => {
    const { origin } = setupRepo()
    const prs = [11, 12, 13, 14, 15, 16]
    const jobs = prs.map(pr => {
      const checkout = scratch(`checkout-${pr}`)
      git(["clone", "--quiet", origin, checkout])
      const cfg = cfgFor({ pr, dir: `pr-preview/pr-${pr}`, sourceDir: makeSite(`<h1>${pr}</h1>\n`) })
      const worker = new Worker(WORKER_URL, { workerData: { cfg, cwd: checkout } })
      return new Promise((resolvePromise, reject) => {
        worker.once("message", resolvePromise)
        worker.once("error", reject)
      })
    })

    const results = await Promise.all(jobs)
    assert.ok(results.every(r => r.changed))
    const files = filesOn(origin)
    for (const pr of prs) {
      assert.ok(files.includes(`pr-preview/pr-${pr}/index.html`), `PR ${pr} is on gh-pages`)
      assert.equal(git(["show", `gh-pages:pr-preview/pr-${pr}/index.html`], origin), `${NOINDEX}<h1>${pr}</h1>`)
    }
    assert.equal(git(["rev-list", "--count", "gh-pages"], origin), String(prs.length + 1))
  })
})

const apiCfg = (overrides = {}) => ({
  action: "deploy",
  pr: 5,
  sha: "0123456789abcdef0123456789abcdef01234567",
  umbrella: "pr-preview",
  url: "https://acme.github.io/docs/pr-preview/pr-5/",
  owner: "acme",
  repo: "docs",
  repoUrl: "https://github.com/acme/docs",
  runUrl: "https://github.com/acme/docs/actions/runs/77",
  environment: "pr-preview/pr-5",
  token: "test-token",
  apiUrl: "https://api.github.com",
  ...overrides,
})

// Answers each request from a queue of [status, json, headers] and records the calls.
const mockFetch = responses => {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET", headers: init.headers, body: init.body && JSON.parse(init.body) })
    const next = responses.shift()
    if (!next) throw new Error(`unexpected request: ${init.method || "GET"} ${url}`)
    const [status, json, headers = {}] = next
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => json,
      text: async () => JSON.stringify(json),
      headers: { get: name => headers[name.toLowerCase()] ?? null },
    }
  }
  return { calls, fetchImpl }
}

const NOW = new Date("2026-12-01T09:05:00Z")
const MARKER = "<!-- pr-preview:pr-preview -->"
const HEADER = `${MARKER}\nThe latest preview of the docs in this pull request.\n\n| Deployment | Preview | Updated (UTC) |\n| :--- | :--- | :--- |\n`
const COMMIT = "[`0123456`](https://github.com/acme/docs/commit/0123456789abcdef0123456789abcdef01234567)"
const RUN = "https://github.com/acme/docs/actions/runs/77"

describe("commentBody", () => {
  test("formats the time like Dec 1, 2026 9:05am in UTC", () => {
    assert.equal(formatStamp(new Date("2026-12-01T09:05:00Z")), "Dec 1, 2026 9:05am")
    assert.equal(formatStamp(new Date("2026-04-11T00:07:00Z")), "Apr 11, 2026 12:07am")
    assert.equal(formatStamp(new Date("2026-07-04T12:30:00Z")), "Jul 4, 2026 12:30pm")
    assert.equal(formatStamp(new Date("2026-01-31T23:59:00Z")), "Jan 31, 2026 11:59pm")
  })

  test("building: status links to the run, no preview yet", () => {
    assert.equal(commentBody(apiCfg(), "building", NOW), `${HEADER}| 🟡 [Building](${RUN}) | – | Dec 1, 2026 9:05am |`)
  })

  test("ready: preview link and the commit it was built from", () => {
    assert.equal(
      commentBody(apiCfg(), "ready", NOW),
      `${HEADER}| 🟢 [Ready](${RUN}) | [Preview](https://acme.github.io/docs/pr-preview/pr-5/) | Dec 1, 2026 9:05am |\n\nBuilt from ${COMMIT}.`,
    )
  })

  test("failed: points at the commit and the run", () => {
    assert.equal(
      commentBody(apiCfg(), "failed", NOW),
      `${HEADER}| 🔴 [Failed](${RUN}) | – | Dec 1, 2026 9:05am |\n\nThe build for ${COMMIT} failed. Open the run for the logs.`,
    )
  })

  test("removed: no links", () => {
    assert.equal(
      commentBody(apiCfg({ action: "remove" }), "removed", NOW),
      `${HEADER}| ⚪ Removed | – | Dec 1, 2026 9:05am |\n\nThe preview was removed because this pull request was closed.`,
    )
  })

  test("rejects an unknown state", () => {
    assert.throws(() => commentBody(apiCfg(), "shipping", NOW), /unknown comment state/)
  })
})

describe("upsertComment", () => {
  test("creates a comment when none exists", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 1, body: "looks good" }]],
      [201, { id: 99 }],
    ])
    const result = await upsertComment(apiCfg(), { fetchImpl, now: NOW })
    assert.deepEqual(result, { action: "created", id: 99 })
    assert.equal(calls[0].url, "https://api.github.com/repos/acme/docs/issues/5/comments?per_page=100")
    assert.equal(calls[0].headers.Authorization, "Bearer test-token")
    assert.equal(calls[1].method, "POST")
    assert.equal(calls[1].url, "https://api.github.com/repos/acme/docs/issues/5/comments")
    assert.equal(calls[1].body.body, commentBody(apiCfg(), "ready", NOW))
  })

  test("follows pagination and edits a comment left by an earlier version in place", async () => {
    const next = "https://api.github.com/repositories/1/issues/5/comments?per_page=100&page=2"
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 1, body: "first" }], { link: `<${next}>; rel="next", <${next}>; rel="last"` }],
      [200, [{ id: 2, body: null }, { id: 3, body: `${MARKER}\n**Preview:** https://acme.github.io/docs/pr-preview/pr-5/` }]],
      [200, { id: 3 }],
    ])
    const result = await upsertComment(apiCfg(), { fetchImpl, now: NOW, state: "building" })
    assert.deepEqual(result, { action: "updated", id: 3 })
    assert.equal(calls[1].url, next)
    assert.equal(calls[2].method, "PATCH")
    assert.equal(calls[2].url, "https://api.github.com/repos/acme/docs/issues/comments/3")
    assert.match(calls[2].body.body, /🟡 \[Building\]/)
  })

  test("marks the comment removed when the PR closes", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 3, body: `${MARKER}\nold` }]],
      [200, { id: 3 }],
    ])
    const result = await upsertComment(apiCfg({ action: "remove" }), { fetchImpl, now: NOW })
    assert.deepEqual(result, { action: "updated", id: 3 })
    assert.match(calls[1].body.body, /⚪ Removed/)
  })

  test("does not create a comment just to say it was removed", async () => {
    const { calls, fetchImpl } = mockFetch([[200, []]])
    const result = await upsertComment(apiCfg({ action: "remove" }), { fetchImpl, now: NOW })
    assert.deepEqual(result, { action: "skipped" })
    assert.equal(calls.length, 1)
  })

  test("ignores sticky comments for a different umbrella-dir", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 8, body: "<!-- pr-preview:other -->\nold" }]],
      [201, { id: 9 }],
    ])
    const result = await upsertComment(apiCfg(), { fetchImpl, now: NOW })
    assert.deepEqual(result, { action: "created", id: 9 })
    assert.equal(calls[1].method, "POST")
  })

  test("surfaces API errors", async () => {
    const { fetchImpl } = mockFetch([[403, { message: "Resource not accessible by integration" }]])
    await assert.rejects(upsertComment(apiCfg(), { fetchImpl, now: NOW }), /list comments failed \(403\)/)
  })
})

describe("deployments", () => {
  test("creates a per-PR transient deployment that does not wait on checks", async () => {
    const { calls, fetchImpl } = mockFetch([[201, { id: 501 }]])
    const id = await createDeployment(apiCfg(), { fetchImpl })
    assert.equal(id, 501)
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.github.com/repos/acme/docs/deployments")
    assert.deepEqual(calls[0].body, {
      ref: "0123456789abcdef0123456789abcdef01234567",
      environment: "pr-preview/pr-5",
      description: "Docs preview for PR #5",
      auto_merge: false,
      required_contexts: [],
      transient_environment: true,
      production_environment: false,
    })
  })

  test("a success status carries the preview URL and the run log", async () => {
    const { calls, fetchImpl } = mockFetch([[201, {}]])
    await setDeploymentStatus(apiCfg(), 501, "success", { fetchImpl })
    assert.equal(calls[0].url, "https://api.github.com/repos/acme/docs/deployments/501/statuses")
    assert.deepEqual(calls[0].body, { state: "success", log_url: RUN, environment_url: "https://acme.github.io/docs/pr-preview/pr-5/" })
  })

  test("other statuses do not point at a preview URL", async () => {
    const { calls, fetchImpl } = mockFetch([[201, {}]])
    await setDeploymentStatus(apiCfg(), 501, "failure", { fetchImpl })
    assert.deepEqual(calls[0].body, { state: "failure", log_url: RUN })
  })

  test("closing the PR marks every deployment in its environment inactive", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 501 }, { id: 502 }]],
      [201, {}],
      [201, {}],
    ])
    const count = await deactivateDeployments(apiCfg({ action: "remove" }), { fetchImpl })
    assert.equal(count, 2)
    assert.equal(calls[0].url, "https://api.github.com/repos/acme/docs/deployments?environment=pr-preview%2Fpr-5&per_page=100")
    assert.deepEqual(calls.slice(1).map(c => [c.url, c.body.state]), [
      ["https://api.github.com/repos/acme/docs/deployments/501/statuses", "inactive"],
      ["https://api.github.com/repos/acme/docs/deployments/502/statuses", "inactive"],
    ])
  })
})

describe("run", () => {
  const runEnv = overrides => ({
    PR_NUMBER: "5",
    PR_HEAD_SHA: "0123456789abcdef0123456789abcdef01234567",
    GITHUB_REPOSITORY: "acme/docs",
    GITHUB_RUN_ID: "77",
    GITHUB_TOKEN: "test-token",
    ...overrides,
  })
  const outputs = () => {
    const file = join(scratch("out"), "github_output")
    writeFileSync(file, "")
    return { file, read: () => readFileSync(file, "utf8") }
  }

  test("start posts Building, opens an in-progress deployment and outputs its id", async () => {
    const out = outputs()
    const { calls, fetchImpl } = mockFetch([
      [200, []],
      [201, { id: 10 }],
      [201, { id: 501 }],
      [201, {}],
    ])
    await run(runEnv({ GITHUB_OUTPUT: out.file }), ["start"], { fetchImpl })
    assert.match(calls[1].body.body, /🟡 \[Building\]\(https:\/\/github\.com\/acme\/docs\/actions\/runs\/77\)/)
    assert.equal(calls[2].url, "https://api.github.com/repos/acme/docs/deployments")
    assert.equal(calls[3].body.state, "in_progress")
    assert.equal(out.read(), "deployment-id=501\n")
  })

  test("a 403 on deployments logs a clear warning and does not fail the run", async () => {
    const out = outputs()
    const logs = []
    const { fetchImpl } = mockFetch([
      [200, []],
      [201, { id: 10 }],
      [403, { message: "Resource not accessible by integration" }],
    ])
    await run(runEnv({ GITHUB_OUTPUT: out.file }), ["start"], { fetchImpl, log: line => logs.push(line) })
    assert.equal(out.read(), "")
    assert.equal(logs.length, 1)
    assert.match(logs[0], /^::warning::pr-preview: could not create a deployment: create deployment failed \(403\)/)
    assert.match(logs[0], /deployments: write/)
    assert.match(logs[0], /deployment: false/)
  })

  test("deployment: false skips the Deployments API", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, []],
      [201, { id: 10 }],
    ])
    await run(runEnv({ INPUT_DEPLOYMENT: "false" }), ["start"], { fetchImpl })
    assert.equal(calls.length, 2)
  })

  test("failed flips the comment to Failed and the deployment to failure", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 10, body: `${MARKER}\nbuilding` }]],
      [200, { id: 10 }],
      [201, {}],
    ])
    await run(runEnv({ DEPLOYMENT_ID: "501" }), ["failed"], { fetchImpl })
    assert.match(calls[1].body.body, /🔴 \[Failed\]/)
    assert.equal(calls[2].url, "https://api.github.com/repos/acme/docs/deployments/501/statuses")
    assert.equal(calls[2].body.state, "failure")
  })

  test("publish deploys, flips the comment to Ready and the deployment to success", async () => {
    const { origin, checkout } = setupRepo()
    const out = outputs()
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 10, body: `${MARKER}\nbuilding` }]],
      [200, { id: 10 }],
      [201, {}],
    ])
    await run(
      runEnv({ INPUT_SOURCE_DIR: makeSite(), DEPLOYMENT_ID: "501", GITHUB_OUTPUT: out.file }),
      [],
      { fetchImpl, cwd: checkout, log: () => {} },
    )
    assert.ok(filesOn(origin).includes("pr-preview/pr-5/index.html"))
    assert.equal(out.read(), "deployment-action=deploy\npreview-url=https://acme.github.io/docs/pr-preview/pr-5/\n")
    assert.match(calls[1].body.body, /🟢 \[Ready\]/)
    assert.deepEqual(calls[2].body, {
      state: "success",
      log_url: "https://github.com/acme/docs/actions/runs/77",
      environment_url: "https://acme.github.io/docs/pr-preview/pr-5/",
    })
  })

  test("publish on close removes the preview and deactivates the deployment", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor({ pr: 5, dir: "pr-preview/pr-5" }), { cwd: checkout })
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 10, body: `${MARKER}\nready` }]],
      [200, { id: 10 }],
      [200, [{ id: 501 }]],
      [201, {}],
    ])
    await run(runEnv({ EVENT_ACTION: "closed" }), [], { fetchImpl, cwd: checkout, log: () => {} })
    assert.deepEqual(filesOn(origin), [".nojekyll", "index.html"])
    assert.match(calls[1].body.body, /⚪ Removed/)
    assert.equal(calls[3].body.state, "inactive")
  })

  test("publish on a push to main makes no PR comment or deployment", async () => {
    const { origin, checkout } = setupRepo()
    const out = outputs()
    const { calls, fetchImpl } = mockFetch([])
    await run(
      { GITHUB_REPOSITORY: "acme/docs", GITHUB_SHA: "feedfacefeedface", INPUT_SOURCE_DIR: makeSite(), GITHUB_OUTPUT: out.file },
      [],
      { fetchImpl, cwd: checkout, log: () => {} },
    )
    assert.equal(calls.length, 0)
    assert.equal(out.read(), "deployment-action=publish\npreview-url=https://acme.github.io/docs/\n")
    assert.deepEqual(filesOn(origin), [".nojekyll", "assets/app.js", "index.html"])
  })

  test("rejects an unknown command", async () => {
    await assert.rejects(run(runEnv(), ["deploy-now"]), /unknown command "deploy-now"/)
  })
})

test("README usage stays in sync with action.yml inputs", () => {
  const action = readFileSync(new URL("../action.yml", import.meta.url), "utf8")
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
  const inputs = [...action.matchAll(/^  ([a-z-]+):\n    description:/gm)].map(m => m[1])
  assert.ok(inputs.length >= 6)
  for (const input of inputs) assert.ok(readme.includes(`\`${input}\``), `README documents ${input}`)
})

test("README has the same agent setup prompt as the docs", () => {
  const prompt = readFileSync(new URL("../docs/agent-setup-prompt.md", import.meta.url), "utf8").trimEnd()
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
  assert.ok(readme.includes("```text\n" + prompt + "\n```"), "README prompt matches docs/agent-setup-prompt.md")
})
