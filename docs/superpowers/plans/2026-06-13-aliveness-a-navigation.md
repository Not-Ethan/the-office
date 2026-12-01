# The Office, Alive — Plan A: Structure & Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fixed 6-cubicle floor with a **dynamic floor that grows with the active agent count**, add a **follow-camera** so you roam a world larger than the screen, **sprint** (Left Shift), and **click-to-inspect** a cubicle or Claude for a pinned detail view.

**Architecture:** New pure modules — `src/layout.js` (`layout(n)` → world geometry) and `src/camera.js` (follow-camera + screen↔world transforms) — are TDD'd and imported by the browser (served via the existing `/public/<name>.js` route, extended). `public/app.js` renders through a camera translate, sizes the world from the live cubicle count, sprints on Shift, and pins a detail panel on click. The static layout constants leave `src/world.js` (themes stay). Server/reducer behavior is unchanged.

**Tech Stack:** Node `http`/`fs`, browser ES modules + Canvas 2D, zero deps. Pure modules tested with `node:test`; the canvas/input layer verified by driving the real office with Playwright.

**Builds on:** the merged office (Plans 1–3). Reuses `src/reducer.js`, `src/geometry.js` (`clamp`, `nearestZone`), `src/sprites.js`, `src/server.js`, `src/world.js` (`THEMES`). Spec: `docs/superpowers/specs/2026-06-13-office-aliveness-design.md`.

**File structure (this plan):**
- Create `src/layout.js` — `TILE`, `layout(n)`.
- Create `src/camera.js` — `clampCamera`, `worldToScreen`, `screenToWorld`.
- Modify `src/server.js` — serve `layout.js` + `camera.js` to the browser.
- Modify `public/app.js`, `public/style.css` — dynamic layout, camera, sprint, click-to-pin.
- Modify `src/world.js` + `test/world.test.js` — drop the static layout exports (themes only).
- Tests: `test/layout.test.js`, `test/camera.test.js`; extend `test/server.test.js`.

**Conventions:** ESM, `npm test` = `node --test`, commit per task.

---

### Task 1: Dynamic layout — `src/layout.js`

**Files:** Create `src/layout.js`; Test `test/layout.test.js`.

- [ ] **Step 1: Write the failing test — `test/layout.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE, layout } from '../src/layout.js';

test('TILE is 12', () => assert.equal(TILE, 12));

test('floor has a minimum size (clamps low agent counts)', () => {
  const a = layout(0), b = layout(2), c = layout(4);
  assert.equal(a.worldW, c.worldW);
  assert.equal(b.worldW, c.worldW);
  assert.equal(a.worldH, c.worldH);
});

test('floor grows with more agents', () => {
  assert.ok(layout(9).worldW > layout(4).worldW);
  assert.ok(layout(16).worldW >= layout(9).worldW);
});

test('cubicle slots are distinct and inside the world', () => {
  const L = layout(10);
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    const s = L.cubicleSlot(i);
    assert.ok(s.x > 0 && s.x < L.worldW && s.y > 0 && s.y < L.worldH, `slot ${i} in bounds`);
    seen.add(`${s.x},${s.y}`);
  }
  assert.equal(seen.size, 10);
});

test('claude office, anchor, spawn and door are inside the world', () => {
  const L = layout(6);
  const o = L.claudeOffice;
  assert.ok(o.x >= 0 && o.x + o.w <= L.worldW && o.y >= 0 && o.y + o.h <= L.worldH);
  assert.ok(L.claudeAnchor.x > o.x && L.claudeAnchor.x < o.x + o.w);
  for (const p of [L.spawn, L.doorPoint]) {
    assert.ok(p.x > 0 && p.x < L.worldW && p.y > 0 && p.y < L.worldH);
  }
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `../src/layout.js`).

- [ ] **Step 3: Implement `src/layout.js`**

```js
// Dynamic office geometry: the world grows with the number of active cubicles.
export const TILE = 12;

