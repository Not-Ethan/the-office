# The Office — Plan 3: Real Integration + Drive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect a *real* Claude Code session to the office: package the repo as a Claude Code **plugin** whose HTTP hooks stream real session events to the server, bridge Claude's replies back via the `Stop`→transcript path, and add **Office Mode** (a Monitor-driven `/office` skill + a "talk to Claude" box) so you can drive Claude from the browser.

**Architecture:** The repo gains a plugin layer (`.claude-plugin/plugin.json` + `hooks/hooks.json` + `skills/office/`). Plugin HTTP hooks POST real events to the existing `/hook`; on `Stop`, the server reads the event's `transcript_path` and extracts Claude's latest reply (new `src/transcript.js`). The office client gets a text box that POSTs `/say`; **Office Mode** uses the **Monitor tool** to long-poll `/inbound` and feed typed messages to Claude, whose replies return through the Stop bridge.

**Tech Stack:** Same — Node `http`/`fs`, browser ES modules, zero deps. Plugin config is JSON + small Node/bash scripts.

**Builds on:** Plans 1–2 (merged). Reuses `src/contract.js` `normalize` (already maps `Stop`→`turn_end`), `src/server.js` ingest/SSE/`/say`/`/inbound`, the client.

**⛔ Honest validation boundary (from spikes + research):**
- Hooks do **not** hot-reload mid-session here, so **real-hook + Office-Mode end-to-end is validated by the user in a fresh session** (install steps in Task 5), not in the building session.
- Validated **in-session**: the transcript reply bridge (Task 1), the server's Stop-enrichment (Task 2), and the talk box (Task 3) — all TDD'd / screenshot-verified against the running server and fixtures.
- The **background-wake pump is NOT used** (not portable). Office Mode uses the **Monitor tool** (official).
- **⛔ Agent-SDK re-convene gate:** Office Mode here is the Monitor approach on the interactive session (interactive subscription pool). If Monitor proves unworkable, **stop and re-convene** — do not silently adopt the Agent SDK (separate billing). Spec §3.2.

**File structure (this plan):**
- Create `src/transcript.js` — `latestAssistantText(path)` (reply bridge).
- Modify `src/server.js` — enrich `Stop` ingest with the transcript reply.
- Modify `public/index.html`, `public/style.css`, `public/app.js` — the "talk to Claude" box.
- Create `.claude-plugin/plugin.json`, `hooks/hooks.json`, `scripts/ensure-server.js`, `scripts/watch-inbound.sh`, `skills/office/SKILL.md` — the plugin.
- Create `docs/INSTALL.md` and update `README.md` — install + run guide.
- Tests: `test/transcript.test.js`; extend `test/server.test.js`.

**Conventions:** ESM, `npm test` = `node --test`, commit per task.

---

### Task 1: Reply bridge — `latestAssistantText`

Reads a session transcript JSONL and returns Claude's most recent assistant text turn (validated against a real transcript: reverse-scan, last `assistant` entry, concat `text` blocks).

**Files:**
- Create: `src/transcript.js`
- Test: `test/transcript.test.js`

