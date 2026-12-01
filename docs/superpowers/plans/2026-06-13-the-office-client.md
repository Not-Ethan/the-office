# The Office — Plan 2: Office Client Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser "office" rendered on an HTML5 Canvas that connects to the Plan 1 server's `GET /events`, folds the stream through the **same** reducer, and draws the Pixel Cozy floor — your person avatar (WASD movement), the orange Claude critter in its office, and color-coded subagent cubicles that light up live — with proximity panels and the Daylight theme (plus 3 others).

**Architecture:** The server gains static-file serving so it can host the client and the shared `reducer.js`. The browser opens an `EventSource`; on `snapshot` it adopts the full state, on each `office` event it applies the shared `reduce(state, evt)` — so client and server derive identical state (including cubicle colors). Pure logic (geometry, sprite-grid expansion, world layout + themes) lives in small TDD'd modules reused by the browser; the canvas render/input layer is thin and verified visually (Playwright screenshot).

**Tech Stack:** Node.js + built-in `http`/`fs` (server static), browser ES modules + Canvas 2D (no game framework), zero runtime dependencies. Pure modules tested with `node:test`; the visual layer verified by screenshot.

**Builds on:** Plan 1 (merged) — `src/contract.js`, `src/reducer.js` (exports `initialState`, `reduce`, `pickColor`, `PALETTE`), `src/server.js` (`createServer`, routes `/hook` `/events` `/say` `/inbound` `/state`). Reference spec: `docs/superpowers/specs/2026-06-13-the-office-design.md` §6 (front-end) and §5 (cast/themes). Sprites reuse the approved mockup designs in `docs/mockups/`.

**File structure (this plan):**
- Modify `src/server.js` — add static serving for `public/` + `/lib/reducer.js`.
- Create `src/geometry.js` — `clamp`, `nearestZone` (pure).
- Create `src/sprites.js` — `HUMAN`, `GUY` pixel grids + `expandGrid`, `guyPalette`, `gridSize`, `HUMAN_PALETTE` (pure).
- Create `src/world.js` — floor dims, `claudeAnchor`, `cubicleSlot`, `spawn`, `THEMES`, `DEFAULT_THEME` (pure data + helpers).
- Create `public/index.html`, `public/style.css`, `public/app.js` — the office client.
- Tests: `test/geometry.test.js`, `test/sprites.test.js`, `test/world.test.js`; extend `test/server.test.js`.

**Conventions:** ESM throughout. `npm test` = `node --test`. Commit after every task.

---

### Task 1: Server serves the client (static `public/` + shared reducer)

**Files:**
- Modify: `src/server.js`
- Test: `test/server.test.js` (extend)

- [ ] **Step 1: Write the failing tests — append to `test/server.test.js`**

```js
test('GET / serves the office HTML', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /<canvas/);
});

test('GET /lib/reducer.js serves the shared reducer module', async () => {
  const res = await fetch(`${base}/lib/reducer.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.match(await res.text(), /export function reduce/);
});

test('GET /public/style.css serves CSS', async () => {
  const res = await fetch(`${base}/public/style.css`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /css/);
});

test('unknown path still 404s', async () => {
  const res = await fetch(`${base}/nope`);
  assert.equal(res.status, 404);
});
```

Note: these tests require `public/index.html` and `public/style.css` to exist. Create minimal placeholders now so Task 1 is self-contained; Task 5 fills them in:

```bash
mkdir -p public
printf '<!doctype html><meta charset=utf-8><title>The Office</title><canvas id="c"></canvas>\n' > public/index.html
printf '/* placeholder */\n' > public/style.css
```

- [ ] **Step 2: Run to verify the new tests fail**

Run: `npm test`
Expected: the 4 new tests FAIL (currently `/` → 404), existing 28 pass.

- [ ] **Step 3: Add static serving to `src/server.js`**

At the top, extend imports:

```js
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './contract.js';
import { initialState, reduce } from './reducer.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url)); // src/
const PUBLIC = path.join(ROOT, '..', 'public');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

