# The Office — Plan 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the headless core of The Office — a local Node server that ingests Claude Code hook events, reduces them into an "office state" (Claude + subagent cubicles with status/color), streams state to clients over SSE, and exposes an inbound long-poll queue — plus a mock feeder to drive it without a real session.

**Architecture:** A single shared, pure `reduce(state, event)` function is the heart: the server runs it to maintain live state, and the future browser client will run the *same* function over the *same* event stream (so colors/ordering match deterministically). The server is dependency-free Node `http`: `POST /hook` ingests + normalizes + broadcasts, `GET /events` is SSE, `POST /say` + `GET /inbound` are the drive-channel queue. This plan is the seam below the UI (Plan 2) and below real Claude Code integration (Plan 3).

**Tech Stack:** Node.js (≥ 20; v25 present), ES modules, zero runtime dependencies. Tests use the built-in `node:test` runner + `node:assert/strict` and global `fetch`. No framework.

**Scope boundaries:** This plan covers spec §3.1 (observation ingest), §4 (event→office mapping), §5 color identity, §7 (server routes incl. the *server side* of the drive channel), and §10 spikes A & B. It does **not** cover the browser client (Plan 2), the Claude-side Office-Mode loop / plugin / Stop-transcript bridge (Plan 3). Reference spec: `docs/superpowers/specs/2026-06-13-the-office-design.md`.

**Conventions:** `package.json` sets `"type": "module"`, so all `.js` files are ESM. Run all tests with `npm test` (`node --test`). Commit after every task.

---

### Task 1: Validation spikes (Phase 0 — do these first)

These are **throwaway experiments**, not TDD. They validate the two riskiest unknowns from spec §10 before we invest in the build. Record findings in `docs/superpowers/notes/spikes.md`. They gate Plan 3 (drive channel) and the cubicle tool-fidelity, **not** this plan's core — the reducer is built to handle either outcome.

**Files:**
- Create: `docs/superpowers/notes/spikes.md`

- [ ] **Step 1: Spike A — does a backgrounded process re-invoke the session on exit?**

In a normal Claude Code session, run this as a **background** Bash command and then stop typing:

Run: `bash -c 'sleep 8; echo "exited at $(date)" > /tmp/office-spikeA.txt'` (with run-in-background enabled)

Expected to determine: after ~8s with no further user input, does the session get re-invoked / notified that the background command exited? Note the answer (YES = a background pump is viable; NO = use Foreground Office Mode). Also try a **foreground** `curl` to a slow endpoint and confirm it blocks the session until it returns.

- [ ] **Step 2: Spike B — do tool events carry `agent_id` for in-subagent calls?**

Add a temporary logging hook at **user** scope (`~/.claude/settings.json`) that appends every hook payload to a file, then run a task that spawns a subagent which uses tools:

```json
{
  "hooks": {
    "PreToolUse":     [{ "hooks": [{ "type": "command", "command": "jq -c . >> /tmp/office-hooklog.jsonl" }] }],
    "PostToolUse":    [{ "hooks": [{ "type": "command", "command": "jq -c . >> /tmp/office-hooklog.jsonl" }] }],
    "SubagentStart":  [{ "hooks": [{ "type": "command", "command": "jq -c . >> /tmp/office-hooklog.jsonl" }] }],
    "SubagentStop":   [{ "hooks": [{ "type": "command", "command": "jq -c . >> /tmp/office-hooklog.jsonl" }] }]
  }
}
```

Run (in a scratch session): a prompt that spawns a subagent doing a `Grep`/`Read`, e.g. "Use a subagent to search this repo for the word TODO."

Then inspect: `cat /tmp/office-hooklog.jsonl | jq -c '{hook_event_name, tool_name, agent_id, agent_type}'`

Expected to determine: (a) whether `PreToolUse`/`PostToolUse` lines from inside the subagent carry a non-null `agent_id`; (b) the actual fields present on `SubagentStart`. Record both.

- [ ] **Step 3: Record findings and remove the temporary hook**