- [ ] **Step 1: Write the failing test — `test/transcript.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { latestAssistantText } from '../src/transcript.js';

function fixture(lines) {
  const dir = mkdtempSync(path.join(tmpdir(), 'office-tx-'));
  const p = path.join(dir, 'session.jsonl');
  writeFileSync(p, lines.map((l) => JSON.stringify(l)).join('\n'));
  return p;
}

test('returns the last assistant text turn, concatenating text blocks', () => {
  const p = fixture([
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'Part one. ' }, { type: 'text', text: 'Part two.' }] } },
  ]);
  assert.equal(latestAssistantText(p), 'Part one. Part two.');
});

test('skips a trailing assistant entry that has no text (thinking/tool_use only)', () => {
  const p = fixture([
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'the real reply' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: {} }] } },
  ]);
  assert.equal(latestAssistantText(p), 'the real reply');
});

test('ignores sidechain (subagent) assistant entries', () => {
  const p = fixture([
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'main reply' }] } },
    { type: 'assistant', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'subagent chatter' }] } },
  ]);
  assert.equal(latestAssistantText(p), 'main reply');
});

test('returns null for a missing file or no assistant text', () => {
  assert.equal(latestAssistantText('/no/such/file.jsonl'), null);
  const p = fixture([{ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'only user' }] } }]);
  assert.equal(latestAssistantText(p), null);
});

test('skips malformed lines without throwing', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'office-tx-'));
  const p = path.join(dir, 's.jsonl');
  writeFileSync(p, '{not json\n' + JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } }) + '\n\n');
  assert.equal(latestAssistantText(p), 'ok');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test` — Expected: FAIL (cannot find module `../src/transcript.js`).

- [ ] **Step 3: Implement `src/transcript.js`**

```js
// Extract Claude's most recent assistant text turn from a session transcript JSONL.
// Format (verified against a real transcript): one JSON object per line; an assistant
// entry is { type: "assistant", isSidechain?, message: { role: "assistant",
// content: [ {type:"text",text}, {type:"thinking",...}, {type:"tool_use",...} ] } }.

import { readFileSync } from 'node:fs';

export function latestAssistantText(transcriptPath) {
  let raw;
  try {
    raw = readFileSync(transcriptPath, 'utf8');
  } catch {
    return null;
  }
  const lines = raw.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type !== 'assistant' || e.isSidechain === true) continue;
    const content = e.message && Array.isArray(e.message.content) ? e.message.content : [];
    const text = content.filter((b) => b && b.type === 'text').map((b) => b.text).join('').trim();
    if (text) return text;
  }
  return null;
}
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/transcript.js test/transcript.test.js
git commit -m "feat: transcript reply bridge — extract Claude's latest assistant turn"
```

---

### Task 2: Server enriches `Stop` with the transcript reply

When a real `Stop` hook arrives (no inline `reply`, but a `transcript_path`), the server reads the transcript and uses Claude's latest text as the `turn_end` reply.

**Files:**
- Modify: `src/server.js`
- Test: `test/server.test.js` (extend)

- [ ] **Step 1: Write the failing test — append to `test/server.test.js`**

```js
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('a Stop event with transcript_path sets claude.lastReply from the transcript', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'office-srv-tx-'));
  const tp = path.join(dir, 'session.jsonl');
  writeFileSync(tp, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'bridged reply' }] } }) + '\n');

  await hook({ hook_event_name: 'Stop', transcript_path: tp });
  const state = await (await fetch(`${base}/state`)).json();
  assert.equal(state.claude.lastReply, 'bridged reply');
});

test('an inline reply on Stop still wins (mock feeder path)', async () => {
  await hook({ hook_event_name: 'Stop', reply: 'inline wins' });
  const state = await (await fetch(`${base}/state`)).json();
  assert.equal(state.claude.lastReply, 'inline wins');
});
```

- [ ] **Step 2: Run to verify the new tests fail** — Run: `npm test` — Expected: the transcript-bridge test FAILS (lastReply null), inline test passes.

- [ ] **Step 3: Modify `src/server.js`**

Add the import near the top (with the other local imports):

```js
import { latestAssistantText } from './transcript.js';
```

In the `ingest` function, enrich a `turn_end` that lacks text but has a transcript path. Change:

```js
  function ingest(raw) {
    const partial = normalize(raw);
    if (!partial) return null;
    const evt = { id: ++seq, ts: Date.now(), ...partial };
```

to:

```js
  function ingest(raw) {
    const partial = normalize(raw);
    if (!partial) return null;
    if (partial.kind === 'turn_end' && partial.text == null && raw.transcript_path) {
      partial.text = latestAssistantText(raw.transcript_path);
    }
    const evt = { id: ++seq, ts: Date.now(), ...partial };
```

