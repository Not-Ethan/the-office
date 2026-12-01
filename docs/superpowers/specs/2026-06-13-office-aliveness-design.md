# The Office, Alive — Design Spec

**Date:** 2026-06-13
**Status:** Draft for review
**Builds on:** the working office MVP (`docs/superpowers/specs/2026-06-13-the-office-design.md`, Plans 1–3, all merged).

---

## 1. Goal

Make the office feel like a real, living place and more fun to be in: a floor that grows
with the work, a camera you roam with, agents that walk in and out and chatter while they
work, and a few touches of polish and personalization. This is an **enhancement of the
existing canvas client** — no change to the server, reducer, or hooks.

## 2. Scope

**In:**
- **Dynamic floor** — the office grows/shrinks with the number of *active* agents.
- **Follow-camera** — the view follows your avatar across a floor larger than the screen.
- **Sprint** — hold **Left Shift** to move ~2× faster.
- **Click to inspect** — click a cubicle or Claude's office to open a **pinned** detail view
  (that actor's recent activity), distinct from the auto proximity peek.
- **Aliveness:** walk-cycle + idle bob animation; agents **walk in** on spawn and **walk out**
  on finish; a subtle "working" pulse; **ambient speech bubbles** (short canned chatter, tuned
  to status/tool); decor (desks, plants, rug, door, windows) + soft drop-shadows for depth.
- **Customization (light):** set your avatar's colors (shirt/hair) and an office nameplate,
  saved in `localStorage`.

**Out (deliberately):**
- Full Claude replies as speech bubbles (too long — ambient chatter replaces this).
- Sound (not requested).
- Decor placement / layout editing, multiplayer, isometric/3D (future, if ever).

## 3. Decisions

- **Camera: follow-camera** (chosen over zoom-to-fit). The viewport is a fixed window into a
  larger world, centered on the player and clamped to world bounds (centered when the world is
  smaller than the viewport). A bird's-eye "zoom out / minimap" is a possible future add, not in
  scope.
- **Customization** is scoped to avatar colors + nameplate for now.
- **Server/reducer unchanged.** The reducer already supports unlimited agents; everything here
  is client-side. The client **diffs the cubicle list** frame-to-frame to drive walk-in/out and
  dynamic sizing.

## 4. Architecture

All changes live in the client (`public/`) plus the pure modules under `src/` that the client
imports. New work is factored into small **pure, TDD'd** modules; the visual/animation/input
layer is thin and verified by driving the real office with Playwright.

| Unit | Responsibility | Test |
|---|---|---|
| `src/layout.js` (new) | Given active-cubicle count `n` → world size, `claudeOffice` rect, `cubicleSlot(i)`, `spawn`, `doorPoint`. Replaces the fixed 6-slot layout in `world.js`. | `node:test` |
| `src/camera.js` (new) | `cameraOffset(player, world, viewport)` → clamped `{x,y}`; `screenToWorld` / `worldToScreen` transforms. | `node:test` |
| `src/ambient.js` (new) | `ambientLine(actorKind, status, tool, tick)` → a short canned line from the matching pool (deterministic by `tick`). | `node:test` |
| `src/anim.js` (new) | pure helpers: `lerp`, `easeOutCubic`, a `tween(from,to,t)` for walk-in/out and bob. | `node:test` |
| `src/sprites.js` (modify) | add a 2nd walk frame for `HUMAN` and `GUY` (legs alternated); small decor grids (desk, plant). | `node:test` (grid sizes) |
| `src/world.js` (modify/retire) | theme palettes stay; fixed-layout constants move to `layout.js`. | `node:test` |
| `public/app.js` (modify) | integrate camera, sprint, click hit-test + pinned panel, the `actors` animation map (walk-in/out, bob, frame cycling, pulse), ambient bubbles, decor + shadows, customization. | Playwright |
| `public/index.html` / `style.css` (modify) | pinned detail panel, customization panel + toggle, nameplate. | Playwright |

**Client `actors` model (animation state, app.js).** A map keyed by `agentId` (plus `claude`,
`you`): `{ x, y, targetX, targetY, frame, phase }` where `phase ∈ entering | settled | leaving`.
Each frame: diff `state.cubicles` against the map — new id → spawn an actor at `doorPoint` with
`phase: entering` tweening to its slot; an id whose status went `idle` (subagent_stop) → set
`phase: leaving` tweening to `doorPoint`, then remove and recompute the dynamic floor. Settled
actors sit in their slot with idle bob; moving actors (you) cycle walk frames.

## 5. Feature designs

- **Dynamic floor:** active cubicles laid out in a growing grid beside the hallway; `layout(n)`
  returns world bounds + slot positions; world grows to fit and shrinks (to a comfortable
  minimum) as agents depart. Camera handles the rest.
- **Follow-camera:** render offsets every draw by `-cam.x,-cam.y`; backing canvas stays the
  viewport's logical size (CSS-scaled ×N, `image-rendering: pixelated`). Player clamped to world.
- **Sprint:** `keys.has('shift')` → speed ×2 (base ~1.4 → ~2.8).
- **Click to inspect:** on canvas click, `screenToWorld` the cursor, hit-test room rects; set
  `pinned = {kind:'claude'|'cubicle', id}`; render a pinned panel built from `state.log` filtered
  to that actor (recent tools/events; for Claude, recent prompt/reply). Click empty / a close
  button to unpin. Proximity peek still works when nothing is pinned.
- **Walk animation:** 2-frame walk-cycle (toggle ~150ms while moving) + idle bob (`sin`-offset a
  pixel or two when settled). Applies to you and to agents during walk-in/out.
- **Working pulse:** a running agent's status dot (or a tiny "⋯") pulses to signal activity.
- **Walk-in/out:** tweened via `anim.js` over ~0.5–0.7s, `easeOutCubic`.
- **Ambient speech:** a small bubble above each actor shows `ambientLine(kind,status,tool,tick)`,
  cycling every few seconds; pools are short and themed (running+`Grep` → "grep…/scanning…";
  idle → "zzz/…"; Claude → "thinking…/hmm…"). Bubbles fade in/out; never block the view.
- **Decor + depth:** desks in rooms, plants in corners, a rug under Claude, a door (the walk-in/out
  point), windows on the top wall; a soft elliptical drop-shadow under each sprite for grounding.
- **Customization:** a toggle-able panel with color inputs (shirt, hair) + a nameplate text field;
  values persisted to `localStorage` and applied to the player palette and the office nameplate;
  read back on load.

## 6. Testing

- **Pure modules** (`layout`, `camera`, `ambient`, `anim`, sprite grid sizes) → `node:test`,
  TDD. Determinism: `ambientLine` takes an explicit `tick` (no `Math.random`); animation math is
  pure (`lerp`/`ease`).
- **Visual + interaction** (camera follow, sprint, click-to-pin, walk-in/out, bob, bubbles,
  decor, customization) → drive the real office with Playwright: simulate keys/clicks, screenshot,
  inspect. The mock feeder (`npm run mock`) provides agents spawning/finishing to exercise
  walk-in/out and dynamic sizing.

## 7. Phasing (one spec → one plan, three shippable phases)

- **Phase A — Structure & navigation:** `layout.js` (dynamic floor) + `camera.js` (follow-cam) +
  sprint + click-to-pin detail. Deliverable: roam a growing floor, click to inspect.
- **Phase B — Aliveness:** walk-cycle/bob, walk-in/out, working pulse, ambient speech, decor +
  shadows. Deliverable: the floor feels alive.
- **Phase C — Customization:** avatar colors + nameplate, persisted.

## 8. Risks / notes

- **Coordinate correctness:** the camera adds a transform; click hit-testing must invert it
  (and the CSS scale). Covered by `screenToWorld`/`worldToScreen` unit tests + a Playwright click test.
- **Performance:** more sprites + bubbles + decor per frame. Pre-bake tinted/decor sprites; keep the
  per-frame work to fills and cached offscreen canvases (no per-frame `getImageData`).
- **Dynamic-floor churn:** sizing keyed to *active* (non-departed) agents to avoid the floor
  thrashing as agents idle; a minimum size prevents a tiny floor at 0–1 agents.
- **Reducer untouched:** all liveness is derived client-side by diffing state; if we later want
  server-authoritative animation we can revisit, but YAGNI for now.