Write a short findings section into `docs/superpowers/notes/spikes.md` (Spike A result → drive approach; Spike B result → cubicle tool fidelity). Remove the temporary logging hook from `~/.claude/settings.json`.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/notes/spikes.md
git commit -m "docs: record Plan 1 validation spike findings"
```

---

### Task 2: Project scaffolding

**Files:**
- Create: `package.json`
- Create: `src/.gitkeep`, `test/.gitkeep`, `scripts/.gitkeep`
- Test: `test/smoke.test.js`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "the-office",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test",
    "serve": "node src/server.js",
    "mock": "node scripts/mock-feed.js"
  }
}
```

- [ ] **Step 2: Create empty dirs**

```bash
mkdir -p src test scripts docs/superpowers/notes
touch src/.gitkeep test/.gitkeep scripts/.gitkeep
```

- [ ] **Step 3: Write a smoke test**

Create `test/smoke.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('test runner works', () => {
  assert.equal(1 + 1, 2);
});
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npm test`
Expected: PASS — 1 test passed.

- [ ] **Step 5: Commit**

```bash
git add package.json src test scripts
git commit -m "chore: scaffold the-office node project with test runner"
```

---

### Task 3: Event contract (`normalize`)

Translates a raw Claude Code hook payload into a partial normalized event (or `null` to ignore). The server adds `id`/`ts` later.

**Files:**
- Create: `src/contract.js`
- Test: `test/contract.test.js`

- [ ] **Step 1: Write the failing test**

Create `test/contract.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, EVENT_KINDS } from '../src/contract.js';

test('EVENT_KINDS lists the visualized kinds', () => {
  assert.deepEqual(EVENT_KINDS, [
    'session_start', 'prompt', 'tool_start', 'tool_end',
    'subagent_start', 'subagent_stop', 'turn_end',
  ]);
});

test('normalize maps SessionStart to session_start for claude', () => {
  assert.deepEqual(normalize({ hook_event_name: 'SessionStart' }),
    { kind: 'session_start', actor: 'claude', tool: null, text: null });
});

test('normalize maps UserPromptSubmit and keeps prompt text', () => {
  assert.deepEqual(normalize({ hook_event_name: 'UserPromptSubmit', prompt: 'hi' }),
    { kind: 'prompt', actor: 'claude', tool: null, text: 'hi' });
});

test('normalize maps a main-session PreToolUse to claude tool_start', () => {
  assert.deepEqual(normalize({ hook_event_name: 'PreToolUse', tool_name: 'Read' }),
    { kind: 'tool_start', actor: 'claude', tool: 'Read', text: null });
});

test('normalize attributes a tool call with agent_id to that subagent', () => {
  assert.deepEqual(normalize({ hook_event_name: 'PreToolUse', tool_name: 'Grep', agent_id: 'a1' }),
    { kind: 'tool_start', actor: 'a1', tool: 'Grep', text: null });
});

test('normalize maps SubagentStart/Stop and ignores them without agent_id', () => {
  assert.deepEqual(normalize({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' }),
    { kind: 'subagent_start', actor: 'a1', tool: null, text: 'Explore' });
  assert.deepEqual(normalize({ hook_event_name: 'SubagentStop', agent_id: 'a1' }),
    { kind: 'subagent_stop', actor: 'a1', tool: null, text: null });
  assert.equal(normalize({ hook_event_name: 'SubagentStart' }), null);
});

test('normalize maps Stop to turn_end and carries an optional reply', () => {
  assert.deepEqual(normalize({ hook_event_name: 'Stop', reply: 'done' }),
    { kind: 'turn_end', actor: 'claude', tool: null, text: 'done' });
});

test('normalize returns null for unknown/garbage input', () => {
  assert.equal(normalize({ hook_event_name: 'Notification' }), null);
  assert.equal(normalize(null), null);
  assert.equal(normalize('x'), null);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test`
Expected: FAIL — cannot find module `../src/contract.js`.

- [ ] **Step 3: Implement `src/contract.js`**

