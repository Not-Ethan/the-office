# The Office, Alive — Plan B: The Aliveness Set Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the floor feel alive: agents **walk in** from Claude's office door to their cubicle on spawn and **walk out** when they finish (and the floor resizes), a 2-frame **walk-cycle** + **idle bob**, a **"working" pulse** on running agents, **ambient speech bubbles** (short canned chatter, tuned to status/tool), and **decor + drop-shadows** for depth.

**Architecture:** New pure helpers — `lerp` (added to `src/geometry.js`) and `src/ambient.js` (`ambientLine`) — plus walk-frame sprites in `src/sprites.js`, all TDD'd and served to the browser. `public/app.js` gains an **actors** map keyed by agentId: each agent has a slot (lowest-free allocation), an animated position that eases (`lerp`) toward its slot (or the door when leaving), and a phase (`in`/`settled`/`out`). The floor sizes to the active agents; departed agents ease to the door and vanish. Server/reducer unchanged.

**Tech Stack:** Node `http`, browser ES modules + Canvas 2D, zero deps. Pure helpers tested with `node:test`; the visual layer verified by driving the real office with Playwright (the mock feeder spawns/finishes agents to exercise walk-in/out).

**Builds on:** the merged office incl. Plan A (dynamic floor + camera + sprint + click). Reuses `src/layout.js` (`layout`, `TILE`, `doorPoint`, `cubicleSlot`), `src/camera.js`, `src/geometry.js`, `src/sprites.js`, `src/world.js` (`THEMES`), `public/app.js`. Spec: `docs/superpowers/specs/2026-06-13-office-aliveness-design.md`.

**File structure (this plan):**
- Modify `src/geometry.js` — add `lerp`.
- Create `src/ambient.js` — `ambientLine(kind, status, tool, tick)`.
- Modify `src/sprites.js` — add `HUMAN_WALK`, `GUY_WALK`.
- Modify `src/server.js` — serve `ambient.js`.
- Modify `public/app.js` — actors/walk-in-out/bob/walk-frame/pulse/bubbles/decor/shadows.
- Tests: extend `test/geometry.test.js`, `test/sprites.test.js`, `test/server.test.js`; create `test/ambient.test.js`.

**Conventions:** ESM, `npm test` = `node --test`, commit per task.

---

### Task 1: `lerp` in geometry

**Files:** Modify `src/geometry.js`; Test `test/geometry.test.js` (extend).

- [ ] **Step 1: Append to `test/geometry.test.js`**

```js
import { lerp } from '../src/geometry.js';

test('lerp interpolates linearly', () => {
  assert.equal(lerp(0, 10, 0), 0);
  assert.equal(lerp(0, 10, 1), 10);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(lerp(4, 4, 0.3), 4);
});
```

(Keep the existing `import { clamp, nearestZone } from '../src/geometry.js';` line; this adds a second import for `lerp`, which is fine in ESM.)

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: FAIL (`lerp` is not exported).

- [ ] **Step 3: Append to `src/geometry.js`**

```js
export function lerp(a, b, t) {
  return a + (b - a) * t;
}
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/geometry.js test/geometry.test.js
git commit -m "feat: add lerp to geometry helpers"
```

---

### Task 2: Ambient chatter — `src/ambient.js`

**Files:** Create `src/ambient.js`; Test `test/ambient.test.js`.