const MIN_CUBES = 4;            // floor never smaller than a 2x2 cubicle area
const CELL = 5 * TILE;          // cubicle cell pitch (4*TILE slot + 1*TILE gap)
const SLOT = 4 * TILE;          // cubicle interior size
const OFFICE = { x: 1 * TILE, y: 1 * TILE, w: 7 * TILE, h: 6 * TILE };
const GRID_X0 = 10 * TILE;      // cubicle grid starts right of the office (hallway gap)
const GRID_Y0 = 1 * TILE;

export function layout(n) {
  const eff = Math.max(n, MIN_CUBES);
  const cols = Math.ceil(Math.sqrt(eff));
  const rows = Math.ceil(eff / cols);
  const worldW = Math.max(GRID_X0 + cols * CELL, OFFICE.x + OFFICE.w) + TILE;
  const worldH = Math.max(GRID_Y0 + rows * CELL, OFFICE.y + OFFICE.h + 6 * TILE) + TILE;
  return {
    tile: TILE, cols, rows, worldW, worldH,
    claudeOffice: { ...OFFICE },
    claudeAnchor: { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h / 2 },
    spawn: { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h + 3 * TILE },
    doorPoint: { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h },
    cubicleSlot: (i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return { x: GRID_X0 + col * CELL + CELL / 2, y: GRID_Y0 + row * CELL + CELL / 2, w: SLOT, h: SLOT };
    },
  };
}
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/layout.js test/layout.test.js
git commit -m "feat: dynamic office layout that grows with the agent count"
```

---

### Task 2: Follow-camera — `src/camera.js`

**Files:** Create `src/camera.js`; Test `test/camera.test.js`.

- [ ] **Step 1: Write the failing test — `test/camera.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampCamera, worldToScreen, screenToWorld } from '../src/camera.js';

test('camera centers on the player when there is room', () => {
  const cam = clampCamera(500, 500, 2000, 2000, 264, 168);
  assert.equal(cam.x, 500 - 132);
  assert.equal(cam.y, 500 - 84);
});

test('camera clamps at the world edges', () => {
  assert.deepEqual(clampCamera(0, 0, 2000, 2000, 264, 168), { x: 0, y: 0 });
  const far = clampCamera(5000, 5000, 2000, 2000, 264, 168);
  assert.equal(far.x, 2000 - 264);
  assert.equal(far.y, 2000 - 168);
});

test('camera centers a world smaller than the viewport (letterbox)', () => {
  const cam = clampCamera(50, 50, 100, 80, 264, 168);
  assert.equal(cam.x, (100 - 264) / 2);
  assert.equal(cam.y, (80 - 168) / 2);
});

