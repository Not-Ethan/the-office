// Normalize raw Claude Code hook payloads into the office's internal event shape.
// The server adds `id` and `ts`; the `text` field on turn_end is supplied by the
// Stop→transcript bridge (Plan 3) or by the mock feeder.

export const EVENT_KINDS = [
  'session_start', 'prompt', 'tool_start', 'tool_end',
  'subagent_start', 'subagent_stop', 'turn_end',
];

export function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const agent = raw.agent_id || null;
  switch (raw.hook_event_name) {
    case 'SessionStart':
      return { kind: 'session_start', actor: 'claude', tool: null, text: null };
    case 'UserPromptSubmit':
      return { kind: 'prompt', actor: 'claude', tool: null, text: raw.prompt ?? null };
    case 'PreToolUse':
      return { kind: 'tool_start', actor: agent || 'claude', tool: raw.tool_name ?? null, text: null };
    case 'PostToolUse':
      return { kind: 'tool_end', actor: agent || 'claude', tool: raw.tool_name ?? null, text: null };
    case 'SubagentStart':
      return agent ? { kind: 'subagent_start', actor: agent, tool: null, text: raw.agent_type ?? null } : null;
    case 'SubagentStop':
      return agent ? { kind: 'subagent_stop', actor: agent, tool: null, text: null } : null;
    case 'Stop':
      return { kind: 'turn_end', actor: 'claude', tool: null, text: raw.reply ?? null };
    default:
      return null;
  }
}