- [ ] **Step 4: Run to verify all pass** — Run: `npm test` — Expected: PASS (transcript-bridge + inline + all prior).

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js
git commit -m "feat: server enriches Stop events with Claude's transcript reply"
```

---

### Task 3: "Talk to Claude" box (client → /say)

A text box in the office that POSTs `/say` — the browser→Claude channel that Office Mode drains.

**Files:**
- Modify: `public/index.html`, `public/style.css`, `public/app.js`

- [ ] **Step 1: Add the box to `public/index.html`** — inside `#hud`, before `<span id="themes">`:

```html
    <form id="say" autocomplete="off">
      <input id="sayInput" type="text" placeholder="say to Claude…" maxlength="2000">
      <button type="submit">send</button>
    </form>
```

- [ ] **Step 2: Style it — append to `public/style.css`**

```css
#say { display: flex; gap: 6px; }
#say input { font: inherit; font-size: 12px; width: 240px; padding: 4px 8px;
  background: #1d1812; color: #f3ead9; border: 1px solid #4a2f18; border-radius: 6px; }
#say button { font: inherit; font-size: 11px; padding: 4px 10px; cursor: pointer;
  background: #c8755a; color: #1a120c; border: none; border-radius: 6px; }
#say button:active { transform: translateY(1px); }
```

- [ ] **Step 3: Wire it — append to `public/app.js`** (before the `// --- loop ---` section)

```js
// --- talk to Claude (browser -> /say) ---
const sayForm = document.getElementById('say');
const sayInput = document.getElementById('sayInput');
sayForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = sayInput.value.trim();
  if (!text) return;
  sayInput.value = '';
  try {
    await fetch('/say', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch { /* server down — ignore for MVP */ }
});
```

- [ ] **Step 4: Visual + wire check**

With the server running (`PORT=4319 node src/server.js`), load `http://localhost:4319`, type into the box and Send, then confirm the message is queued:

```bash
# after clicking Send in the browser, this should return the typed text (200), proving /say enqueued it:
curl -s http://localhost:4319/inbound
```

Acceptance: the box renders in the HUD; sending enqueues to `/inbound` (the long-poll returns your text). `npm test` still green.

- [ ] **Step 5: Commit**

```bash
git add public/index.html public/style.css public/app.js
git commit -m "feat: talk-to-Claude box in the office (browser -> /say)"
```

---

### Task 4: The plugin (real hooks + Office Mode skill)

Packages the repo as a Claude Code plugin: auto-starts the server, streams real session events to `/hook`, and provides the `/office` skill (Monitor-driven Office Mode). **Not testable in this session** (hooks need a fresh session) — build the files, validate structure, document.

**Files:**
- Create: `.claude-plugin/plugin.json`, `hooks/hooks.json`, `scripts/ensure-server.js`, `scripts/watch-inbound.sh`, `skills/office/SKILL.md`

- [ ] **Step 1: `.claude-plugin/plugin.json`**

```json
{
  "name": "the-office",
  "version": "0.1.0",
  "description": "A pixel-art office that visualizes this Claude Code session — subagents in cubicles, Claude in its office. Walk around to watch and talk.",
  "author": { "name": "Ethan" }
}
```

- [ ] **Step 2: `hooks/hooks.json`** — auto-start the server + stream events to it

```json
{
  "hooks": {
    "SessionStart":     [{ "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/ensure-server.js\"" }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "http", "url": "http://localhost:4319/hook" }] }],
    "PreToolUse":       [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:4319/hook" }] }],
    "PostToolUse":      [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:4319/hook" }] }],
    "SubagentStart":    [{ "hooks": [{ "type": "http", "url": "http://localhost:4319/hook" }] }],
    "SubagentStop":     [{ "hooks": [{ "type": "http", "url": "http://localhost:4319/hook" }] }],
    "Stop":             [{ "hooks": [{ "type": "http", "url": "http://localhost:4319/hook" }] }]
  }
}
```

