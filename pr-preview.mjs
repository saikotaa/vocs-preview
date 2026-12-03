#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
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

// deploy and remove manage one PR's preview; publish replaces the main site
// at the root of the branch (auto picks it when there is no pull request,
// such as on a push to main).
const resolveAction = env => {
  const action = env.INPUT_ACTION || "auto"
  if (action === "auto") {
    if (!env.PR_NUMBER) return "publish"
    return env.EVENT_ACTION === "closed" ? "remove" : "deploy"
  }
  if (action !== "deploy" && action !== "remove" && action !== "publish") {
    throw new Error(`unknown action "${action}" (want deploy, remove, publish, or auto)`)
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

const NOINDEX = '<meta name="robots" content="noindex">'

// Previews are copies of pages that are still in review, served next to the
// real site. Without this, search engines and AI crawlers can index them as
// duplicates of the published docs. GitHub Pages can't send an X-Robots-Tag
// header, so the tag goes into each page. An existing robots tag (Vocs adds
// "index, follow" to production builds) is replaced rather than contradicted.
export function addNoindex(html) {
  if (/<meta\s[^>]*name\s*=\s*["']?robots["'\s>\/]/i.test(html)) {
    return html.replace(/<meta\s[^>]*name\s*=\s*["']?robots["'\s>\/][^>]*>/gi, NOINDEX)
  }
  for (const tag of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i, /<!doctype[^>]*>/i]) {
    const match = html.match(tag)
    if (match) {
      const at = match.index + match[0].length
      return html.slice(0, at) + NOINDEX + html.slice(at)
    }
  }
  return NOINDEX + html
}

// Adds the noindex tag to every HTML page under dir.
export function markNoindex(dir) {
  let count = 0
  for (const name of readdirSync(dir, { recursive: true })) {
    const file = join(dir, String(name))
    if (!/\.html?$/i.test(file) || !statSync(file).isFile()) continue
    const html = readFileSync(file, "utf8")
    const marked = addNoindex(html)
    if (marked !== html) writeFileSync(file, marked)
    count++
  }
  return count
}

// What the composite action needs before it builds: whether this run deploys
// or removes, and the BASE_PATH the Vocs build should use.
export function resolveMode(env = process.env) {
  const action = resolveAction(env)
  const umbrella = resolveUmbrella(env)
  const repo = (env.GITHUB_REPOSITORY || "owner/repo").split("/")[1]
  if (action === "publish") return { action, basePath: env.INPUT_BASE_PATH || `/${repo}` }
  const pr = resolvePr(env)
  const basePath = env.INPUT_BASE_PATH || `/${repo}/${umbrella}/pr-${pr}`
  return { action, basePath }
}

export function resolveConfig(env = process.env, { requireSource = true } = {}) {
  const action = resolveAction(env)
  const pr = action === "publish" ? null : resolvePr(env)
  const umbrella = resolveUmbrella(env)

  const sourceDir = env.INPUT_SOURCE_DIR ? resolve(env.INPUT_SOURCE_DIR) : ""
  if (requireSource && action !== "remove" && (!sourceDir || !existsSync(sourceDir) || !statSync(sourceDir).isDirectory())) {
    throw new Error(`source-dir "${env.INPUT_SOURCE_DIR || ""}" does not exist`)
  }

  const [owner, repo] = (env.GITHUB_REPOSITORY || "owner/repo").split("/")
  const dir = action === "publish" ? "." : `${umbrella}/pr-${pr}`
  const siteUrl = `https://${owner}.github.io/${repo}/`
  const serverUrl = (env.GITHUB_SERVER_URL || "https://github.com").replace(/\/+$/, "")
  const repoUrl = `${serverUrl}/${owner}/${repo}`
  return {
    action,
    pr,
    sourceDir,
    branch: env.INPUT_PREVIEW_BRANCH || "gh-pages",
    umbrella,
    dir,
    sha: env.PR_HEAD_SHA || env.GITHUB_SHA || git(["rev-parse", "HEAD"]),
    owner,
    repo,
    url: action === "publish" ? siteUrl : `${siteUrl}${dir}/`,
    comment: env.INPUT_COMMENT !== "false",
    deployment: env.INPUT_DEPLOYMENT !== "false",
    noindex: env.INPUT_NOINDEX !== "false",
    deploymentId: env.DEPLOYMENT_ID || "",
    environment: dir,
    repoUrl,
    runUrl: env.GITHUB_RUN_ID ? `${repoUrl}/actions/runs/${env.GITHUB_RUN_ID}` : `${repoUrl}/actions`,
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

    if (cfg.action === "publish") {
      // Replace the whole site, but keep the PR previews and a custom domain.
      const keep = new Set([".git", cfg.umbrella.split("/")[0], "CNAME"])
      for (const name of readdirSync(work)) {
        if (!keep.has(name)) rmSync(join(work, name), { recursive: true, force: true })
      }
      cpSync(cfg.sourceDir, work, { recursive: true })
    } else {
      const target = join(work, cfg.dir)
      rmSync(target, { recursive: true, force: true })
      if (cfg.action === "deploy") {
        mkdirSync(target, { recursive: true })
        cpSync(cfg.sourceDir, target, { recursive: true })
        if (cfg.noindex) markNoindex(target)
      }
    }

    git(["add", "--all", "--", cfg.dir], work)
    // GitHub Pages runs Jekyll unless the branch has .nojekyll, and Jekyll
    // drops files that start with "_", which static site builds often use.
    if (cfg.action !== "remove" && !existsSync(join(work, ".nojekyll"))) {
      writeFileSync(join(work, ".nojekyll"), "")
      git(["add", "--", ".nojekyll"], work)
    }
    try {
      git(["diff", "--cached", "--quiet"], work)
      return { changed: false, attempts: 0, message: `${cfg.action === "publish" ? "The site" : cfg.dir} is already up to date on ${cfg.branch}` }
    } catch {
      // staged changes exist
    }

    const messages = {
      deploy: `Deploy preview for PR #${cfg.pr} from ${cfg.sha.slice(0, 7)}`,
      remove: `Remove preview for PR #${cfg.pr}`,
      publish: `Publish site from ${cfg.sha.slice(0, 7)}`,
    }
    const msg = messages[cfg.action]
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// "Dec 1, 2026 9:05am", in UTC.
export const formatStamp = date => {
  const h = date.getUTCHours()
  const hour = h % 12 || 12
  const minute = String(date.getUTCMinutes()).padStart(2, "0")
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()} ${hour}:${minute}${h < 12 ? "am" : "pm"}`
}

const COMMENT_STATES = {
  building: { status: "🟡 [Building](RUN)", preview: false },
  ready: { status: "🟢 [Ready](RUN)", preview: true },
  failed: { status: "🔴 [Failed](RUN)", preview: false },
  removed: { status: "⚪ Removed", preview: false },
}

export function commentBody(cfg, state, now = new Date()) {
  const spec = COMMENT_STATES[state]
  if (!spec) throw new Error(`unknown comment state "${state}"`)
  const commit = `[\`${cfg.sha.slice(0, 7)}\`](${cfg.repoUrl}/commit/${cfg.sha})`
  const footers = {
    building: "",
    ready: `Built from ${commit}.`,
    failed: `The build for ${commit} failed. Open the run for the logs.`,
    removed: "The preview was removed because this pull request was closed.",
  }
  const lines = [
    `<!-- pr-preview:${cfg.umbrella} -->`,
    "The latest preview of the docs in this pull request.",
    "",
    "| Deployment | Preview | Updated (UTC) |",
    "| :--- | :--- | :--- |",
    `| ${spec.status.replace("RUN", cfg.runUrl)} | ${spec.preview ? `[Preview](${cfg.url})` : "–"} | ${formatStamp(now)} |`,
  ]
  if (footers[state]) lines.push("", footers[state])
  return lines.join("\n")
}

const apiHeaders = cfg => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${cfg.token}`,
  "X-GitHub-Api-Version": "2022-11-28",
})

const apiRequest = async (cfg, fetchImpl, url, { method = "GET", body, what } = {}) => {
  const init = { method, headers: apiHeaders(cfg) }
  if (body !== undefined) {
    init.headers = { ...init.headers, "Content-Type": "application/json" }
    init.body = JSON.stringify(body)
  }
  const res = await fetchImpl(url, method === "GET" ? { headers: init.headers } : init)
  if (!res.ok) throw new Error(`${what} failed (${res.status}): ${await res.text()}`)
  return res
}

export async function upsertComment(cfg, { fetchImpl = fetch, now = new Date(), state } = {}) {
  const commentState = state || (cfg.action === "deploy" ? "ready" : "removed")
  const marker = `<!-- pr-preview:${cfg.umbrella} -->`
  const body = commentBody(cfg, commentState, now)

  const base = `${cfg.apiUrl}/repos/${cfg.owner}/${cfg.repo}`
  let nextUrl = `${base}/issues/${cfg.pr}/comments?per_page=100`
  let existing = null

  while (nextUrl && !existing) {
    const res = await apiRequest(cfg, fetchImpl, nextUrl, { what: "list comments" })
    const page = await res.json()
    existing = page.find(c => typeof c.body === "string" && c.body.startsWith(marker)) || null
    const link = res.headers.get("link") || ""
    nextUrl = link.match(/<([^>]+)>;\s*rel="next"/)?.[1] || null
  }

  if (existing) {
    await apiRequest(cfg, fetchImpl, `${base}/issues/comments/${existing.id}`, { method: "PATCH", body: { body }, what: "update comment" })
    return { action: "updated", id: existing.id }
  }

  // Never open a new comment just to say the preview is gone.
  if (commentState !== "removed") {
    const res = await apiRequest(cfg, fetchImpl, `${base}/issues/${cfg.pr}/comments`, { method: "POST", body: { body }, what: "create comment" })
    const created = await res.json()
    return { action: "created", id: created.id }
  }

  return { action: "skipped" }
}

// GitHub deployments make the PR show "This branch was successfully deployed"
// with a View deployment button. Each PR gets its own environment, because a
// new successful deployment marks older ones in the same environment inactive.
export async function createDeployment(cfg, { fetchImpl = fetch } = {}) {
  const base = `${cfg.apiUrl}/repos/${cfg.owner}/${cfg.repo}`
  const res = await apiRequest(cfg, fetchImpl, `${base}/deployments`, {
    method: "POST",
    what: "create deployment",
    body: {
      ref: cfg.sha,
      environment: cfg.environment,
      description: `Docs preview for PR #${cfg.pr}`,
      auto_merge: false,
      required_contexts: [],
      transient_environment: true,
      production_environment: false,
    },
  })
  const created = await res.json()
  return created.id
}

export async function setDeploymentStatus(cfg, id, state, { fetchImpl = fetch } = {}) {
  const base = `${cfg.apiUrl}/repos/${cfg.owner}/${cfg.repo}`
  const body = { state, log_url: cfg.runUrl }
  if (state === "success") body.environment_url = cfg.url
  await apiRequest(cfg, fetchImpl, `${base}/deployments/${id}/statuses`, { method: "POST", body, what: "set deployment status" })
}

export async function deactivateDeployments(cfg, { fetchImpl = fetch } = {}) {
  const base = `${cfg.apiUrl}/repos/${cfg.owner}/${cfg.repo}`
  const env = encodeURIComponent(cfg.environment)
  const res = await apiRequest(cfg, fetchImpl, `${base}/deployments?environment=${env}&per_page=100`, { what: "list deployments" })
  const deployments = await res.json()
  for (const { id } of deployments) {
    await setDeploymentStatus(cfg, id, "inactive", { fetchImpl })
  }
  return deployments.length
}

// A deployment that cannot be recorded (for example, the workflow lacks
// `deployments: write`) should not fail the preview itself.
const tryDeployment = async (label, fn, log) => {
  try {
    return await fn()
  } catch (err) {
    log(`::warning::pr-preview: could not ${label}: ${err.message}. Add "deployments: write" to the workflow permissions, or set deployment: false.`)
    return null
  }
}

const writeOutputs = (env, lines) => {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, lines)
  else process.stdout.write(lines)
}

export async function run(env = process.env, argv = process.argv.slice(2), { fetchImpl = fetch, cwd = process.cwd(), log = console.log } = {}) {
  const [command] = argv

  if (command === "mode") {
    const { action, basePath } = resolveMode(env)
    writeOutputs(env, `action=${action}\nbase-path=${basePath}\n`)
    return
  }

  if (command === "start") {
    const cfg = resolveConfig(env, { requireSource: false })
    if (cfg.comment) await upsertComment(cfg, { fetchImpl, state: "building" })
    if (cfg.deployment) {
      const id = await tryDeployment("create a deployment", async () => {
        const created = await createDeployment(cfg, { fetchImpl })
        await setDeploymentStatus(cfg, created, "in_progress", { fetchImpl })
        return created
      }, log)
      if (id) writeOutputs(env, `deployment-id=${id}\n`)
    }
    return
  }

  if (command === "failed") {
    const cfg = resolveConfig(env, { requireSource: false })
    if (cfg.comment) await upsertComment(cfg, { fetchImpl, state: "failed" })
    if (cfg.deployment && cfg.deploymentId) {
      await tryDeployment("mark the deployment failed", () => setDeploymentStatus(cfg, cfg.deploymentId, "failure", { fetchImpl }), log)
    }
    return
  }

  if (command) throw new Error(`unknown command "${command}" (want mode, start, failed, or none)`)

  const cfg = resolveConfig(env)
  if (cfg.outputFile) {
    appendFileSync(cfg.outputFile, `deployment-action=${cfg.action}\npreview-url=${cfg.url}\n`)
  }
  const result = await deployOrRemove(cfg, { cwd })
  log(`pr-preview: ${result.message}`)
  // The main site has no pull request to comment on, and GitHub Pages records
  // its own deployment for it.
  if (cfg.action === "publish") return
  if (cfg.comment) await upsertComment(cfg, { fetchImpl })
  if (!cfg.deployment) return
  if (cfg.action === "deploy") {
    await tryDeployment("record the deployment", async () => {
      const id = cfg.deploymentId || (await createDeployment(cfg, { fetchImpl }))
      await setDeploymentStatus(cfg, id, "success", { fetchImpl })
    }, log)
  } else {
    await tryDeployment("mark the deployment inactive", () => deactivateDeployments(cfg, { fetchImpl }), log)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run().catch(err => {
    console.error(`pr-preview: ${err.message}`)
    process.exit(1)
  })
}