```js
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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test`
Expected: PASS — all contract tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/contract.js test/contract.test.js
git commit -m "feat: normalize Claude Code hook payloads into office events"
```

---

### Task 4: Office reducer + color identity

The pure state machine. `reduce(state, event)` returns a new state; cubicles are created on demand and assigned a stable palette color by creation order.

**Files:**
- Create: `src/reducer.js`
- Test: `test/reducer.test.js`

- [ ] **Step 1: Write the failing test**

Create `test/reducer.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, reduce, pickColor, PALETTE } from '../src/reducer.js';

const E = (kind, actor = 'claude', extra = {}) => ({ kind, actor, tool: null, text: null, ...extra });

test('initialState is asleep with an idle claude and no cubicles', () => {
  const s = initialState();
  assert.equal(s.awake, false);
  assert.deepEqual(s.claude, { status: 'idle', tool: null, lastPrompt: null, lastReply: null });
  assert.deepEqual(s.cubicles, []);
  assert.deepEqual(s.log, []);
});

test('PALETTE has six non-orange identity colors', () => {
  assert.equal(PALETTE.length, 6);
  assert.ok(!PALETTE.includes('#c8755a')); // orange is reserved for Claude
});

test('session_start wakes the floor', () => {
  const s = reduce(initialState(), E('session_start'));
  assert.equal(s.awake, true);
});

test('prompt sets claude running and records the prompt', () => {
  const s = reduce(initialState(), E('prompt', 'claude', { text: 'do it' }));
  assert.equal(s.claude.status, 'running');
  assert.equal(s.claude.lastPrompt, 'do it');
});

test('a main-session tool_start sets claude tool; tool_end clears it to waiting', () => {
  let s = reduce(initialState(), E('tool_start', 'claude', { tool: 'Read' }));
  assert.equal(s.claude.status, 'running');
  assert.equal(s.claude.tool, 'Read');
  s = reduce(s, E('tool_end', 'claude', { tool: 'Read' }));
  assert.equal(s.claude.tool, null);
  assert.equal(s.claude.status, 'waiting');
});

test('subagent_start adds a cubicle with the next palette color', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  assert.equal(s.cubicles.length, 1);
  assert.deepEqual(s.cubicles[0], { agentId: 'a1', color: PALETTE[0], status: 'waiting', tool: null });
  s = reduce(s, E('subagent_start', 'a2'));
  assert.equal(s.cubicles[1].color, PALETTE[1]);
});

test('a tool_start attributed to a subagent updates its cubicle, not claude', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  s = reduce(s, E('tool_start', 'a1', { tool: 'Grep' }));
  assert.equal(s.cubicles[0].status, 'running');
  assert.equal(s.cubicles[0].tool, 'Grep');
  assert.equal(s.claude.tool, null);
});

test('a tool event for an unseen agent auto-creates its cubicle', () => {
  const s = reduce(initialState(), E('tool_start', 'a9', { tool: 'Bash' }));
  assert.equal(s.cubicles.length, 1);
  assert.equal(s.cubicles[0].agentId, 'a9');
  assert.equal(s.cubicles[0].tool, 'Bash');
});

test('subagent_stop marks the cubicle idle', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  s = reduce(s, E('subagent_stop', 'a1'));
  assert.equal(s.cubicles[0].status, 'idle');
});

test('turn_end returns claude to idle and records the reply', () => {
  let s = reduce(initialState(), E('prompt', 'claude', { text: 'q' }));
  s = reduce(s, E('turn_end', 'claude', { text: 'a' }));
  assert.equal(s.claude.status, 'idle');
  assert.equal(s.claude.tool, null);
  assert.equal(s.claude.lastReply, 'a');
});

test('reduce does not mutate the previous state', () => {
  const s0 = initialState();
  const s1 = reduce(s0, E('subagent_start', 'a1'));
  assert.equal(s0.cubicles.length, 0);
  assert.notEqual(s0, s1);
});

test('pickColor returns an existing cubicle color or the next free one', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  assert.equal(pickColor(s, 'a1'), PALETTE[0]);
  assert.equal(pickColor(s, 'new'), PALETTE[1]);
});

