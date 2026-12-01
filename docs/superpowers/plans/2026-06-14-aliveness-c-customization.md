# The Office, Alive — Plan C: Customization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user personalize their avatar — pick **shirt** and **hair** colors and a **name** — applied to the player sprite + a name tag above it, and persisted in `localStorage` so it survives reloads.

**Architecture:** A new pure module `src/customize.js` holds the defaults, a `sanitizeCustom` validator, and `playerPalette(base, custom)` which merges color overrides into the human palette. `public/app.js` loads/saves the customization via `localStorage`, draws the player with the customized palette + a name tag, and wires a small customize panel (a ⚙ button + three inputs). Server/reducer unchanged.

**Tech Stack:** Node `http`, browser ES modules + Canvas 2D, zero deps. The pure module is `node:test`-tested; the panel/persistence is verified by driving the real office with Playwright.

**Builds on:** the merged office incl. Plans A & B. Reuses `src/sprites.js` (`HUMAN_PALETTE`), `public/app.js`. Spec: `docs/superpowers/specs/2026-06-13-office-aliveness-design.md` §5 (Customization).

**File structure (this plan):**
- Create `src/customize.js` — `CUSTOM_DEFAULTS`, `sanitizeCustom`, `playerPalette`.
- Modify `src/server.js` — serve `customize.js`.
- Modify `public/index.html`, `public/style.css`, `public/app.js` — the customize panel + apply.
- Tests: `test/customize.test.js`; extend `test/server.test.js`.

**Conventions:** ESM, `npm test` = `node --test`, commit per task.

---

### Task 1: `src/customize.js`

**Files:** Create `src/customize.js`; Test `test/customize.test.js`.

- [ ] **Step 1: Write the failing test — `test/customize.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOM_DEFAULTS, sanitizeCustom, playerPalette } from '../src/customize.js';

test('defaults are a 6-hex shirt + hair and a non-empty name', () => {
  assert.match(CUSTOM_DEFAULTS.shirt, /^#[0-9a-fA-F]{6}$/);
  assert.match(CUSTOM_DEFAULTS.hair, /^#[0-9a-fA-F]{6}$/);
  assert.ok(CUSTOM_DEFAULTS.name.length > 0);
});

test('sanitizeCustom fills defaults for missing/garbage input', () => {
  assert.deepEqual(sanitizeCustom(null), CUSTOM_DEFAULTS);
  assert.deepEqual(sanitizeCustom({}), CUSTOM_DEFAULTS);
  assert.deepEqual(sanitizeCustom('nope'), CUSTOM_DEFAULTS);
});

test('sanitizeCustom keeps valid hex colors and rejects bad ones', () => {
  const c = sanitizeCustom({ shirt: '#abcdef', hair: 'red', name: 'Ada' });
  assert.equal(c.shirt, '#abcdef');
  assert.equal(c.hair, CUSTOM_DEFAULTS.hair); // "red" is not 6-hex
  assert.equal(c.name, 'Ada');
});

test('sanitizeCustom clamps name to 16 chars and falls back when empty', () => {
  assert.equal(sanitizeCustom({ name: 'x'.repeat(40) }).name.length, 16);
  assert.equal(sanitizeCustom({ name: '' }).name, CUSTOM_DEFAULTS.name);
  assert.equal(sanitizeCustom({ name: 42 }).name, CUSTOM_DEFAULTS.name);
});

test('playerPalette overrides shirt (S) and hair (h), keeps the rest', () => {
  const base = { o: '#000', h: '#111', k: '#222', e: '#333', S: '#444', P: '#555', b: '#666' };
  const p = playerPalette(base, { shirt: '#ff0000', hair: '#00ff00', name: 'Z' });
  assert.equal(p.S, '#ff0000');
  assert.equal(p.h, '#00ff00');
  assert.equal(p.o, '#000'); // untouched
  assert.equal(p.P, '#555');
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `../src/customize.js`).

- [ ] **Step 3: Implement `src/customize.js`**

```js
// Avatar customization: defaults, validation, and palette application. Pure (no DOM).

export const CUSTOM_DEFAULTS = { shirt: '#3f73b3', hair: '#7a4a22', name: 'you' };