test('worldToScreen and screenToWorld are inverses', () => {
  const cam = { x: 120, y: 40 };
  const s = worldToScreen(300, 200, cam);
  assert.deepEqual(s, { x: 180, y: 160 });
  assert.deepEqual(screenToWorld(s.x, s.y, cam), { x: 300, y: 200 });
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `../src/camera.js`).

- [ ] **Step 3: Implement `src/camera.js`**

```js
// Follow-camera offset (world px) + screen<->world transforms.
// "screen" here means viewport-logical px (the canvas backing), before any CSS scale.
import { clamp } from './geometry.js';

export function clampCamera(playerX, playerY, worldW, worldH, viewW, viewH) {
  const x = worldW <= viewW ? (worldW - viewW) / 2 : clamp(playerX - viewW / 2, 0, worldW - viewW);
  const y = worldH <= viewH ? (worldH - viewH) / 2 : clamp(playerY - viewH / 2, 0, worldH - viewH);
  return { x, y };
}

export function worldToScreen(wx, wy, cam) {
  return { x: wx - cam.x, y: wy - cam.y };
}

export function screenToWorld(sx, sy, cam) {
  return { x: sx + cam.x, y: sy + cam.y };
}
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/camera.js test/camera.test.js
git commit -m "feat: follow-camera offset + screen/world transforms"
```

---

### Task 3: Serve the new modules to the browser

The browser imports `layout.js`/`camera.js` from `/public/`; extend the server route that maps those names to `src/`.

**Files:** Modify `src/server.js`; Test `test/server.test.js` (extend).

- [ ] **Step 1: Write the failing test — append to `test/server.test.js`**

```js
test('serves the new pure modules (layout, camera) to the browser', async () => {
  for (const name of ['layout', 'camera']) {
    const res = await fetch(`${base}/public/${name}.js`);
    assert.equal(res.status, 200, `${name}.js should 200`);
    assert.match(res.headers.get('content-type'), /javascript/);
  }
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: the new test FAILS (404 for layout/camera).

- [ ] **Step 3: Modify `src/server.js`** — widen the pure-module route regex. Change:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world)\.js$/.test(url.pathname)) {
```

to:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world|layout|camera)\.js$/.test(url.pathname)) {
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js
git commit -m "feat: serve layout.js and camera.js modules to the browser"
```

---

### Task 4: Client — dynamic floor, follow-camera, sprint, click-to-pin

Rewrite `public/app.js` to size the world from the live cubicle count, render through a camera translate, sprint on Left Shift, and pin a detail panel on click. Verified visually with Playwright (no `node:test`).

**Files:** Modify `public/app.js` (full replacement below); Modify `public/style.css` (append).

- [ ] **Step 1: Replace `public/app.js` with**

```js
import { initialState, reduce } from '/lib/reducer.js';
import { clamp, nearestZone } from '/public/geometry.js';
import { HUMAN, HUMAN_PALETTE, GUY, guyPalette, expandGrid, gridSize } from '/public/sprites.js';
import { THEMES, DEFAULT_THEME } from '/public/world.js';
import { TILE, layout } from '/public/layout.js';
import { clampCamera, screenToWorld } from '/public/camera.js';

const canvas = document.getElementById('floor');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
ctx.imageSmoothingEnabled = false;
const VIEW_W = canvas.width;
const VIEW_H = canvas.height;
const CLAUDE_ORANGE = '#c8755a';
const SPX = 1;

let state = initialState();
let theme = DEFAULT_THEME;
let lay = layout(0);
let cam = { x: 0, y: 0 };
let pinned = null; // {kind:'claude'} | {kind:'cubicle', id}
const player = { x: lay.spawn.x, y: lay.spawn.y };
const keys = new Set();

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
  player.x = clamp(player.x + dx, TILE, lay.worldW - TILE);
  player.y = clamp(player.y + dy, TILE, lay.worldH - TILE);
}

function drawSprite(grid, palette, cx, footY) {
  const { w, h } = gridSize(grid);
  const ox = Math.round(cx - (w * SPX) / 2);
  const oy = Math.round(footY - h * SPX);
  for (const p of expandGrid(grid, palette)) { ctx.fillStyle = p.color; ctx.fillRect(ox + p.x * SPX, oy + p.y * SPX, SPX, SPX); }
}
const statusColor = (s) => (s === 'running' ? '#41d67c' : s === 'waiting' ? '#f2b134' : '#6b6b6b');
function drawDot(cx, topY, color) { ctx.fillStyle = color; ctx.fillRect(Math.round(cx) + 5, Math.round(topY) - 3, 3, 3); }
function room(t, rect, fill, edge, label) {
  ctx.fillStyle = fill; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  if (label) { ctx.fillStyle = t.text; ctx.font = '6px monospace'; ctx.textAlign = 'center'; ctx.fillText(label, rect.x + rect.w / 2, rect.y + 8); }
}