test('log is capped and keeps the most recent events', () => {
  let s = initialState();
  for (let i = 0; i < 250; i++) s = reduce(s, E('tool_start', 'claude', { tool: 'T' + i }));
  assert.equal(s.log.length, 200);
  assert.equal(s.log[s.log.length - 1].tool, 'T249');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test`
Expected: FAIL — cannot find module `../src/reducer.js`.

- [ ] **Step 3: Implement `src/reducer.js`**

```js
// Pure office-state reducer. The server and (later) the browser client both run this
// over the same event stream, so derived state — including cubicle colors — matches
// deterministically on both sides.

export const PALETTE = ['#3bb0a0', '#6bbf59', '#5b8def', '#e07ab0', '#8f7bff', '#e6c34a'];
const LOG_CAP = 200;

export function initialState() {
  return {
    awake: false,
    claude: { status: 'idle', tool: null, lastPrompt: null, lastReply: null },
    cubicles: [], // [{ agentId, color, status, tool }]
    log: [],
  };
}

export function pickColor(state, agentId) {
  const existing = state.cubicles.find((c) => c.agentId === agentId);
  return existing ? existing.color : PALETTE[state.cubicles.length % PALETTE.length];
}

export function reduce(state, evt) {
  const next = {
    awake: state.awake,
    claude: { ...state.claude },
    cubicles: state.cubicles.map((c) => ({ ...c })),
    log: appendLog(state.log, evt),
  };

  switch (evt.kind) {
    case 'session_start':
      next.awake = true;
      next.claude.status = 'idle';
      next.claude.tool = null;
      break;
    case 'prompt':
      next.claude.status = 'running';
      next.claude.lastPrompt = evt.text;
      break;
    case 'tool_start':
      if (evt.actor === 'claude') {
        next.claude.status = 'running';
        next.claude.tool = evt.tool;
      } else {
        patchCubicle(next, evt.actor, { status: 'running', tool: evt.tool });
      }
      break;
    case 'tool_end':
      if (evt.actor === 'claude') {
        next.claude.status = 'waiting';
        next.claude.tool = null;
      } else {
        patchCubicle(next, evt.actor, { status: 'waiting', tool: null });
      }
      break;
    case 'subagent_start':
      patchCubicle(next, evt.actor, { status: 'waiting', tool: null });
      break;
    case 'subagent_stop':
      patchCubicle(next, evt.actor, { status: 'idle', tool: null });
      break;
    case 'turn_end':
      next.claude.status = 'idle';
      next.claude.tool = null;
      if (evt.text != null) next.claude.lastReply = evt.text;
      break;
  }
  return next;
}

function patchCubicle(next, agentId, patch) {
  let c = next.cubicles.find((x) => x.agentId === agentId);
  if (!c) {
    c = { agentId, color: PALETTE[next.cubicles.length % PALETTE.length], status: 'idle', tool: null };
    next.cubicles.push(c);
  }
  Object.assign(c, patch);
}

function appendLog(log, evt) {
  const out = log.concat([evt]);
  return out.length > LOG_CAP ? out.slice(out.length - LOG_CAP) : out;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test`
Expected: PASS — all reducer tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/reducer.js test/reducer.test.js
git commit -m "feat: pure office-state reducer with stable cubicle colors"
```

---

### Task 5: Local server (ingest, SSE, inbound long-poll, state)

Dependency-free `http` server tying it together. Factored as `createServer(opts)` returning a `http.Server` so tests can start it on an ephemeral port with a short inbound timeout.

**Files:**
- Create: `src/server.js`
- Test: `test/server.test.js`

- [ ] **Step 1: Write the failing test**

Create `test/server.test.js`:

```js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';

let server, base;

before(async () => {
  server = createServer({ inboundTimeoutMs: 150 });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

const hook = (body) =>
  fetch(`${base}/hook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('POST /hook ingests events and GET /state reflects them', async () => {
  await hook({ hook_event_name: 'SessionStart' });
  await hook({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' });
  await hook({ hook_event_name: 'PreToolUse', tool_name: 'Grep', agent_id: 'a1' });

  const state = await (await fetch(`${base}/state`)).json();
  assert.equal(state.awake, true);
  assert.equal(state.cubicles.length, 1);
  assert.equal(state.cubicles[0].agentId, 'a1');
  assert.equal(state.cubicles[0].tool, 'Grep');
  assert.equal(state.cubicles[0].status, 'running');
});

test('POST /hook ignores non-visualized events without error', async () => {
  const res = await hook({ hook_event_name: 'Notification' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ignored, true);
});

test('POST /say enqueues; GET /inbound drains it immediately', async () => {
  await fetch(`${base}/say`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hello claude' }) });
  const res = await fetch(`${base}/inbound`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'hello claude' });
});

test('GET /inbound long-polls then returns 204 when nothing arrives', async () => {
  const t0 = Date.now();
  const res = await fetch(`${base}/inbound`);
  assert.equal(res.status, 204);
  assert.ok(Date.now() - t0 >= 140, 'should have waited ~the inbound timeout');
});

test('a waiting GET /inbound is resolved by a later POST /say', async () => {
  const pending = fetch(`${base}/inbound`); // opens the long-poll first
  await new Promise((r) => setTimeout(r, 20));
  await fetch(`${base}/say`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'wake up' }) });
  const res = await pending;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'wake up' });
});

test('GET /events streams a snapshot then live events', async () => {
  const res = await fetch(`${base}/events`, { headers: { accept: 'text/event-stream' } });
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  const reader = res.body.getReader();
  const first = new TextDecoder().decode((await reader.read()).value);
  assert.match(first, /event: snapshot/);
  // trigger a live event and read the next chunk
  await hook({ hook_event_name: 'UserPromptSubmit', prompt: 'hi there' });
  let buf = '';
  while (!buf.includes('event: office')) buf += new TextDecoder().decode((await reader.read()).value);
  assert.match(buf, /"kind":"prompt"/);
  await reader.cancel();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test`
Expected: FAIL — cannot find module `../src/server.js`.

- [ ] **Step 3: Implement `src/server.js`**

```js
import http from 'node:http';
import { normalize } from './contract.js';
import { initialState, reduce } from './reducer.js';

export function createServer({ inboundTimeoutMs = 25000, logCap = 500 } = {}) {
  let seq = 0;
  let state = initialState();
  const buffer = [];            // normalized events with id/ts (for SSE replay)
  const sseClients = new Set(); // http.ServerResponse
  const inboundQueue = [];      // { text }
  const waiters = [];           // { res, timer }

  function ingest(raw) {
    const partial = normalize(raw);
    if (!partial) return null;
    const evt = { id: ++seq, ts: Date.now(), ...partial };
    buffer.push(evt);
    if (buffer.length > logCap) buffer.shift();
    state = reduce(state, evt);
    const frame = `id: ${evt.id}\nevent: office\ndata: ${JSON.stringify(evt)}\n\n`;
    for (const res of sseClients) res.write(frame);
    return evt;
  }

  function pushInbound(text) {
    const item = { text };
    const w = waiters.shift();
    if (w) {
      clearTimeout(w.timer);
      sendJson(w.res, 200, item);
    } else {
      inboundQueue.push(item);
    }
  }

  function takeInbound(res) {
    if (inboundQueue.length) return sendJson(res, 200, inboundQueue.shift());
    const waiter = { res, timer: null };
    waiter.timer = setTimeout(() => {
      remove(waiters, waiter);
      res.writeHead(204).end();
    }, inboundTimeoutMs);
    waiters.push(waiter);
    res.on('close', () => {
      clearTimeout(waiter.timer);
      remove(waiters, waiter);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/hook') {
      return readJson(req, (body) => {
        const evt = ingest(body);
        sendJson(res, 200, evt ? { ok: true, id: evt.id } : { ignored: true });
      });
    }
    if (req.method === 'POST' && url.pathname === '/say') {
      return readJson(req, (body) => {
        const text = typeof body?.text === 'string' ? body.text : '';
        pushInbound(text);
        sendJson(res, 200, { ok: true });
      });
    }
    if (req.method === 'GET' && url.pathname === '/inbound') return takeInbound(res);
    if (req.method === 'GET' && url.pathname === '/state') return sendJson(res, 200, state);
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write(`event: snapshot\ndata: ${JSON.stringify(state)}\n\n`);
      sseClients.add(res);
      const hb = setInterval(() => res.write(': hb\n\n'), 15000);
      req.on('close', () => {
        clearInterval(hb);
        sseClients.delete(res);
      });
      return;
    }
    res.writeHead(404).end();
  });

  return server;
}

function readJson(req, cb) {
  let data = '';
  req.on('data', (c) => (data += c));
  req.on('end', () => {
    try {
      cb(data ? JSON.parse(data) : {});
    } catch {
      cb({});
    }
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function remove(arr, item) {
  const i = arr.indexOf(item);
  if (i >= 0) arr.splice(i, 1);
}

// Run directly: `npm run serve`
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 4319;
  createServer().listen(port, () => console.log(`The Office server on http://localhost:${port}`));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test`
Expected: PASS — all server tests pass (snapshot + live SSE, inbound queue + long-poll timeout + wake).

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js
git commit -m "feat: local server with hook ingest, SSE stream, inbound long-poll"
```

---

### Task 6: Mock feeder + end-to-end manual verification

A script that POSTs a scripted session to a running server, so we can watch the office "play" without a real Claude Code session. This is the demo of Plan 1.

**Files:**
- Create: `scripts/mock-feed.js`

- [ ] **Step 1: Implement `scripts/mock-feed.js`**

```js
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
```

- [ ] **Step 2: Manual end-to-end check**

In terminal 1: `npm run serve`
In terminal 2: `npm run mock`
In terminal 3, while/after the mock runs: `curl -s http://localhost:4319/state | jq`

Expected: `awake: true`, two cubicles (`a1` color `#3bb0a0`, `a2` color `#6bbf59`), both ending `idle`, `claude.lastReply` set to the summary, `claude.status: "idle"`.

Optionally watch the live stream: `curl -N http://localhost:4319/events` in terminal 3 before running the mock, and see the `snapshot` then `office` frames arrive.

- [ ] **Step 3: Commit**

```bash
git add scripts/mock-feed.js
git commit -m "feat: scripted mock feeder for headless office playback"
```

---

## Self-review (completed by author)

- **Spec coverage (Plan 1 scope):** §3.1 ingest → Task 3 + Task 5 (`/hook`, `normalize`). §4 event→office mapping → Task 4 (`reduce`). §5 color identity → Task 4 (`PALETTE`, deterministic by creation order). §7 server routes (`/hook`, `/events` SSE, `/say`, `/inbound`; `/state` added for testing) → Task 5. §10 spikes A & B → Task 1. Browser (§6), Office-Mode loop/plugin/transcript bridge (§3.2/§3.3/§8) are explicitly **out of scope** → Plans 2 & 3.
- **Placeholder scan:** none — every code/command step is concrete.
- **Type/name consistency:** `normalize` returns `{kind, actor, tool, text}`; the server adds `{id, ts}`; `reduce` switches on the same `kind` values listed in `EVENT_KINDS`; cubicle shape `{agentId, color, status, tool}` is identical in `reducer.js`, its tests, and the server test assertions; `createServer({inboundTimeoutMs})` matches the test's usage; route names (`/hook`, `/say`, `/inbound`, `/state`, `/events`) match between `server.js` and `server.test.js`.

## Roadmap (next plans)

- **Plan 2 — Office client:** a `public/` Canvas app that opens `GET /events`, runs the **same** `reduce` (imported as an ES module) to rebuild state, and renders the Pixel Cozy floor — player movement, per-axis tile collision, enter/exit proximity panels (cubicle inspector + Claude's-office conversation), the pixel sprite cast, and the Daylight-default theme system. The server gains a static-file route for `public/`.
- **Plan 3 — Real integration + drive:** the Claude Code plugin (`.claude-plugin/plugin.json` + `skills/office` + `hooks/hooks.json` posting to `/hook`), the `Stop`→transcript→`/hook` reply bridge, and **Foreground Office Mode** (the `/office` skill loop draining `/inbound`, with UI-parity controls). Honors the §3.2 Agent-SDK **re-convene gate**.
