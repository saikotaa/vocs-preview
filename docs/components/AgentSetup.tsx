'use client'

import { useState } from 'react'
import prompt from '../agent-setup-prompt.md?raw'
import './AgentSetup.css'

const COPIED_MS = 2000

export const AgentSetup = () => {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      setTimeout(() => setCopied(false), COPIED_MS)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="agent-setup">
      <div className="agent-setup-row">
        <div>
          <strong>Set up with an agent</strong>
          <p>Copy a prompt for Claude Code, Cursor, Codex or another coding agent. Run it in your repository to add both workflows and the base path.</p>
        </div>
        <button type="button" onClick={copy} aria-live="polite">
          {copied ? 'Copied' : 'Copy prompt'}
        </button>
      </div>
      <details>
        <summary>Show the prompt</summary>
        <pre>{prompt}</pre>
      </details>
    </div>
  )
}