- [ ] **Step 1: Write the failing test — `test/ambient.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambientLine } from '../src/ambient.js';

test('claude running lines come from the claude-running pool and cycle by tick', () => {
  const l0 = ambientLine('claude', 'running', null, 0);
  const l1 = ambientLine('claude', 'running', null, 1);
  assert.ok(['thinking…', 'let me see…', 'hmm…', 'one sec…'].includes(l0));
  assert.notEqual(l0, l1); // tick advances within the pool
});

test('a running agent uses its tool-specific pool', () => {
  assert.equal(ambientLine('agent', 'running', 'Grep', 0), 'grep…');
  assert.equal(ambientLine('agent', 'running', 'Grep', 1), 'searching…');
});

test('a running agent with an unknown tool falls back to the generic running pool', () => {
  const l = ambientLine('agent', 'running', 'Frobnicate', 0);
  assert.ok(['working…', 'on it', 'hmm'].includes(l));
});

test('idle and waiting agents use their pools; unknown status -> idle', () => {
  assert.ok(['done!', '✓', 'zzz'].includes(ambientLine('agent', 'idle', null, 0)));
  assert.ok(['…', 'one sec'].includes(ambientLine('agent', 'waiting', null, 0)));
  assert.ok(['done!', '✓', 'zzz'].includes(ambientLine('agent', 'bogus', null, 0)));
});

test('negative ticks are handled without error', () => {
  assert.equal(typeof ambientLine('agent', 'running', 'Grep', -3), 'string');
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `../src/ambient.js`).

- [ ] **Step 3: Implement `src/ambient.js`**

```js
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
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ambient.js test/ambient.test.js
git commit -m "feat: ambient chatter lines per character/status/tool"
```

---

### Task 3: Walk-frame sprites

**Files:** Modify `src/sprites.js`; Test `test/sprites.test.js` (extend).

- [ ] **Step 1: Append to `test/sprites.test.js`**

```js
import { HUMAN_WALK, GUY_WALK } from '../src/sprites.js';

test('walk frames match their base sprite dimensions', () => {
  assert.deepEqual(gridSize(HUMAN_WALK), { w: 10, h: 13 });
  for (const row of HUMAN_WALK) assert.equal(row.length, 10);
  assert.deepEqual(gridSize(GUY_WALK), { w: 12, h: 10 });
  for (const row of GUY_WALK) assert.equal(row.length, 12);
});

test('walk frames differ from the base frame (a step)', () => {
  assert.notDeepEqual(HUMAN_WALK, HUMAN);
  assert.notDeepEqual(GUY_WALK, GUY);
});
```

(Keep the existing imports; add `HUMAN`, `GUY` to the existing import if not already present — they are.)

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: FAIL (`HUMAN_WALK` not exported).

- [ ] **Step 3: Append to `src/sprites.js`**

```js
// Second walk frame: legs in a stepped position. Animated against the base frame while moving.
export const HUMAN_WALK = [
  '...oooo...',
  '..ohhhho..',
  '.ohhhhhho.',
  '.ohkkkkho.',
  '.okkkkkko.',
  '.okekkeko.',
  '.okkkkkko.',
  '.oSSSSSSo.',
  '.oSSSSSSo.',
  '.oPPPPPPo.',
  '.oPPPPPPo.',
  '.o.PPPP.o.',
  '.o.bbbb.o.',
];