function render() {
  const t = THEMES[theme];
  lay = layout((state.cubicles || []).length);
  player.x = clamp(player.x, TILE, lay.worldW - TILE);
  player.y = clamp(player.y, TILE, lay.worldH - TILE);
  cam = clampCamera(player.x, player.y, lay.worldW, lay.worldH, VIEW_W, VIEW_H);

  ctx.fillStyle = '#14110d';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H); // letterbox behind a small world
  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  for (let y = 0; y < lay.worldH; y += TILE) {
    for (let x = 0; x < lay.worldW; x += TILE) {
      ctx.fillStyle = ((x / TILE + y / TILE) % 2 === 0) ? t.floorA : t.floorB;
      ctx.fillRect(x, y, TILE, TILE);
    }
  }
  ctx.strokeStyle = t.border; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, lay.worldW - 3, lay.worldH - 3);

  room(t, lay.claudeOffice, t.office, t.officeEdge, 'CLAUDE');
  const a = lay.claudeAnchor;
  drawSprite(GUY, guyPalette(CLAUDE_ORANGE), a.x, a.y + 16);
  drawDot(a.x, a.y - 16, statusColor(state.claude?.status));

  (state.cubicles || []).forEach((c, i) => {
    const s = lay.cubicleSlot(i);
    room(t, { x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h }, t.cube, t.cubeEdge, null);
    drawSprite(GUY, guyPalette(c.color), s.x, s.y + 10);
    drawDot(s.x, s.y - 12, statusColor(c.status));
  });

  drawSprite(HUMAN, HUMAN_PALETTE, player.x, player.y + 6);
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
  const cubs = state.cubicles || [];
  for (let i = 0; i < cubs.length; i++) {
    const s = lay.cubicleSlot(i);
    if (w.x >= s.x - s.w / 2 && w.x <= s.x + s.w / 2 && w.y >= s.y - s.h / 2 && w.y <= s.y + s.h / 2) { pinned = { kind: 'cubicle', id: cubs[i].agentId }; return; }
  }
  pinned = null;
});

