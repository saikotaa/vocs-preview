#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const BOT_NAME = "github-actions[bot]"
const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com"

const sleep = ms => new Promise(r => setTimeout(r, ms))
const git = (args, cwd) => execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim()

const remoteBranchExists = (branch, cwd) => {
  try {
    git(["ls-remote", "--exit-code", "--heads", "origin", branch], cwd)
    return true
  } catch (err) {
    if (err.status === 2) return false
    throw err
  }
}

const resolveAction = env => {
  const action = env.INPUT_ACTION || "auto"
  if (action === "auto") return env.EVENT_ACTION === "closed" ? "remove" : "deploy"
  if (action !== "deploy" && action !== "remove") {
    throw new Error(`unknown action "${action}" (want deploy, remove, or auto)`)
  }
  return action
}

const resolvePr = env => {
  const pr = Number(env.PR_NUMBER)
  if (!Number.isInteger(pr) || pr <= 0) throw new Error(`invalid PR_NUMBER: ${env.PR_NUMBER}`)
  return pr
}

const resolveUmbrella = env => {
  const umbrella = (env.INPUT_UMBRELLA_DIR || "pr-preview").replace(/^\/+|\/+$/g, "")
  if (!umbrella || umbrella.split("/").some(s => !s || s === "." || s === "..")) {
    throw new Error(`invalid umbrella-dir: "${env.INPUT_UMBRELLA_DIR}"`)
  }
  return umbrella
}

// What the composite action needs before it builds: whether this run deploys
// or removes, and the BASE_PATH the Vocs build should use.
export function resolveMode(env = process.env) {
  const action = resolveAction(env)
  const pr = resolvePr(env)
  const umbrella = resolveUmbrella(env)
  const repo = (env.GITHUB_REPOSITORY || "owner/repo").split("/")[1]
  const basePath = env.INPUT_BASE_PATH || `/${repo}/${umbrella}/pr-${pr}`
  return { action, basePath }
}

export function resolveConfig(env = process.env) {
  const action = resolveAction(env)
  const pr = resolvePr(env)
  const umbrella = resolveUmbrella(env)

  const sourceDir = env.INPUT_SOURCE_DIR ? resolve(env.INPUT_SOURCE_DIR) : ""
  if (action === "deploy" && (!sourceDir || !existsSync(sourceDir) || !statSync(sourceDir).isDirectory())) {
    throw new Error(`source-dir "${env.INPUT_SOURCE_DIR || ""}" does not exist`)
  }

  const [owner, repo] = (env.GITHUB_REPOSITORY || "owner/repo").split("/")
  const dir = `${umbrella}/pr-${pr}`
  return {
    action,
    pr,
    sourceDir,
    branch: env.INPUT_PREVIEW_BRANCH || "gh-pages",
    umbrella,
    dir,
    sha: env.PR_HEAD_SHA || git(["rev-parse", "HEAD"]),
    owner,
    repo,
    url: `https://${owner}.github.io/${repo}/${dir}/`,
    comment: env.INPUT_COMMENT !== "false",
    token: env.GITHUB_TOKEN || "",
    apiUrl: (env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, ""),
    outputFile: env.GITHUB_OUTPUT || "",
  }
}