export const GUY_WALK = [
  '.CCCCCCCCCC.',
  'CCCCCCCCCCCC',
  'CCeeCCCCeeCC',
  'CCeeCCCCeeCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  '.CCCCCCCCCC.',
  '...CC..CC...',
  '...CC..CC...',
];
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sprites.js test/sprites.test.js
git commit -m "feat: walk-frame sprites for the person and the critter"
```

---

### Task 4: Serve `ambient.js` to the browser

**Files:** Modify `src/server.js`; Test `test/server.test.js` (extend).

- [ ] **Step 1: Append to `test/server.test.js`**

```js
test('serves ambient.js to the browser', async () => {
  const res = await fetch(`${base}/public/ambient.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: the new test FAILS (404).

- [ ] **Step 3: Modify `src/server.js`** — widen the pure-module route regex. Change:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world|layout|camera)\.js$/.test(url.pathname)) {
```

to:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world|layout|camera|ambient)\.js$/.test(url.pathname)) {
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js
git commit -m "feat: serve ambient.js module to the browser"
```

---

### Task 5: Client — the aliveness set

Rewrite `public/app.js` to add the actors system (walk-in/out + slot allocation), idle bob, player walk-cycle, working pulse, ambient bubbles, decor, and drop-shadows. Verified visually with Playwright (no `node:test`).

**Files:** Replace `public/app.js` with the full module below.

- [ ] **Step 1: Replace `public/app.js` with**

```js
import { initialState, reduce } from '/lib/reducer.js';
import { clamp, nearestZone, lerp } from '/public/geometry.js';
import { HUMAN, HUMAN_WALK, HUMAN_PALETTE, GUY, GUY_WALK, guyPalette, expandGrid, gridSize } from '/public/sprites.js';
import { THEMES, DEFAULT_THEME } from '/public/world.js';
import { TILE, layout } from '/public/layout.js';
import { clampCamera, screenToWorld } from '/public/camera.js';
import { ambientLine } from '/public/ambient.js';

const canvas = document.getElementById('floor');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
ctx.imageSmoothingEnabled = false;
const VIEW_W = canvas.width;
const VIEW_H = canvas.height;
const CLAUDE_ORANGE = '#c8755a';
const SPX = 1;
const DOOR = layout(0).doorPoint;

let state = initialState();
let theme = DEFAULT_THEME;
let lay = layout(0);
let cam = { x: 0, y: 0 };
let pinned = null;
let nowMs = 0;
const player = { x: lay.spawn.x, y: lay.spawn.y, moving: false };
const keys = new Set();
const actors = {}; // agentId -> { slot, x, y, phase: 'in'|'settled'|'out' }

const es = new EventSource('/events');
es.addEventListener('snapshot', (e) => { state = JSON.parse(e.data); });
es.addEventListener('office', (e) => { state = reduce(state, JSON.parse(e.data)); });
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function step() {
  const sp = keys.has('shift') ? 2.8 : 1.4;
  let dx = 0, dy = 0;
  if (keys.has('arrowup') || keys.has('w')) dy -= sp;
  if (keys.has('arrowdown') || keys.has('s')) dy += sp;
  if (keys.has('arrowleft') || keys.has('a')) dx -= sp;
  if (keys.has('arrowright') || keys.has('d')) dx += sp;
  player.moving = dx !== 0 || dy !== 0;
  player.x = clamp(player.x + dx, TILE, lay.worldW - TILE);
  player.y = clamp(player.y + dy, TILE, lay.worldH - TILE);
}

// --- actors: agents walk in on spawn, out when done ---
const activeCubicles = () => (state.cubicles || []).filter((c) => c.status !== 'idle');
function lowestFree() { const u = new Set(); for (const k in actors) u.add(actors[k].slot); let i = 0; while (u.has(i)) i++; return i; }
function maxSlot() { let m = -1; for (const k in actors) m = Math.max(m, actors[k].slot); return m; }
function reconcile() {
  const active = activeCubicles();
  const ids = new Set(active.map((c) => c.agentId));
  for (const c of active) {
    if (!actors[c.agentId]) actors[c.agentId] = { slot: lowestFree(), x: DOOR.x, y: DOOR.y, phase: 'in' };
    else if (actors[c.agentId].phase === 'out') actors[c.agentId].phase = 'in';
  }
  for (const id in actors) if (!ids.has(id) && actors[id].phase !== 'out') actors[id].phase = 'out';
}
function stepActors() {
  for (const id in actors) {
    const a = actors[id];
    const s = lay.cubicleSlot(a.slot);
    const tx = a.phase === 'out' ? DOOR.x : s.x;
    const ty = a.phase === 'out' ? DOOR.y : s.y;
    a.x = lerp(a.x, tx, 0.18);
    a.y = lerp(a.y, ty, 0.18);
    if (a.phase === 'out' && Math.abs(a.x - DOOR.x) < 1.5 && Math.abs(a.y - DOOR.y) < 1.5) delete actors[id];
    else if (a.phase === 'in' && Math.abs(a.x - s.x) < 1 && Math.abs(a.y - s.y) < 1) a.phase = 'settled';
  }
}

// --- drawing ---
function drawSprite(grid, palette, cx, footY) {
  const { w, h } = gridSize(grid);
  const ox = Math.round(cx - (w * SPX) / 2);
  const oy = Math.round(footY - h * SPX);
  for (const p of expandGrid(grid, palette)) { ctx.fillStyle = p.color; ctx.fillRect(ox + p.x * SPX, oy + p.y * SPX, SPX, SPX); }
}
const statusColor = (s) => (s === 'running' ? '#41d67c' : s === 'waiting' ? '#f2b134' : '#6b6b6b');
function shadow(cx, footY) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(cx, footY, 7, 2.5, 0, 0, Math.PI * 2); ctx.fill(); }
function statusDot(cx, topY, status) {
  const r = status === 'running' ? 2 + (Math.sin(nowMs / 180) * 0.5 + 0.5) * 1.4 : 1.6;
  ctx.fillStyle = statusColor(status);
  ctx.beginPath(); ctx.arc(Math.round(cx) + 6, Math.round(topY) - 2, r, 0, Math.PI * 2); ctx.fill();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function bubble(cx, topY, text) {
  if (!text) return;
  ctx.font = '6px monospace'; ctx.textAlign = 'center';
  const w = Math.ceil(ctx.measureText(text).width) + 6;
  const x = Math.round(cx - w / 2), y = Math.round(topY) - 12;
  ctx.fillStyle = 'rgba(20,16,12,.85)'; roundRect(x, y, w, 11, 3); ctx.fill();
  ctx.fillStyle = '#f3ead9'; ctx.fillText(text, Math.round(cx), y + 7);
}
function plant(x, y) { ctx.fillStyle = '#3a7d3a'; ctx.fillRect(x - 2, y - 6, 7, 3); ctx.fillRect(x, y - 4, 3, 4); ctx.fillStyle = '#6b4a2a'; ctx.fillRect(x, y, 3, 2); }
function room(t, rect, fill, edge, label) {
  ctx.fillStyle = fill; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(rect.x + rect.w * 0.2, rect.y + rect.h - 6, rect.w * 0.6, 3); // desk
  if (label) { ctx.fillStyle = t.text; ctx.font = '6px monospace'; ctx.textAlign = 'center'; ctx.fillText(label, rect.x + rect.w / 2, rect.y + 8); }
}
const idleBob = (seed) => Math.round(Math.sin(nowMs / 420 + seed) * 1);

function render() {
  const t = THEMES[theme];
  reconcile();
  lay = layout(Math.max(activeCubicles().length, maxSlot() + 1));
  stepActors();
  player.x = clamp(player.x, TILE, lay.worldW - TILE);
  player.y = clamp(player.y, TILE, lay.worldH - TILE);
  cam = clampCamera(player.x, player.y, lay.worldW, lay.worldH, VIEW_W, VIEW_H);

  ctx.fillStyle = '#14110d';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  for (let y = 0; y < lay.worldH; y += TILE) {
    for (let x = 0; x < lay.worldW; x += TILE) {
      ctx.fillStyle = ((x / TILE + y / TILE) % 2 === 0) ? t.floorA : t.floorB;
      ctx.fillRect(x, y, TILE, TILE);
    }
  }
  ctx.strokeStyle = t.border; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, lay.worldW - 3, lay.worldH - 3);
  ctx.fillStyle = 'rgba(255,255,255,.10)';
  for (let wx = 4 * TILE; wx < lay.worldW - 2 * TILE; wx += 4 * TILE) ctx.fillRect(wx, 2, 2 * TILE, 2); // windows
  plant(2 * TILE, lay.worldH - 2 * TILE);
  plant(lay.worldW - 2 * TILE, lay.worldH - 2 * TILE);

  // Claude
  const o = lay.claudeOffice;
  room(t, o, t.office, t.officeEdge, 'CLAUDE');
  ctx.fillStyle = t.officeEdge; ctx.fillRect(DOOR.x - 3, DOOR.y - 2, 6, 3); // door
  const a = lay.claudeAnchor;
  const crun = state.claude?.status === 'running';
  shadow(a.x, a.y + 16);
  drawSprite(GUY, guyPalette(CLAUDE_ORANGE), a.x, a.y + 16 + (crun ? 0 : idleBob(0)));
  statusDot(a.x, a.y - 16, state.claude?.status);
  bubble(a.x, a.y - 18, ambientLine('claude', state.claude?.status || 'idle', state.claude?.tool, Math.floor(nowMs / 2500)));

  // agents (via actors so they can walk in/out)
  for (const id in actors) {
    const ac = actors[id];
    const c = (state.cubicles || []).find((x) => x.agentId === id) || { color: '#888', status: 'idle', tool: null };
    if (ac.phase !== 'out') {
      const s = lay.cubicleSlot(ac.slot);
      room(t, { x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h }, t.cube, t.cubeEdge, null);
    }
    const bob = ac.phase === 'settled' && c.status !== 'running' ? idleBob(ac.slot + 1) : 0;
    shadow(ac.x, ac.y + 10);
    drawSprite(GUY, guyPalette(c.color), ac.x, ac.y + 10 + bob);
    statusDot(ac.x, ac.y - 12, c.status);
    if (ac.phase === 'settled') bubble(ac.x, ac.y - 14, ambientLine('agent', c.status, c.tool, Math.floor(nowMs / 2500) + ac.slot));
  }

  // player: walk-cycle while moving, idle bob when still
  const pframe = player.moving && Math.floor(nowMs / 150) % 2 === 0 ? HUMAN_WALK : HUMAN;
  shadow(player.x, player.y + 6);
  drawSprite(pframe, HUMAN_PALETTE, player.x, player.y + 6 + (player.moving ? 0 : idleBob(7)));

  ctx.restore();
  updatePanel();
}

// --- click to pin ---
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  const sx = (e.clientX - r.left) * (canvas.width / r.width);
  const sy = (e.clientY - r.top) * (canvas.height / r.height);
  const w = screenToWorld(sx, sy, cam);
  const o = lay.claudeOffice;
  if (w.x >= o.x && w.x <= o.x + o.w && w.y >= o.y && w.y <= o.y + o.h) { pinned = { kind: 'claude' }; return; }
  for (const id in actors) {
    const ac = actors[id];
    if (ac.phase === 'out') continue;
    const s = lay.cubicleSlot(ac.slot);
    if (w.x >= s.x - s.w / 2 && w.x <= s.x + s.w / 2 && w.y >= s.y - s.h / 2 && w.y <= s.y + s.h / 2) { pinned = { kind: 'cubicle', id }; return; }
  }
  pinned = null;
});