// --- panels ---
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
  (state.cubicles || []).forEach((c, i) => { const s = lay.cubicleSlot(i); zones.push({ id: c.agentId, kind: 'cubicle', x: s.x, y: s.y, c }); });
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
function frame() { step(); render(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
```

- [ ] **Step 2: Append to `public/style.css`** — a close button for the pinned panel + a hint update

```css
#panel .closepin { margin-top: 8px; font: inherit; font-size: 11px; padding: 3px 9px; cursor: pointer;
  background: #1d1812; color: #f3ead9; border: 1px solid #4a2f18; border-radius: 6px; }
```

- [ ] **Step 3: Visual verification (Playwright)**

Start a server + mock loop, load the office, and confirm:

```bash
PORT=4319 node src/server.js & SRV=$!
sleep 0.6
( for i in $(seq 1 30); do node scripts/mock-feed.js >/dev/null 2>&1; sleep 4; done ) & FEED=$!
# In a browser / Playwright at http://localhost:4319 confirm:
#  - the floor renders and the camera follows the avatar (walk to an edge; the view scrolls)
#  - holding Left Shift roughly doubles walk speed
#  - clicking a cubicle opens a pinned panel with that agent's recent activity + a "close" button
#  - clicking Claude's office pins Claude's panel; clicking empty floor unpins
#  - as the mock spawns/clears agents, the floor grows/shrinks
#  - npm test still green
# cleanup: kill $SRV $FEED
```

Acceptance: camera follows, sprint works, click pins/unpins the correct actor with recent-activity, floor sizes to the agent count.

- [ ] **Step 4: Commit**

```bash
git add public/app.js public/style.css
git commit -m "feat: dynamic floor + follow-camera + sprint + click-to-inspect"
```

---

### Task 5: Trim `src/world.js` to themes only

The static layout now lives in `layout.js`; remove it from `world.js` (which keeps the theme palettes) and update its test.

**Files:** Modify `src/world.js`; Modify `test/world.test.js`.

- [ ] **Step 1: Replace `test/world.test.js` with**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DEFAULT_THEME } from '../src/world.js';

test('THEMES has the default Daylight with the required palette keys', () => {
  assert.equal(DEFAULT_THEME, 'day');
  const keys = ['floorA', 'floorB', 'border', 'office', 'officeEdge', 'cube', 'cubeEdge', 'text', 'panelBg', 'name'];
  for (const t of Object.keys(THEMES)) {
    for (const k of keys) assert.ok(k in THEMES[t], `theme ${t} missing ${k}`);
  }
  assert.equal(THEMES.day.name, 'Daylight');
});

test('there are four themes', () => {
  assert.deepEqual(Object.keys(THEMES).sort(), ['day', 'forest', 'night', 'synth']);
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: the world test still passes for THEMES, but if any removed-export test remained it would fail. (This step mainly guards the rewrite; expect PASS for the two tests above once Step 3 is done — run it now and confirm the OLD `test/world.test.js` is fully replaced.)

- [ ] **Step 3: Replace `src/world.js` with** (themes only — drop `TILE`, `COLS`, `ROWS`, `WORLD_W`, `WORLD_H`, `claudeOffice`, `claudeAnchor`, `cubicleSlot`, `MAX_CUBICLES`, `spawn`)

```js
// Theme palettes for the office. Floor/room layout lives in layout.js.

export const THEMES = {
  day:    { name: 'Daylight',    floorA: '#caa978', floorB: '#bd9d6c', border: '#4a2f18', office: '#9c6b3f', officeEdge: '#4a2f18', cube: '#7fa86b', cubeEdge: '#3c5230', text: '#2f2012', panelBg: '#fff3df' },
  night:  { name: 'After Hours', floorA: '#2a2f3d', floorB: '#252a38', border: '#11131c', office: '#383351', officeEdge: '#15121f', cube: '#2c3838', cubeEdge: '#15201f', text: '#e8dcc0', panelBg: '#241f30' },
  forest: { name: 'Forest',      floorA: '#6f8f57', floorB: '#647f4e', border: '#34421f', office: '#8a5a34', officeEdge: '#3a2410', cube: '#5a8f4a', cubeEdge: '#2f4a26', text: '#23311a', panelBg: '#fff1d8' },
  synth:  { name: 'Synthwave',   floorA: '#241142', floorB: '#1b0d33', border: '#ff5fc8', office: '#3a1a5a', officeEdge: '#ff5fc8', cube: '#16324f', cubeEdge: '#33e0ff', text: '#ffd9f3', panelBg: '#1a0f2e' },
};
export const DEFAULT_THEME = 'day';
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS (54-ish + new layout/camera/server tests; world test green).

- [ ] **Step 5: Commit**

```bash
git add src/world.js test/world.test.js
git commit -m "refactor: world.js keeps themes; layout moved to layout.js"
```

---

## Self-review (completed by author)

- **Spec coverage (Phase A):** dynamic floor → Task 1 (`layout`) + Task 4 (sized from live count). Follow-camera → Task 2 + Task 4 (translate). Sprint → Task 4. Click-to-inspect (pinned detail from the log) → Task 4. Module serving → Task 3. `world.js` trim (spec §4) → Task 5.
- **Placeholder scan:** none — complete code in every step.
- **Type/name consistency:** `layout(n)` returns `{tile,cols,rows,worldW,worldH,claudeOffice,claudeAnchor,spawn,doorPoint,cubicleSlot}` — consumed by `app.js` exactly (`lay.worldW`, `lay.cubicleSlot(i)`, `lay.claudeAnchor`, `lay.doorPoint` reserved for Plan B). `clampCamera`/`screenToWorld` signatures match `app.js` usage. `camera.js` imports `clamp` from `./geometry.js` (works in node and, served, in the browser). `app.js` imports `THEMES`/`DEFAULT_THEME` from `world.js` (kept) and `TILE`/`layout` from `layout.js`. Server route regex includes `layout|camera`. `state.cubicles[i].color`/`.agentId`/`.status`/`.tool` and `state.log[].actor/.kind/.tool` match the reducer's shapes.
- **Ordering note:** Task 4 stops importing the static `world.js` exports before Task 5 removes them, so the app is never left importing a deleted symbol across the committed sequence.

## Roadmap (next plans)

- **Plan B — Aliveness:** walk-cycle + idle bob (sprite frames in `sprites.js`), agents **walk in/out** via a client `actors` tween map (using `lay.doorPoint` + `src/anim.js` `lerp`/`ease`), a running "working" pulse, **ambient speech** (`src/ambient.js` `ambientLine(kind,status,tool,tick)`), and decor + drop-shadows.
- **Plan C — Customization:** avatar colors (shirt/hair) + office nameplate, persisted in `localStorage`, applied to the player palette and a nameplate; a small customize panel.
