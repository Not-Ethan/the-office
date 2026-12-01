// Short canned "chatter" lines for the office, chosen by character + status + tool.
// Pure and deterministic: the same (kind,status,tool,tick) always yields the same line.

const CLAUDE = {
  running: ['thinking…', 'let me see…', 'hmm…', 'one sec…'],
  waiting: ['…', 'okay', 'right'],
  idle: ['all set', '☕', 'zzz'],
};
const AGENT_TOOL = {
  Grep: ['grep…', 'searching…'],
  Read: ['reading…', 'skimming…'],
  Glob: ['globbing…', 'listing…'],
  Bash: ['$ …', 'running…'],
  Write: ['writing…', 'saving…'],
  Edit: ['editing…', 'tweaking…'],
};
const AGENT = {
  running: ['working…', 'on it', 'hmm'],
  waiting: ['…', 'one sec'],
  idle: ['done!', '✓', 'zzz'],
};

export function ambientLine(kind, status, tool, tick) {
  let pool;
  if (kind === 'claude') pool = CLAUDE[status] || CLAUDE.idle;
  else if (status === 'running') pool = (tool && AGENT_TOOL[tool]) || AGENT.running;
  else pool = AGENT[status] || AGENT.idle;
  const i = ((tick % pool.length) + pool.length) % pool.length;
  return pool[i];
}