- [ ] **Step 3: `scripts/ensure-server.js`** — idempotently start the server detached

```js
// Start the office server (port 4319) detached if it isn't already listening.
// Invoked by the SessionStart hook; must return quickly (never block the session).
import net from 'node:net';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.OFFICE_PORT) || 4319;
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // plugin/repo root

const probe = net.connect(PORT, '127.0.0.1');
probe.setTimeout(500);
probe.once('connect', () => { probe.destroy(); process.exit(0); }); // already up
const start = () => {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT) },
  });
  child.unref();
  process.exit(0);
};
probe.once('timeout', () => { probe.destroy(); start(); });
probe.once('error', start);
```

- [ ] **Step 4: `scripts/watch-inbound.sh`** — the Office Mode poll script (for the Monitor tool)

```bash
#!/usr/bin/env bash
# Long-poll the office inbound queue and print each typed message as one line.
# The /office skill runs this via the Monitor tool; each "OFFICE>" line is fed to Claude.
PORT="${OFFICE_PORT:-4319}"
echo "OFFICE> (office mode active — messages you type in the browser appear here)"
while true; do
  MSG="$(curl -s --max-time 30 "http://localhost:${PORT}/inbound")"
  [ -z "$MSG" ] && continue
  TEXT="$(printf '%s' "$MSG" | node -e 'try{const o=JSON.parse(require("fs").readFileSync(0));process.stdout.write(o.text||"")}catch{}')"
  [ -n "$TEXT" ] && echo "OFFICE> $TEXT"
done
```

- [ ] **Step 5: `skills/office/SKILL.md`**

```markdown
---
name: office
description: Open The Office — a pixel-art view of this Claude Code session — and optionally enter Office Mode to take messages typed in the browser.
---

# The Office

The office server auto-starts when this plugin is enabled (a SessionStart hook runs
`scripts/ensure-server.js`). Tell the user to open **http://localhost:4319** in a browser.
They'll see this session: you (the orange critter) in your office, your subagents in
cubicles lighting up as they work, and their avatar to walk around. Your replies appear
in the office automatically (a Stop hook bridges them via the session transcript).

If the page doesn't load, the server may not have started — ask the user to run
`npm run serve` in the project, or check that `allowedHttpHookUrls` includes
`http://localhost:*` in their Claude settings (required for the event hooks to fire).

## Office Mode (let the user drive from the browser)

When the user asks to "enter office mode" (or to talk from the browser):

1. Use the **Monitor tool** to run: `bash "${CLAUDE_PLUGIN_ROOT}/scripts/watch-inbound.sh"`
2. Each line it emits beginning with `OFFICE>` is a message the user typed into the
   office's "say to Claude" box. Treat the text after `OFFICE>` as the user's message and
   respond normally — your reply is shown back in the office.
3. While Office Mode is active the terminal is dedicated to the office (it's blocked on
   the watch). The user exits by pressing Ctrl-C / interrupting, or by saying "exit office mode".

