import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, test } from "node:test"
import { Worker } from "node:worker_threads"

import { deployOrRemove, resolveConfig, resolveMode, run, upsertComment } from "../pr-preview.mjs"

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

  test("validates like resolveConfig", () => {
    assert.throws(() => resolveMode({ ...env, INPUT_ACTION: "ship" }), /unknown action/)
    assert.throws(() => resolveMode({ ...env, PR_NUMBER: "" }), /invalid PR_NUMBER/)
    assert.throws(() => resolveMode({ ...env, INPUT_UMBRELLA_DIR: "../x" }), /invalid umbrella-dir/)
  })

  test("`pr-preview.mjs mode` writes step outputs", async () => {
    const out = join(scratch("out"), "github_output")
    writeFileSync(out, "")
    await run({ ...env, EVENT_ACTION: "closed", GITHUB_OUTPUT: out }, ["mode"])
    assert.equal(readFileSync(out, "utf8"), "action=remove\nbase-path=/docs/pr-preview/pr-42\n")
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

  test("rejects an unknown action", () => {
    assert.throws(() => resolveConfig({ ...base(), INPUT_ACTION: "ship" }), /unknown action "ship"/)
  })

  test("rejects a bad PR number", () => {
    for (const PR_NUMBER of [undefined, "", "0", "-3", "1.5", "abc"]) {
      assert.throws(() => resolveConfig({ ...base(), PR_NUMBER }), /invalid PR_NUMBER/)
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
    assert.deepEqual(filesOn(origin), ["index.html", "pr-preview/pr-1/assets/app.js", "pr-preview/pr-1/index.html"])
    assert.equal(git(["log", "-1", "--format=%an", "gh-pages"], origin), "github-actions[bot]")
    // The temporary worktree is cleaned up.
    assert.equal(git(["worktree", "list"], checkout).split("\n").length, 1)
  })

  test("a redeploy replaces stale files, and an identical redeploy is a no-op", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor(), { cwd: checkout })

    const site = scratch("site2")
    writeFileSync(join(site, "index.html"), "<h1>v2</h1>\n")
    const second = await deployOrRemove(cfgFor({ sourceDir: site }), { cwd: checkout })
    assert.equal(second.changed, true)
    assert.deepEqual(filesOn(origin), ["index.html", "pr-preview/pr-1/index.html"])

    const third = await deployOrRemove(cfgFor({ sourceDir: site }), { cwd: checkout })
    assert.equal(third.changed, false)
    assert.match(third.message, /already up to date/)
  })

  test("remove deletes only this PR's folder", async () => {
    const { origin, checkout } = setupRepo()
    await deployOrRemove(cfgFor({ pr: 1, dir: "pr-preview/pr-1" }), { cwd: checkout })
    await deployOrRemove(cfgFor({ pr: 2, dir: "pr-preview/pr-2" }), { cwd: checkout })

    const result = await deployOrRemove(cfgFor({ action: "remove", pr: 1, dir: "pr-preview/pr-1" }), { cwd: checkout })
    assert.equal(result.changed, true)
    assert.equal(result.message, "Remove preview for PR #1")
    assert.deepEqual(filesOn(origin), ["index.html", "pr-preview/pr-2/assets/app.js", "pr-preview/pr-2/index.html"])
  })

  test("creates the preview branch when it does not exist yet", async () => {
    const { origin, checkout } = setupRepo({ withPagesBranch: false })
    const result = await deployOrRemove(cfgFor(), { cwd: checkout })
    assert.equal(result.changed, true)
    assert.deepEqual(filesOn(origin), ["pr-preview/pr-1/assets/app.js", "pr-preview/pr-1/index.html"])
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
      assert.equal(git(["show", `gh-pages:pr-preview/pr-${pr}/index.html`], origin), `<h1>${pr}</h1>`)
    }
    assert.equal(git(["rev-list", "--count", "gh-pages"], origin), String(prs.length + 1))
  })
})

