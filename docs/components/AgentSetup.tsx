'use client'

import { useState } from 'react'
import prompt from '../agent-setup-prompt.md?raw'
import './AgentSetup.css'
import { agentMarks } from './agentMarks'

const COPIED_MS = 2000

const AgentMarks = () => (
  <span className="agent-setup-marks" aria-hidden="true">
    {agentMarks.map(mark => (
      <span key={mark.name} className="agent-setup-mark" title={mark.name}>
        <svg viewBox="0 0 24 24" width="12" height="12" fill={mark.color}>
          <path d={mark.path} fillRule={mark.evenOdd ? 'evenodd' : undefined} clipRule={mark.evenOdd ? 'evenodd' : undefined} />
        </svg>
      </span>
    ))}
  </span>
)

const CopyIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <rect x="8" y="8" width="13" height="13" rx="2" />
    <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
  </svg>
)

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
)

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
    <button
      type="button"
      className="agent-setup"
      onClick={copy}
      title="Copy a setup prompt for Claude Code, Cursor, Codex or another coding agent"
    >
      <AgentMarks />
      <span>Set up with your agent</span>
      <span className="agent-setup-state" aria-live="polite">
        {copied ? <CheckIcon /> : <CopyIcon />}
        <span className="agent-setup-sr">{copied ? 'Prompt copied' : 'Copy prompt'}</span>
      </span>
    </button>
  )
}