Do **not** use a backgrounded poll-and-re-invoke loop — it isn't a portable wake mechanism.
The Monitor tool is the supported path. If Monitor is unavailable in the environment,
tell the user and stop — do not silently switch to the Agent SDK (it bills a separate pool).
```

- [ ] **Step 6: Structure check + commit**

```bash
chmod +x scripts/watch-inbound.sh
node --check scripts/ensure-server.js
node -e "JSON.parse(require('fs').readFileSync('.claude-plugin/plugin.json')); JSON.parse(require('fs').readFileSync('hooks/hooks.json')); console.log('plugin JSON valid')"
git add .claude-plugin hooks scripts skills
git commit -m "feat: package The Office as a Claude Code plugin (hooks + /office skill)"
```

---

### Task 5: Install & run guide

**Files:**
- Create: `docs/INSTALL.md`
- Modify: `README.md`

- [ ] **Step 1: Write `docs/INSTALL.md`**

````markdown
# Running The Office on a real Claude Code session

The office visualizes a **real** session via Claude Code hooks. Because hooks load at
session start (they don't hot-reload mid-session), wire it up *before* starting the
session you want to watch.

## One-time setup

1. **Allow local hooks.** Add to `~/.claude/settings.json` (or the project's
   `.claude/settings.json`) — required, the plugin can't supply this:

   ```json
   { "allowedHttpHookUrls": ["http://localhost:*"] }
   ```

2. (Optional) install deps — there are none; Node ≥ 20 is all you need.

## Run

```bash
# from the repo, start a session with the plugin enabled:
claude --plugin-dir /path/to/vibe2
```

On session start, a hook auto-starts the office server on `http://localhost:4319`
(if it isn't already running). Open that URL in a browser — you'll see *this* session:
you (orange critter) in your office, subagents appearing in cubicles as you spawn them,
their tools and status live. Walk around with WASD; approach a room to inspect it.

If the page is blank, run `npm run serve` in the repo manually, and double-check the
`allowedHttpHookUrls` setting above.

## Talk to Claude from the office (Office Mode)

Type in the office's "say to Claude" box to send Claude a message. To have Claude
*receive* those messages, run the skill:

```
/office
```

…then ask it to "enter office mode". Claude watches the browser's message queue (via the
Monitor tool) and responds; replies show up in the office. The terminal is dedicated to
the office while Office Mode is active; interrupt (Ctrl-C) or say "exit office mode" to stop.

## Without a real session (demo)

```bash
npm run serve     # terminal 1
npm run mock      # terminal 2 — replays a scripted session into the office
```
````

- [ ] **Step 2: Update `README.md`** — replace the "Status" section's body with a pointer to running it:

```markdown
## Status

Working MVP — foundation (server + reducer), the canvas office (Plan 2), and real
Claude Code integration + Office Mode (Plan 3).

- **Try the demo:** `npm run serve` + `npm run mock`, then open http://localhost:4319
- **Watch a real session:** see [`docs/INSTALL.md`](docs/INSTALL.md)
- Design specs and plans live under [`docs/superpowers/`](docs/superpowers/).
```

- [ ] **Step 3: Commit**

```bash
git add docs/INSTALL.md README.md
git commit -m "docs: install + run guide for real-session and demo modes"
```

---

## Self-review (completed by author)

- **Spec coverage:** §3.1 real hooks → Task 4 (`hooks/hooks.json`). §3.3 Stop→transcript reply bridge → Tasks 1+2. §3.2 drive channel → Task 3 (`/say` box) + Task 4 Office Mode, now **Monitor-based** (research-corrected) with the Agent-SDK re-convene gate stated. §8 plugin packaging → Task 4. Install per Spike-B "hooks at session start" finding → Task 5.
- **Placeholder scan:** none — complete code/config/docs in every step.
- **Type/name consistency:** `latestAssistantText(path)` defined in Task 1, imported in Task 2; server `ingest` enrichment preserves the existing `{id,ts,...partial}` shape; hooks target the existing `/hook`; the `/say` box uses the existing `/say` route; Office Mode drains the existing `/inbound`; port `4319` consistent across `ensure-server.js`, `hooks.json`, `watch-inbound.sh`, client, and docs.
- **Validation honesty:** Tasks 1–3 are TDD'd / verified in-session; Task 4 (plugin) and live Office Mode are validated by the user in a fresh session per Task 5. The background-wake pump is explicitly not used.

## Roadmap (beyond MVP)

- Multiplayer (peer offices; each person on their own plan) — spec Phase 2.
- SSE `Last-Event-ID` replay for reconnecting clients (Plan 1 final-review note).
- Per-subagent live tool fidelity once `agent_id`-on-PreToolUse is confirmed in a real session (Spike B follow-up).
- Walk-cycle sprite animation, sound, proximity-gated talk box.