async function serveFile(res, absPath) {
  try {
    const body = await readFile(absPath);
    res.writeHead(200, { 'content-type': TYPES[path.extname(absPath)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}
```

Then, inside the request handler, add these route branches **before** the final `res.writeHead(404).end();`:

```js
    if (req.method === 'GET' && url.pathname === '/') {
      return serveFile(res, path.join(PUBLIC, 'index.html'));
    }
    if (req.method === 'GET' && url.pathname === '/lib/reducer.js') {
      return serveFile(res, path.join(ROOT, 'reducer.js'));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/public/')) {
      const rel = url.pathname.slice('/public/'.length);
      const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
      return serveFile(res, path.join(PUBLIC, safe));
    }
```

- [ ] **Step 4: Run to verify all pass**

Run: `npm test`
Expected: PASS — 32 tests (28 + 4 new).

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js public/index.html public/style.css
git commit -m "feat: serve the office client and shared reducer from the server"
```

---

### Task 2: Geometry helpers (clamp + proximity)

**Files:**
- Create: `src/geometry.js`
- Test: `test/geometry.test.js`

- [ ] **Step 1: Write the failing test — `test/geometry.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, nearestZone } from '../src/geometry.js';

test('clamp bounds a value', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
});

test('nearestZone returns null when nothing is within radius', () => {
  const zones = [{ id: 'a', x: 100, y: 100 }];
  assert.equal(nearestZone(0, 0, zones, 20), null);
});

test('nearestZone returns the closest zone within radius', () => {
  const zones = [{ id: 'far', x: 100, y: 0 }, { id: 'near', x: 10, y: 0 }];
  const z = nearestZone(0, 0, zones, 50);
  assert.equal(z.id, 'near');
});

test('nearestZone includes a zone exactly at the radius edge', () => {
  const zones = [{ id: 'edge', x: 30, y: 40 }]; // distance 50
  assert.equal(nearestZone(0, 0, zones, 50).id, 'edge');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test` — Expected: FAIL (cannot find module `../src/geometry.js`).

- [ ] **Step 3: Implement `src/geometry.js`**

```js
// Pure geometry helpers for the office client.

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Nearest zone {id, x, y, ...} to (px, py) within `radius`, or null.
export function nearestZone(px, py, zones, radius) {
  let best = null;
  let bestD = radius * radius;
  for (const z of zones) {
    const dx = px - z.x;
    const dy = py - z.y;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      bestD = d;
      best = z;
    }
  }
  return best;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/geometry.js test/geometry.test.js
git commit -m "feat: geometry helpers (clamp, nearestZone) for the office client"
```

---

### Task 3: Sprites (pixel grids + expansion)

Encodes the approved mockup sprites as pixel grids and expands them to drawable pixels. No canvas here — pure data + a pure expand function (the canvas draw lives in `app.js`).

**Files:**
- Create: `src/sprites.js`
- Test: `test/sprites.test.js`

- [ ] **Step 1: Write the failing test — `test/sprites.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUMAN, GUY, HUMAN_PALETTE, guyPalette, expandGrid, gridSize } from '../src/sprites.js';

test('GUY grid is 12 wide and 10 tall', () => {
  assert.deepEqual(gridSize(GUY), { w: 12, h: 10 });
  for (const row of GUY) assert.equal(row.length, 12);
});

test('HUMAN grid is 10 wide and 13 tall', () => {
  assert.deepEqual(gridSize(HUMAN), { w: 10, h: 13 });
  for (const row of HUMAN) assert.equal(row.length, 10);
});

test('guyPalette maps body to the given color and eyes to dark', () => {
  const p = guyPalette('#3bb0a0');
  assert.equal(p.C, '#3bb0a0');
  assert.equal(p.e, '#191919');
});

test('expandGrid emits one pixel per non-blank cell with its color', () => {
  const grid = ['C.', '.e'];
  const px = expandGrid(grid, { C: '#fff', e: '#000' });
  assert.deepEqual(px, [
    { x: 0, y: 0, color: '#fff' },
    { x: 1, y: 1, color: '#000' },
  ]);
});

test('expandGrid skips characters not in the palette (blanks/dots)', () => {
  const px = expandGrid(['.. ', 'C..'], { C: '#abc' });
  assert.deepEqual(px, [{ x: 0, y: 1, color: '#abc' }]);
});

test('expanding GUY with a color yields a non-trivial pixel list', () => {
  const px = expandGrid(GUY, guyPalette('#e07ab0'));
  assert.ok(px.length > 40);
  assert.ok(px.every((p) => p.color === '#e07ab0' || p.color === '#191919'));
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test` — Expected: FAIL (cannot find module `../src/sprites.js`).

- [ ] **Step 3: Implement `src/sprites.js`**

```js
// Pixel-grid sprites (from the approved Pixel Cozy mockups) + pure expansion.
// '.' and ' ' are transparent. Other chars are palette keys.

export const HUMAN = [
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
  '.oPP..PPo.',
  '.obb..bbo.',
];

export const HUMAN_PALETTE = {
  o: '#2a1c10', h: '#7a4a22', k: '#f1c79b', e: '#20140a',
  S: '#3f73b3', P: '#36404b', b: '#241a10',
};

// The little Claude Code guy. 'C' = body color, 'e' = eyes.
export const GUY = [
  '.CCCCCCCCCC.',
  'CCCCCCCCCCCC',
  'CCeeCCCCeeCC',
  'CCeeCCCCeeCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  '.CCCCCCCCCC.',
  '..C.C..C.C..',
  '..C.C..C.C..',
];

export function guyPalette(color) {
  return { C: color, e: '#191919' };
}

export function gridSize(grid) {
  return { w: grid[0].length, h: grid.length };
}

export function expandGrid(grid, palette) {
  const out = [];
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]];
      if (color) out.push({ x, y, color });
    }
  }
  return out;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sprites.js test/sprites.test.js
git commit -m "feat: pixel-grid sprites (person + Claude critter) with pure expansion"
```

---

### Task 4: World layout + themes

Pure floor geometry and the theme palettes. No rendering — just where things are and what colors a theme uses.

**Files:**
- Create: `src/world.js`
- Test: `test/world.test.js`

- [ ] **Step 1: Write the failing test — `test/world.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TILE, COLS, ROWS, WORLD_W, WORLD_H,
  claudeOffice, claudeAnchor, cubicleSlot, MAX_CUBICLES, spawn,
  THEMES, DEFAULT_THEME,
} from '../src/world.js';

test('world dimensions derive from tiles', () => {
  assert.equal(WORLD_W, COLS * TILE);
  assert.equal(WORLD_H, ROWS * TILE);
});

test("claudeAnchor sits inside Claude's office rect", () => {
  const a = claudeAnchor();
  assert.ok(a.x > claudeOffice.x && a.x < claudeOffice.x + claudeOffice.w);
  assert.ok(a.y > claudeOffice.y && a.y < claudeOffice.y + claudeOffice.h);
});

test('there are 6 cubicle slots, all distinct and inside the floor', () => {
  assert.equal(MAX_CUBICLES, 6);
  const seen = new Set();
  for (let i = 0; i < MAX_CUBICLES; i++) {
    const s = cubicleSlot(i);
    assert.ok(s.x > 0 && s.x < WORLD_W && s.y > 0 && s.y < WORLD_H);
    seen.add(`${s.x},${s.y}`);
  }
  assert.equal(seen.size, MAX_CUBICLES);
});

test('spawn point is inside the floor', () => {
  assert.ok(spawn.x > 0 && spawn.x < WORLD_W && spawn.y > 0 && spawn.y < WORLD_H);
});

test('THEMES has the default Daylight with the required palette keys', () => {
  assert.equal(DEFAULT_THEME, 'day');
  const keys = ['floorA', 'floorB', 'border', 'office', 'officeEdge', 'cube', 'cubeEdge', 'text', 'panelBg', 'name'];
  for (const t of Object.keys(THEMES)) {
    for (const k of keys) assert.ok(k in THEMES[t], `theme ${t} missing ${k}`);
  }
  assert.equal(THEMES.day.name, 'Daylight');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test` — Expected: FAIL (cannot find module `../src/world.js`).

- [ ] **Step 3: Implement `src/world.js`**

```js
// Pure floor layout + theme palettes (logical pixels; the client scales up).

export const TILE = 12;
export const COLS = 22;
export const ROWS = 14;
export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;

// Claude's office: a room in the top-left (rect in logical px).
export const claudeOffice = { x: 1 * TILE, y: 1 * TILE, w: 7 * TILE, h: 6 * TILE };
export function claudeAnchor() {
  return { x: claudeOffice.x + claudeOffice.w / 2, y: claudeOffice.y + claudeOffice.h / 2 };
}

// Player spawn (lower hallway).
export const spawn = { x: 5 * TILE, y: 11 * TILE };

// Six cubicle slots on the right, 2 columns x 3 rows.
const CUBE_COLS = 2;
const CUBE_ROWS = 3;
const CUBE_X0 = 13 * TILE;
const CUBE_Y0 = 1 * TILE;
const CUBE_DX = 4 * TILE;
const CUBE_DY = 4 * TILE;
export const MAX_CUBICLES = CUBE_COLS * CUBE_ROWS;

export function cubicleSlot(i) {
  const col = i % CUBE_COLS;
  const row = Math.floor(i / CUBE_COLS);
  return {
    x: CUBE_X0 + col * CUBE_DX + CUBE_DX / 2,
    y: CUBE_Y0 + row * CUBE_DY + CUBE_DY / 2,
    w: CUBE_DX - TILE,
    h: CUBE_DY - TILE,
  };
}

export const THEMES = {
  day:    { name: 'Daylight',    floorA: '#caa978', floorB: '#bd9d6c', border: '#4a2f18', office: '#9c6b3f', officeEdge: '#4a2f18', cube: '#7fa86b', cubeEdge: '#3c5230', text: '#2f2012', panelBg: '#fff3df' },
  night:  { name: 'After Hours', floorA: '#2a2f3d', floorB: '#252a38', border: '#11131c', office: '#383351', officeEdge: '#15121f', cube: '#2c3838', cubeEdge: '#15201f', text: '#e8dcc0', panelBg: '#241f30' },
  forest: { name: 'Forest',      floorA: '#6f8f57', floorB: '#647f4e', border: '#34421f', office: '#8a5a34', officeEdge: '#3a2410', cube: '#5a8f4a', cubeEdge: '#2f4a26', text: '#23311a', panelBg: '#fff1d8' },
  synth:  { name: 'Synthwave',   floorA: '#241142', floorB: '#1b0d33', border: '#ff5fc8', office: '#3a1a5a', officeEdge: '#ff5fc8', cube: '#16324f', cubeEdge: '#33e0ff', text: '#ffd9f3', panelBg: '#1a0f2e' },
};
export const DEFAULT_THEME = 'day';
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/world.js test/world.test.js
git commit -m "feat: pure world layout + theme palettes for the office"
```

---

### Task 5: The office client (canvas render + movement + proximity + themes)

The browser app. Pure-logic dependencies (geometry, sprites, world, reducer) are imported as ES modules served by the server. Verification is **visual** (run + screenshot), not `node:test`.

**Files:**
- Create: `public/index.html` (replace placeholder)
- Create: `public/style.css` (replace placeholder)
- Create: `public/app.js`

- [ ] **Step 1: Write `public/index.html`**

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Office</title>
<link rel="stylesheet" href="/public/style.css">
</head>
<body>
  <div id="stage">
    <canvas id="floor" width="264" height="168"></canvas>
    <div id="panel" class="hidden"></div>
  </div>
  <div id="hud">
    <span id="hint">WASD / arrows to walk · approach a room to inspect</span>
    <span id="themes"></span>
  </div>
  <script type="module" src="/public/app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `public/style.css`**

```css
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: #14110d; color: #f3ead9;
  font-family: ui-monospace, "Courier New", monospace; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 14px; }
#stage { position: relative; }
#floor { image-rendering: pixelated; width: 792px; height: 504px;
  border-radius: 10px; box-shadow: 0 12px 40px rgba(0,0,0,.5); display: block; }
#panel { position: absolute; right: 10px; bottom: 10px; width: 260px; max-height: 220px; overflow: auto;
  padding: 12px 14px; border-radius: 10px; font-size: 12px; line-height: 1.45;
  background: rgba(20,16,12,.92); border: 1px solid #4a2f18; }
#panel.hidden { display: none; }
#panel h3 { margin: 0 0 6px; font-size: 14px; }
#panel .k { opacity: .6; }
#hud { display: flex; gap: 18px; align-items: center; font-size: 12px; opacity: .85; }
#themes button { font: inherit; font-size: 11px; margin-left: 6px; padding: 3px 8px; cursor: pointer;
  background: #1d1812; color: #f3ead9; border: 1px solid #4a2f18; border-radius: 6px; }
#themes button.active { border-color: #e0a85e; color: #ffdca0; }
```

- [ ] **Step 3: Write `public/app.js`**

```js
import { initialState, reduce } from '/lib/reducer.js';
import { clamp, nearestZone } from '/public/geometry.js';
import { HUMAN, HUMAN_PALETTE, GUY, guyPalette, expandGrid, gridSize } from '/public/sprites.js';
import {
  TILE, WORLD_W, WORLD_H, claudeOffice, claudeAnchor, cubicleSlot, spawn, THEMES, DEFAULT_THEME,
} from '/public/world.js';

const canvas = document.getElementById('floor');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
ctx.imageSmoothingEnabled = false;

const CLAUDE_ORANGE = '#c8755a';
const SPX = 1; // sprite pixel size in logical px

let state = initialState();
let theme = DEFAULT_THEME;
const player = { x: spawn.x, y: spawn.y };
const keys = new Set();

// --- live state via SSE (same reducer as the server) ---
const es = new EventSource('/events');
es.addEventListener('snapshot', (e) => { state = JSON.parse(e.data); });
es.addEventListener('office', (e) => { state = reduce(state, JSON.parse(e.data)); });

// --- input ---
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function step() {
  const sp = 1.4;
  let dx = 0, dy = 0;
  if (keys.has('arrowup') || keys.has('w')) dy -= sp;
  if (keys.has('arrowdown') || keys.has('s')) dy += sp;
  if (keys.has('arrowleft') || keys.has('a')) dx -= sp;
  if (keys.has('arrowright') || keys.has('d')) dx += sp;
  player.x = clamp(player.x + dx, TILE, WORLD_W - TILE);
  player.y = clamp(player.y + dy, TILE, WORLD_H - TILE);
}

// --- drawing ---
function drawSprite(grid, palette, cx, footY) {
  const { w, h } = gridSize(grid);
  const ox = Math.round(cx - (w * SPX) / 2);
  const oy = Math.round(footY - h * SPX);
  for (const p of expandGrid(grid, palette)) {
    ctx.fillStyle = p.color;
    ctx.fillRect(ox + p.x * SPX, oy + p.y * SPX, SPX, SPX);
  }
}

function statusColor(s) { return s === 'running' ? '#41d67c' : s === 'waiting' ? '#f2b134' : '#6b6b6b'; }

function drawDot(cx, topY, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(cx) + 5, Math.round(topY) - 3, 3, 3);
}

function room(t, rect, fill, edge, label) {
  ctx.fillStyle = fill;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  if (label) { ctx.fillStyle = t.text; ctx.font = '6px monospace'; ctx.textAlign = 'center';
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + 8); }
}

function render() {
  const t = THEMES[theme];
  // floor checker
  for (let y = 0; y < WORLD_H; y += TILE) {
    for (let x = 0; x < WORLD_W; x += TILE) {
      ctx.fillStyle = ((x / TILE + y / TILE) % 2 === 0) ? t.floorA : t.floorB;
      ctx.fillRect(x, y, TILE, TILE);
    }
  }
  ctx.strokeStyle = t.border; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, WORLD_W - 3, WORLD_H - 3);

  // Claude's office + cubicles
  room(t, claudeOffice, t.office, t.officeEdge, 'CLAUDE');
  const a = claudeAnchor();
  drawSprite(GUY, guyPalette(CLAUDE_ORANGE), a.x, a.y + 16);
  drawDot(a.x, a.y - 16, statusColor(state.claude?.status));

  state.cubicles?.forEach((c, i) => {
    const slot = cubicleSlot(i);
    room(t, { x: slot.x - slot.w / 2, y: slot.y - slot.h / 2, w: slot.w, h: slot.h }, t.cube, t.cubeEdge, null);
    drawSprite(GUY, guyPalette(c.color), slot.x, slot.y + 10);
    drawDot(slot.x, slot.y - 12, statusColor(c.status));
  });

  // player
  drawSprite(HUMAN, HUMAN_PALETTE, player.x, player.y + 6);

  updatePanel(t);
}

// --- proximity panel ---
function zones() {
  const a = claudeAnchor();
  const zs = [{ id: 'claude', kind: 'claude', x: a.x, y: a.y }];
  state.cubicles?.forEach((c, i) => { const s = cubicleSlot(i); zs.push({ id: c.agentId, kind: 'cubicle', x: s.x, y: s.y, c }); });
  return zs;
}

function updatePanel() {
  const z = nearestZone(player.x, player.y, zones(), 26);
  if (!z) { panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden');
  if (z.kind === 'claude') {
    const cl = state.claude || {};
    panel.innerHTML = `<h3>🟧 Claude</h3>
      <div><span class="k">status</span> ${cl.status ?? '-'}${cl.tool ? ' · ' + cl.tool : ''}</div>
      <div><span class="k">last prompt</span> ${esc(cl.lastPrompt) || '-'}</div>
      <div><span class="k">last reply</span> ${esc(cl.lastReply) || '-'}</div>`;
  } else {
    const c = z.c;
    panel.innerHTML = `<h3 style="color:${c.color}">subagent ${esc(c.agentId)}</h3>
      <div><span class="k">status</span> ${c.status}</div>
      <div><span class="k">tool</span> ${c.tool ?? '—'}</div>`;
  }
}

function esc(s) { return s == null ? '' : String(s).replace(/[<>&]/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[m])); }

// --- theme switcher ---
const themesEl = document.getElementById('themes');
for (const key of Object.keys(THEMES)) {
  const b = document.createElement('button');
  b.textContent = THEMES[key].name;
  b.className = key === theme ? 'active' : '';
  b.onclick = () => { theme = key; [...themesEl.children].forEach((c) => c.classList.remove('active')); b.classList.add('active'); };
  themesEl.appendChild(b);
}

// --- loop ---
function frame() { step(); render(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
```

- [ ] **Step 4: Make the pure modules importable by the browser**

`app.js` imports `geometry.js`, `sprites.js`, `world.js` from `/public/`, but they live in `src/`. Add three server routes that map `/public/{geometry,sprites,world}.js` to the `src/` files (these modules have no Node-only deps, so they run in the browser unchanged). In `src/server.js`, **before** the generic `/public/` static branch, add:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world)\.js$/.test(url.pathname)) {
      const name = url.pathname.slice('/public/'.length);
      return serveFile(res, path.join(ROOT, name));
    }
```

- [ ] **Step 5: Visual verification (run + screenshot)**

Start the server and a mock loop, then load the page and screenshot it:

```bash
PORT=4319 node src/server.js & SRV=$!
sleep 0.6
( for i in $(seq 1 30); do OFFICE_URL=http://localhost:4319 node scripts/mock-feed.js >/dev/null 2>&1; sleep 4; done ) & FEED=$!
# open http://localhost:4319 in a browser (or Playwright) and confirm:
#   - the Daylight floor renders with Claude's office (orange critter) + up to 6 colored cubicles
#   - cubicle status dots change as the mock loop replays (green/amber/grey)
#   - WASD moves the person avatar; approaching a room opens the inspect panel
#   - the theme buttons switch palettes
# when done:  kill $SRV $FEED
```

Acceptance: the office renders, the person walks, cubicles reflect live state with correct identity colors (a1 teal `#3bb0a0`, a2 green `#6bbf59`), proximity panel shows the approached room's details, themes switch.

- [ ] **Step 6: Commit**

```bash
git add src/server.js public/index.html public/style.css public/app.js
git commit -m "feat: canvas office client — render, movement, proximity panels, themes"
```

---

## Self-review (completed by author)

- **Spec coverage (§6):** Canvas 2D render loop (Task 5), fixed camera / floor fits viewport (264×168 logical, CSS-scaled ×3), WASD movement with bounds clamp (Task 2 + 5), enter/exit proximity panels via `nearestZone` (Task 2 + 5), sprite-sheet-equivalent via pixel grids + `expandGrid` (Task 3) with per-identity tint through `guyPalette`, `image-rendering: pixelated` at integer scale (CSS), SSE transport reusing the shared reducer (Task 1 + 5), Daylight default + 3 themes (Task 4 + 5). §5 cast: person = player, orange critter = Claude, palette-colored critters = subagents.
- **Placeholder scan:** none — all files have complete code; Task 1 placeholders for `public/index.html`/`style.css` are explicitly replaced in Task 5.
- **Type/name consistency:** `reduce`/`initialState` imported from `/lib/reducer.js` match Plan 1's exports; cubicle shape `{agentId, color, status, tool}` consumed in `app.js` matches the reducer; `expandGrid`/`gridSize`/`guyPalette`/`HUMAN`/`GUY`/`HUMAN_PALETTE` names match between `sprites.js` and `app.js`; `cubicleSlot`/`claudeAnchor`/`THEMES`/`DEFAULT_THEME`/`TILE`/`WORLD_W`/`WORLD_H`/`spawn`/`claudeOffice` names match between `world.js` and `app.js`; server route regex for `/public/(geometry|sprites|world).js` precedes the generic `/public/` branch so it wins.
- **Scope:** observation-only client (no drive/Office-Mode UI — that's Plan 3); SSE reconnect/`Last-Event-ID` replay deferred to Plan 3 (noted in Plan 1 final review).

## Roadmap (next plan)

- **Plan 3 — Real integration + drive:** the Claude Code plugin (`.claude-plugin/plugin.json` + `skills/office` + `hooks/hooks.json` posting to `/hook`, configured at session start per the Spike B finding), the `Stop`→transcript→`/hook` reply bridge, and **Foreground Office Mode** (the `/office` skill loop draining `/inbound`, with a "talk to Claude" box in the client posting `/say`). Honors the §3.2 Agent-SDK re-convene gate.
