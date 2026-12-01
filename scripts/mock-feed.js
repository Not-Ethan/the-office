// Drives a running server (default http://localhost:4319) with a scripted session.
// Usage: npm run serve   (in one terminal)
//        npm run mock    (in another)

const BASE = process.env.OFFICE_URL || 'http://localhost:4319';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function hook(body) {
  await fetch(`${BASE}/hook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const script = [
  [0,    { hook_event_name: 'SessionStart' }],
  [400,  { hook_event_name: 'UserPromptSubmit', prompt: 'Find all the TODOs and summarize them' }],
  [600,  { hook_event_name: 'PreToolUse', tool_name: 'Read' }],
  [900,  { hook_event_name: 'PostToolUse', tool_name: 'Read' }],
  [400,  { hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' }],
  [300,  { hook_event_name: 'SubagentStart', agent_id: 'a2', agent_type: 'Explore' }],
  [500,  { hook_event_name: 'PreToolUse', tool_name: 'Grep', agent_id: 'a1' }],
  [400,  { hook_event_name: 'PreToolUse', tool_name: 'Glob', agent_id: 'a2' }],
  [900,  { hook_event_name: 'PostToolUse', tool_name: 'Grep', agent_id: 'a1' }],
  [300,  { hook_event_name: 'SubagentStop', agent_id: 'a1' }],
  [800,  { hook_event_name: 'PostToolUse', tool_name: 'Glob', agent_id: 'a2' }],
  [300,  { hook_event_name: 'SubagentStop', agent_id: 'a2' }],
  [500,  { hook_event_name: 'Stop', reply: 'Found 12 TODOs across 5 files; summary attached.' }],
];

for (const [delay, body] of script) {
  await sleep(delay);
  await hook(body);
  console.log(`→ ${body.hook_event_name}${body.agent_id ? ' (' + body.agent_id + ')' : ''}`);
}
console.log('mock session complete');