export async function deployOrRemove(cfg, { cwd = process.cwd(), maxAttempts = 5, retryDelayMs = n => n * 2000 } = {}) {
  const work = mkdtempSync(join(tmpdir(), "pr-preview-"))
  // When the preview branch does not exist yet, build its first commit on a
  // temporary orphan branch; it is deleted again in `finally`.
  let orphan = ""
  try {
    if (remoteBranchExists(cfg.branch, cwd)) {
      git(["fetch", "--quiet", "--depth=1", "origin", cfg.branch], cwd)
      git(["worktree", "add", "--quiet", "--detach", work, "FETCH_HEAD"], cwd)
    } else {
      if (cfg.action === "remove") {
        return { changed: false, attempts: 0, message: `${cfg.branch} does not exist, nothing to remove` }
      }
      orphan = `pr-preview-tmp-${basename(work)}`
      git(["worktree", "add", "--quiet", "--detach", work], cwd)
      git(["switch", "--quiet", "--orphan", orphan], work)
    }

    const target = join(work, cfg.dir)
    rmSync(target, { recursive: true, force: true })
    if (cfg.action === "deploy") {
      mkdirSync(target, { recursive: true })
      cpSync(cfg.sourceDir, target, { recursive: true })
    }

    git(["add", "--all", "--", cfg.dir], work)
    try {
      git(["diff", "--cached", "--quiet"], work)
      return { changed: false, attempts: 0, message: `${cfg.dir} is already up to date on ${cfg.branch}` }
    } catch {
      // staged changes exist
    }

    const msg = cfg.action === "deploy"
      ? `Deploy preview for PR #${cfg.pr} from ${cfg.sha.slice(0, 7)}`
      : `Remove preview for PR #${cfg.pr}`
    git(["-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`, "commit", "--quiet", "-m", msg], work)

    let root = Boolean(orphan)
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        git(["push", "--quiet", "origin", `HEAD:refs/heads/${cfg.branch}`], work)
        return { changed: true, attempts: attempt, message: msg }
      } catch (err) {
        if (attempt === maxAttempts) throw new Error(`push to ${cfg.branch} failed after ${maxAttempts} attempts: ${err.stderr || err.message}`)
        await sleep(retryDelayMs(attempt))
        git(["fetch", "--quiet", "--depth=1", "origin", cfg.branch], work)
        git([
          "-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`,
          "rebase", "--quiet", "--onto", "FETCH_HEAD", ...(root ? ["--root"] : ["HEAD~1"]),
        ], work)
        root = false
      }
    }
  } finally {
    try { git(["worktree", "remove", "--force", work], cwd) } catch {}
    rmSync(work, { recursive: true, force: true })
    if (orphan) {
      try { git(["worktree", "prune"], cwd) } catch {}
      try { git(["branch", "-D", orphan], cwd) } catch {}
    }
  }
}

export async function upsertComment(cfg, { fetchImpl = fetch, now = new Date() } = {}) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${cfg.token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  }
  const marker = `<!-- pr-preview:${cfg.umbrella} -->`
  const stamp = now.toISOString().replace("T", " ").slice(0, 16) + " UTC"
  const body = cfg.action === "deploy"
    ? `${marker}\n**Preview:** ${cfg.url}\n\nBuilt from ${cfg.sha} at ${stamp}. It updates on every push to this PR.`
    : `${marker}\n**Preview removed** because this PR was closed (${stamp}).`

  const base = `${cfg.apiUrl}/repos/${cfg.owner}/${cfg.repo}`
  let nextUrl = `${base}/issues/${cfg.pr}/comments?per_page=100`
  let existing = null

  while (nextUrl && !existing) {
    const res = await fetchImpl(nextUrl, { headers })
    if (!res.ok) throw new Error(`list comments failed (${res.status}): ${await res.text()}`)
    const page = await res.json()
    existing = page.find(c => typeof c.body === "string" && c.body.startsWith(marker)) || null
    const link = res.headers.get("link") || ""
    nextUrl = link.match(/<([^>]+)>;\s*rel="next"/)?.[1] || null
  }

  if (existing) {
    const res = await fetchImpl(`${base}/issues/comments/${existing.id}`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    })
    if (!res.ok) throw new Error(`update comment failed (${res.status}): ${await res.text()}`)
    return { action: "updated", id: existing.id }
  }

  if (cfg.action === "deploy") {
    const res = await fetchImpl(`${base}/issues/${cfg.pr}/comments`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    })
    if (!res.ok) throw new Error(`create comment failed (${res.status}): ${await res.text()}`)
    const created = await res.json()
    return { action: "created", id: created.id }
  }

  return { action: "skipped" }
}

export async function run(env = process.env, argv = process.argv.slice(2)) {
  if (argv[0] === "mode") {
    const { action, basePath } = resolveMode(env)
    const lines = `action=${action}\nbase-path=${basePath}\n`
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, lines)
    else process.stdout.write(lines)
    return
  }
  const cfg = resolveConfig(env)
  if (cfg.outputFile) {
    appendFileSync(cfg.outputFile, `deployment-action=${cfg.action}\npreview-url=${cfg.url}\n`)
  }
  const result = await deployOrRemove(cfg)
  console.log(`pr-preview: ${result.message}`)
  if (cfg.comment) await upsertComment(cfg)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run().catch(err => {
    console.error(`pr-preview: ${err.message}`)
    process.exit(1)
  })
}