describe("upsertComment", () => {
  const now = new Date("2026-01-02T03:04:05Z")
  const cfg = (overrides = {}) => ({
    action: "deploy",
    pr: 5,
    sha: "0123456789abcdef",
    umbrella: "pr-preview",
    url: "https://acme.github.io/docs/pr-preview/pr-5/",
    owner: "acme",
    repo: "docs",
    token: "test-token",
    apiUrl: "https://api.github.com",
    ...overrides,
  })

  // Answers each request from a queue of [status, json, headers] and records the calls.
  const mockFetch = responses => {
    const calls = []
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url, method: init.method || "GET", headers: init.headers, body: init.body && JSON.parse(init.body) })
      const [status, json, headers = {}] = responses.shift()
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

  test("creates a comment when none exists", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 1, body: "looks good" }]],
      [201, { id: 99 }],
    ])
    const result = await upsertComment(cfg(), { fetchImpl, now })
    assert.deepEqual(result, { action: "created", id: 99 })
    assert.equal(calls[0].url, "https://api.github.com/repos/acme/docs/issues/5/comments?per_page=100")
    assert.equal(calls[0].headers.Authorization, "Bearer test-token")
    assert.equal(calls[1].method, "POST")
    assert.equal(calls[1].url, "https://api.github.com/repos/acme/docs/issues/5/comments")
    assert.equal(
      calls[1].body.body,
      "<!-- pr-preview:pr-preview -->\n**Preview:** https://acme.github.io/docs/pr-preview/pr-5/\n\n" +
        "Built from 0123456789abcdef at 2026-01-02 03:04 UTC. It updates on every push to this PR.",
    )
  })

  test("follows pagination and updates the sticky comment", async () => {
    const next = "https://api.github.com/repositories/1/issues/5/comments?per_page=100&page=2"
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 1, body: "first" }], { link: `<${next}>; rel="next", <${next}>; rel="last"` }],
      [200, [{ id: 2, body: null }, { id: 3, body: "<!-- pr-preview:pr-preview -->\nold" }]],
      [200, { id: 3 }],
    ])
    const result = await upsertComment(cfg(), { fetchImpl, now })
    assert.deepEqual(result, { action: "updated", id: 3 })
    assert.equal(calls[1].url, next)
    assert.equal(calls[2].method, "PATCH")
    assert.equal(calls[2].url, "https://api.github.com/repos/acme/docs/issues/comments/3")
  })

  test("marks the comment removed when the PR closes", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 3, body: "<!-- pr-preview:pr-preview -->\nold" }]],
      [200, { id: 3 }],
    ])
    const result = await upsertComment(cfg({ action: "remove" }), { fetchImpl, now })
    assert.deepEqual(result, { action: "updated", id: 3 })
    assert.equal(calls[1].body.body, "<!-- pr-preview:pr-preview -->\n**Preview removed** because this PR was closed (2026-01-02 03:04 UTC).")
  })

  test("does not create a comment just to say it was removed", async () => {
    const { calls, fetchImpl } = mockFetch([[200, []]])
    const result = await upsertComment(cfg({ action: "remove" }), { fetchImpl, now })
    assert.deepEqual(result, { action: "skipped" })
    assert.equal(calls.length, 1)
  })

  test("ignores sticky comments for a different umbrella-dir", async () => {
    const { calls, fetchImpl } = mockFetch([
      [200, [{ id: 8, body: "<!-- pr-preview:other -->\nold" }]],
      [201, { id: 9 }],
    ])
    const result = await upsertComment(cfg(), { fetchImpl, now })
    assert.deepEqual(result, { action: "created", id: 9 })
    assert.equal(calls[1].method, "POST")
  })

  test("surfaces API errors", async () => {
    const { fetchImpl } = mockFetch([[403, { message: "Resource not accessible by integration" }]])
    await assert.rejects(upsertComment(cfg(), { fetchImpl, now }), /list comments failed \(403\)/)
  })
})

test("README usage stays in sync with action.yml inputs", () => {
  const action = readFileSync(new URL("../action.yml", import.meta.url), "utf8")
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
  const inputs = [...action.matchAll(/^  ([a-z-]+):\n    description:/gm)].map(m => m[1])
  assert.ok(inputs.length >= 6)
  for (const input of inputs) assert.ok(readme.includes(`\`${input}\``), `README documents ${input}`)
})
