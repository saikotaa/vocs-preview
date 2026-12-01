// Runs one deployOrRemove in a worker thread, so several can race for real.
import { parentPort, workerData } from "node:worker_threads"

import { deployOrRemove } from "../pr-preview.mjs"

const result = await deployOrRemove(workerData.cfg, { cwd: workerData.cwd, maxAttempts: 30, retryDelayMs: () => 0 })
parentPort.postMessage(result)