// --- panels (unchanged behavior) ---
const esc = (s) => (s == null ? '' : String(s).replace(/[<>&]/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[m])));
function recentLogHtml(actor) {
  const items = (state.log || []).filter((e) => e.actor === actor).slice(-6).reverse();
  if (!items.length) return '';
  return '<div class="k" style="margin-top:6px">recent</div>' + items.map((e) => `<div>${e.kind.replace('_', ' ')}${e.tool ? ' · ' + esc(e.tool) : ''}</div>`).join('');
}
function updatePanel() {
  if (pinned) {
    panel.classList.remove('hidden');
    if (pinned.kind === 'claude') {
      const cl = state.claude || {};
      panel.innerHTML = `<h3>🟧 Claude</h3>` +
        `<div><span class="k">status</span> ${cl.status ?? '-'}${cl.tool ? ' · ' + esc(cl.tool) : ''}</div>` +
        `<div><span class="k">last prompt</span> ${esc(cl.lastPrompt) || '-'}</div>` +
        `<div><span class="k">last reply</span> ${esc(cl.lastReply) || '-'}</div>` +
        recentLogHtml('claude') + `<button class="closepin">close</button>`;
    } else {
      const c = (state.cubicles || []).find((x) => x.agentId === pinned.id);
      if (!c) { pinned = null; panel.classList.add('hidden'); return; }
      panel.innerHTML = `<h3 style="color:${c.color}">subagent ${esc(c.agentId)}</h3>` +
        `<div><span class="k">status</span> ${c.status}</div><div><span class="k">tool</span> ${c.tool ?? '—'}</div>` +
        recentLogHtml(c.agentId) + `<button class="closepin">close</button>`;
    }
    const btn = panel.querySelector('.closepin');
    if (btn) btn.onclick = () => { pinned = null; };
    return;
  }
  const zones = [{ id: 'claude', kind: 'claude', x: lay.claudeAnchor.x, y: lay.claudeAnchor.y }];
  for (const id in actors) { if (actors[id].phase === 'out') continue; const s = lay.cubicleSlot(actors[id].slot); const c = (state.cubicles || []).find((x) => x.agentId === id); if (c) zones.push({ id, kind: 'cubicle', x: s.x, y: s.y, c }); }
  const z = nearestZone(player.x, player.y, zones, 26);
  if (!z) { panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden');
  if (z.kind === 'claude') {
    const cl = state.claude || {};
    panel.innerHTML = `<h3>🟧 Claude</h3><div><span class="k">status</span> ${cl.status ?? '-'}${cl.tool ? ' · ' + esc(cl.tool) : ''}</div><div><span class="k">last reply</span> ${esc(cl.lastReply) || '-'}</div>`;
  } else {
    const c = z.c;
    panel.innerHTML = `<h3 style="color:${c.color}">subagent ${esc(c.agentId)}</h3><div><span class="k">status</span> ${c.status}</div><div><span class="k">tool</span> ${c.tool ?? '—'}</div>`;
  }
}

// --- theme switcher + talk box (unchanged) ---
const themesEl = document.getElementById('themes');
for (const key of Object.keys(THEMES)) {
  const b = document.createElement('button');
  b.textContent = THEMES[key].name;
  b.className = key === theme ? 'active' : '';
  b.onclick = () => { theme = key; [...themesEl.children].forEach((c) => c.classList.remove('active')); b.classList.add('active'); };
  themesEl.appendChild(b);
}
const sayForm = document.getElementById('say');
const sayInput = document.getElementById('sayInput');
sayForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = sayInput.value.trim();
  if (!text) return;
  sayInput.value = '';
  try { await fetch('/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); } catch { /* ignore */ }
});

// --- loop ---
function frame(ts) { nowMs = ts || 0; step(); render(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
```

- [ ] **Step 2: Visual verification (Playwright)**

```bash
PORT=4319 node src/server.js & SRV=$!
sleep 0.6
( for i in $(seq 1 30); do node scripts/mock-feed.js >/dev/null 2>&1; sleep 4; done ) & FEED=$!
# At http://localhost:4319 confirm:
#  - agents WALK IN from Claude's office door to a cubicle when they spawn
#  - when an agent finishes (subagent_stop -> idle) it WALKS OUT to the door and the floor shrinks
#  - sprites do a subtle idle bob; the player shows a walk-cycle while moving
#  - running agents have a pulsing status dot; ambient chatter bubbles appear above characters
#  - decor (desks, plants, windows, door) + drop-shadows render; themes still switch; click-to-pin still works
#  - npm test green
# cleanup: kill $SRV $FEED
```

Acceptance: agents visibly enter/leave through the door with the floor resizing; bob, walk-cycle, pulse, and bubbles all animate; decor + shadows present; existing camera/sprint/click/themes/talk-box unbroken.

- [ ] **Step 3: Commit**

```bash
git add public/app.js
git commit -m "feat: aliveness — walk-in/out, bob, walk-cycle, pulse, ambient bubbles, decor"
```

---

## Self-review (completed by author)

- **Spec coverage (Phase B):** walk-in/out → Task 5 (`actors` + `reconcile`/`stepActors` easing to slot/door). walk-cycle + idle bob → Task 3 (frames) + Task 5 (`pframe` toggle, `idleBob`). working pulse → Task 5 (`statusDot` running radius). ambient speech → Task 2 (`ambientLine`) + Task 5 (`bubble`). decor + shadows → Task 5 (`room` desk, `plant`, windows, door, `shadow`). `lerp` helper → Task 1. serving `ambient.js` → Task 4.
- **Placeholder scan:** none — complete code in every step.
- **Type/name consistency:** `lerp(a,b,t)` (geometry) used by `stepActors`; `ambientLine(kind,status,tool,tick)` signature matches calls; `HUMAN_WALK`/`GUY_WALK` exported (Task 3) and imported (Task 5); `actors[id] = {slot,x,y,phase}` shape consistent across `reconcile`/`stepActors`/`render`/click/`updatePanel`; floor sized by `layout(max(activeCount, maxSlot+1))`; `DOOR`/`lay.cubicleSlot`/`lay.claudeAnchor` from `layout.js`; reducer shapes (`cubicles[].color/status/tool/agentId`, `claude.status/tool/lastPrompt/lastReply`, `log[].actor/kind/tool`) unchanged.
- **Behavior preserved:** camera, sprint, click-to-pin, proximity peek, themes, and the talk box all carry over; agents now flow through the `actors` map (so departed/idle agents leave rather than lingering).

## Roadmap (next plan)

- **Plan C — Customization:** avatar colors (shirt/hair) + office nameplate, persisted in `localStorage`, applied to the player palette and a nameplate; a small customize panel toggle.