export function sanitizeCustom(c) {
  const o = c && typeof c === 'object' ? c : {};
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const name = (typeof o.name === 'string' ? o.name.slice(0, 16) : '') || CUSTOM_DEFAULTS.name;
  return { shirt: hex(o.shirt, CUSTOM_DEFAULTS.shirt), hair: hex(o.hair, CUSTOM_DEFAULTS.hair), name };
}

export function playerPalette(base, custom) {
  const c = sanitizeCustom(custom);
  return { ...base, S: c.shirt, h: c.hair };
}
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/customize.js test/customize.test.js
git commit -m "feat: avatar customization (defaults, sanitize, palette apply)"
```

---

### Task 2: Serve `customize.js` to the browser

**Files:** Modify `src/server.js`; Test `test/server.test.js` (extend).

- [ ] **Step 1: Append to `test/server.test.js`**

```js
test('serves customize.js to the browser', async () => {
  const res = await fetch(`${base}/public/customize.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
});
```

- [ ] **Step 2: Run to verify it fails** — Run: `npm test` — Expected: the new test FAILS (404).

- [ ] **Step 3: Modify `src/server.js`** — widen the route regex. Change:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world|layout|camera|ambient)\.js$/.test(url.pathname)) {
```

to:

```js
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world|layout|camera|ambient|customize)\.js$/.test(url.pathname)) {
```

- [ ] **Step 4: Run to verify it passes** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js
git commit -m "feat: serve customize.js module to the browser"
```

---

### Task 3: Client — the customize panel + applied avatar

Add a ⚙ customize panel (shirt color, hair color, name), apply the chosen palette + a name tag to the player, and persist to `localStorage`. Verified visually with Playwright.

**Files:** Modify `public/index.html`, `public/style.css`, `public/app.js`.

- [ ] **Step 1: `public/index.html`** — add the ⚙ button to `#hud` (right after `<span id="themes"></span>`):

```html
    <button id="customizeBtn" title="customize your avatar">⚙</button>
```

…and add the panel just before the closing `</body>` (after the `<script ...>` line is fine too, but put it before the script tag):

```html
  <div id="customize" class="hidden">
    <div class="row"><label>shirt</label><input type="color" id="cShirt"></div>
    <div class="row"><label>hair</label><input type="color" id="cHair"></div>
    <div class="row"><label>name</label><input type="text" id="cName" maxlength="16"></div>
  </div>
```

- [ ] **Step 2: `public/style.css`** — append:

```css
#customizeBtn { font: inherit; font-size: 13px; margin-left: 8px; padding: 3px 8px; cursor: pointer;
  background: #1d1812; color: #f3ead9; border: 1px solid #4a2f18; border-radius: 6px; }
#customize { position: fixed; right: 16px; bottom: 56px; z-index: 5;
  background: rgba(20,16,12,.96); border: 1px solid #4a2f18; border-radius: 10px;
  padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; font-size: 12px; }
#customize.hidden { display: none; }
#customize .row { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
#customize input[type=text] { font: inherit; font-size: 12px; width: 110px; padding: 3px 6px;
  background: #14110d; color: #f3ead9; border: 1px solid #4a2f18; border-radius: 5px; }
#customize input[type=color] { width: 42px; height: 22px; padding: 0; border: 1px solid #4a2f18;
  background: none; cursor: pointer; }
```

- [ ] **Step 3: `public/app.js`** — four edits.

(a) Add the import right after the ambient import. Change:

```js
import { ambientLine } from '/public/ambient.js';
```

to:

```js
import { ambientLine } from '/public/ambient.js';
import { CUSTOM_DEFAULTS, sanitizeCustom, playerPalette } from '/public/customize.js';
```

(b) Add the customization state + helpers right after:

```js
const player = { x: lay.spawn.x, y: lay.spawn.y, moving: false };
const keys = new Set();
```

insert:

```js
let custom = loadCustom();
function loadCustom() { try { return sanitizeCustom(JSON.parse(localStorage.getItem('office-custom') || '{}')); } catch { return { ...CUSTOM_DEFAULTS }; } }
function saveCustom() { try { localStorage.setItem('office-custom', JSON.stringify(custom)); } catch { /* ignore */ } }
```

(c) Apply the custom palette + name tag to the player. Change the player block:

```js
  // player: walk-cycle while moving, idle bob when still
  const pframe = player.moving && Math.floor(nowMs / 150) % 2 === 0 ? HUMAN_WALK : HUMAN;
  shadow(player.x, player.y + 6);
  drawSprite(pframe, HUMAN_PALETTE, player.x, player.y + 6 + (player.moving ? 0 : idleBob(7)));
```

to:

```js
  // player: walk-cycle while moving, idle bob when still; customized palette + name tag
  const pframe = player.moving && Math.floor(nowMs / 150) % 2 === 0 ? HUMAN_WALK : HUMAN;
  const pbobY = player.moving ? 0 : idleBob(7);
  shadow(player.x, player.y + 6);
  drawSprite(pframe, playerPalette(HUMAN_PALETTE, custom), player.x, player.y + 6 + pbobY);
  bubble(player.x, player.y - 8 + pbobY, custom.name);
```

(d) Wire the panel. Add right before the `// --- loop ---` section:

```js
// --- customization panel ---
const cBtn = document.getElementById('customizeBtn');
const cPanel = document.getElementById('customize');
const cShirt = document.getElementById('cShirt');
const cHair = document.getElementById('cHair');
const cName = document.getElementById('cName');
cShirt.value = custom.shirt;
cHair.value = custom.hair;
cName.value = custom.name;
cBtn.addEventListener('click', () => cPanel.classList.toggle('hidden'));
function onCustomChange() {
  custom = sanitizeCustom({ shirt: cShirt.value, hair: cHair.value, name: cName.value });
  saveCustom();
}
for (const el of [cShirt, cHair, cName]) el.addEventListener('input', onCustomChange);
```

- [ ] **Step 4: Visual verification (Playwright)**

```bash
PORT=4319 node src/server.js & SRV=$!
sleep 0.6
# At http://localhost:4319 confirm:
#  - a ⚙ button is in the HUD; clicking it opens the customize panel (shirt/hair color pickers + name field)
#  - changing the shirt color recolors the player's shirt live; changing hair recolors the hair
#  - typing a name shows it as a tag above the player avatar
#  - reload the page -> the chosen colors + name PERSIST (localStorage)
#  - node --check public/app.js is clean; npm test green
# cleanup: kill $SRV
```

Acceptance: the panel toggles, color/name changes apply live to the player + name tag, and they persist across a reload.

- [ ] **Step 5: Commit**

```bash
git add public/index.html public/style.css public/app.js
git commit -m "feat: customize panel — avatar shirt/hair colors + name, persisted"
```

---

## Self-review (completed by author)

- **Spec coverage (§5 Customization):** shirt/hair colors → Task 1 (`playerPalette`) + Task 3 (color inputs apply to player). name/nameplate → Task 3 (text input → name tag above the avatar via `bubble`). persistence → Task 3 (`localStorage` load/save). serving the module → Task 2.
- **Placeholder scan:** none — complete code in every step.
- **Type/name consistency:** `CUSTOM_DEFAULTS`/`sanitizeCustom`/`playerPalette` defined in Task 1, imported + used in Task 3; `custom = sanitizeCustom(...)` shape `{shirt,hair,name}` consistent; `playerPalette(HUMAN_PALETTE, custom)` overrides `S`/`h` keys that exist in `HUMAN_PALETTE`; the panel element ids (`customizeBtn`, `customize`, `cShirt`, `cHair`, `cName`) match between `index.html` and `app.js`; server route regex includes `customize`.
- **Robustness:** `loadCustom`/`saveCustom` are try/caught (private-mode / disabled localStorage degrade to defaults); `sanitizeCustom` rejects bad hex and over-long names, so a tampered `localStorage` value can't break rendering.

## Roadmap

That completes the "Office, Alive" enhancement (Plans A–C). Possible futures (not planned): multiplayer (peer offices), SSE reconnect replay, per-subagent live tool fidelity (Spike B follow-up), sound, walk-in/out for Claude, a minimap/zoom-out.
