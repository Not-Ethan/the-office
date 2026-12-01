# The Office — Design Spec

**Date:** 2026-06-13
**Status:** Draft for review
**Author:** Ethan + Claude (brainstorming session)

---

## 1. Vision

A local, single-player "live cockpit" for working with Claude Code, rendered as a
cozy top-down pixel-art office. You control an avatar and walk around a floor. Claude
(the main session) sits in its own office; the subagents Claude spawns appear as
characters in cubicles, each showing live status and what it's currently doing. Walk
over to a cubicle to see what an agent is up to; walk into Claude's office to read the
live conversation and talk to it.

The metaphor turns agent orchestration — normally a wall of terminal text — into a
space you navigate. Multiplayer (friends get their own offices you can visit) is an
explicit Phase 2, designed for but not built in the MVP.

This is **"Build A + a drive channel"**: the office is primarily a real, robust
*visualization* of an actual Claude Code session (cheap, official, no extra billing),
with a *drive channel* so you can also talk to Claude from inside the office.

---

## 2. Goals & non-goals

### Goals
- Visualize a **real** Claude Code session: main session + live subagents, driven by
  real events, not a simulation.
- Run on the user's normal Claude **subscription** via their existing interactive
  session — no pay-as-you-go API spend, no separate Agent-SDK credit pool (see §11).
- Cozy, charming **Pixel Cozy** aesthetic with a theme system.
- Dead-simple distribution: install a package, run a command, open the office.
- Architected so multiplayer is an additive Phase 2, not a rewrite.

### Non-goals (MVP)
- Multiplayer / friends' offices (Phase 2).
- Persistence across sessions (offices are per-session/live).
- Production-grade art/animation/sound (MVP ships functional pixel sprites).
- Replacing the terminal as the primary driver for power use.

---

## 3. Architecture

Three pipelines over one local Node server. **Observation is the validated backbone;
the drive channel is the part to prototype and validate first (see §10).**

```
                         ┌─────────────────────────────┐
   Claude Code session   │      local Node server      │      browser office
   (your terminal)       │   (http, no framework)      │      (Canvas 2D)
                         │                             │
   HTTP hooks ──POST /hook──▶  ingest + normalize ──SSE GET /events──▶  render floor,
   (PreToolUse, PostToolUse,│  + fan out                 │             cubicles, status
    UserPromptSubmit, Stop, │                            │
    SubagentStart/Stop)     │                            │
                         │                             │
   Stop hook ──POST /hook──▶  read transcript_path,      │             Claude's office
   (reads transcript)        extract latest reply ──────▶│             panel = live convo
                         │                             │
   "Office Mode" pump ◀──GET /inbound (long-poll)──  inbound FIFO ◀──POST /say── you type
   (Claude drains queue)     │                            │            in the office
                         └─────────────────────────────┘
```

### 3.1 Observation pipeline (validated)

Claude Code supports **HTTP hooks** (`"type": "http"`) that POST the event JSON
**directly** to a URL — no `curl` wrapper needed — and they work against `localhost`
([hooks docs](https://code.claude.com/docs/en/hooks.md)). Required setting:
`allowedHttpHookUrls: ["http://localhost:*"]`, or HTTP hooks are blocked
([settings docs](https://code.claude.com/docs/en/settings.md)).

We register these events (no matcher → fire on every occurrence) pointing at
`http://localhost:<port>/hook`:

| Event | Why |
|---|---|
| `SessionStart` | mark session live; (optionally) start the server |
| `UserPromptSubmit` | you sent Claude a prompt → Claude "starts working" |
| `PreToolUse` | a tool call begins → set actor status = running, label = tool |
| `PostToolUse` | a tool call ends → update status/result |
| `SubagentStart` | spawn a subagent → place a new critter in a cubicle |
| `SubagentStop` | subagent finished → cubicle goes idle / clears |
| `Stop` | Claude finished a turn → main session idle + push the reply (see §3.3) |

**Common payload fields** on every event: `session_id`, `transcript_path`, `cwd`,
`hook_event_name`. **Tool events** add `tool_name` and `tool_input` (PreToolUse) /
`tool_output` (PostToolUse). **Subagent events** add `agent_id` and `agent_type`;
`SubagentStop` also includes `agent_transcript_path` and the spawning `tool_use_id`
([agent-sdk hooks](https://code.claude.com/docs/en/agent-sdk/hooks.md)).

Crucially, **PreToolUse/PostToolUse carry `agent_id`/`agent_type` "when applicable"** —
i.e. tool calls made *inside* a subagent appear to be attributable to that subagent.
If confirmed, cubicles can show each subagent's **live current tool**, not just
lifecycle. This is the difference between "cubicle 2 is busy" and "cubicle 2 is running
`grep`." **Flagged to verify** (see §10).

Hooks are *documented* to reload without a session restart — but **Spike B (2026-06-13)
found mid-session hot-reload did NOT take effect in our environment**
(`docs/superpowers/notes/spikes.md`). Safe assumption: ensure hooks are present **before**
the observed session starts (plugin install + fresh session / SessionStart setup), not
added mid-session.

### 3.2 Drive channel — "Office Mode" (validate first)

The goal: walking into Claude's office and typing should reach the **same interactive
session** (so it stays on the interactive subscription pool, not the Agent-SDK pool).
There is **no documented API to inject a prompt into a running interactive TUI**, so we
implement a pull loop:

- Browser `POST /say` → server appends to an **inbound FIFO**.
- Claude (in "Office Mode") **long-polls** `GET /inbound`; when a message arrives it
  processes it as a normal turn; its reply flows back out via the Stop-hook bridge
  (§3.3). Then it re-arms the poll.

**Honest status of the wake mechanism (correction from earlier in the brainstorm):**
research could **not confirm from official docs** that a *backgrounded* Bash process
auto-wakes/re-invokes the agent on exit in stock Claude Code, and the `Monitor` tool's
on-exit semantics are undocumented
([tools reference](https://code.claude.com/docs/en/tools-reference.md)). So we do **not**
assume a clean background-push pump. Two realistic implementations, to be spiked in
order:

1. **Foreground Office Mode (baseline, expected to work):** the `/office` skill puts
   Claude into a loop that **foreground**-polls `GET /inbound` (server holds the request
   ~25–30s then returns empty so the loop continues). While in Office Mode the terminal
   is **dedicated to the office** — you drive entirely from the browser; type in the
   terminal to exit. This matches the game fantasy ("you're at your desk, manning the
   office") and sidesteps the wake-on-exit uncertainty. Tradeoff: the terminal is busy
   while Office Mode is active, and each message is one turn. **This is acceptable iff
   the office UI ports the terminal controls we rely on** — sending a message, approving
   a tool, interrupting — so a blocked terminal is a *relocation* of capability into the
   browser, not a loss. Treat "the UI reaches parity with the terminal interactions the
   workflow depends on" as a design goal for Office Mode.
2. **Background-poll pump (nicer, if supported):** if the running environment *does*
   re-invoke on background-process exit, use a backgrounded long-poll that exits on a
   message and re-arms — this frees the terminal between messages. Detect/validate per
   environment; fall back to (1).

**Fallback — gated behind an explicit decision, NOT a silent default:** the **Claude
Agent SDK** streaming-input API (async iterables) is robust and clean, but it runs as an
Agent-SDK session and draws from the **separate** monthly Agent-SDK credit pool (§11),
which is limited after 2026-06-15. **⛔ Decision gate:** if both Office-Mode variants
prove unworkable, **stop and re-convene** — do not adopt the Agent SDK silently. The user
decides between (a) committing Agent-SDK spend or (b) pivoting the MVP to **read-only**
(observation without a drive channel). Either is acceptable; the choice is the user's.

### 3.3 Response bridge (Claude → office)

To show Claude's replies in the office, the **`Stop` hook** POSTs its event JSON — which
includes `transcript_path` (the session JSONL at
`~/.claude/projects/<project>/<session-id>.jsonl`) — to `/hook`. The **server** then
reads the **latest assistant turn** from that transcript and pushes it to the office
over SSE. This gives the "Claude's office =
live conversation" panel without any API access — pure file read of the session's own
transcript ([sessions docs](https://code.claude.com/docs/en/sessions.md)).

---

## 4. Event → office mapping

| Source event | Office effect |
|---|---|
| `SessionStart` | floor "wakes up"; Claude critter appears in its office |
| `UserPromptSubmit` | Claude critter → status **running**; office panel logs your prompt |
| `SubagentStart` | new critter walks into the next free cubicle; assign identity color |
| `PreToolUse` (main) | Claude critter label = current tool (e.g. "Read", "Bash") |
| `PreToolUse` (w/ `agent_id`) | that cubicle's critter → **running**, label = tool |
| `PostToolUse` | actor → brief "done" pulse; status back to running/waiting |
| `SubagentStop` | cubicle critter → **idle**, then clears after a beat |
| `Stop` | Claude critter → **idle**; latest reply rendered in the office panel |

**Status model:** `running` (green) = a tool is active / actively working; `waiting`
(amber) = awaiting input or between steps; `idle` (grey) = done.

**Color assignment:** subagents get the next color from a fixed palette
(teal → green → blue → pink → purple → gold), cycling; `agent_id` → stable color for
the life of that subagent so a cubicle keeps its color.

---

## 5. Visual system (locked)

**Art direction:** Pixel Cozy (16-bit, warm, Stardew/Habbo-adjacent). Rendered with
real pixel sprites (no emoji).

**Cast (identity = sprite + color):**
- **You** = a little **human** person sprite (you walk the floor).
- **Claude (main)** = the **orange** "Claude Code guy" critter.
- **Subagents** = the same critter in **non-orange** colors, auto-assigned per cubicle.
- **Robots** (the earlier bot sprites) = kept as **NPC flavor** around the office.

**Themes** (skin the *environment* only — floor, walls, lighting — never the cast, so
identity reads in any theme):
- **Daylight** — default (warm tan, wood + green).
- **After Hours** — dark floors, dim rooms, warm lamp glow.
- **Forest Cabin** — mossy floor, log walls, plant life.
- **Synthwave** — neon grid, dark + glow (the bold option).
Theme system is extensible (Sakura, Mono, Ocean… are just palettes).

---

## 6. Front-end architecture

Raw **HTML5 Canvas 2D**, vanilla JS, zero required deps (kontra.js optional if
bookkeeping gets heavy; **not** Phaser).

- **Render loop:** single `requestAnimationFrame`; delta-time movement with `dt` clamped
  (rAF pauses in background tabs).
- **Floor:** tile array; **fixed non-scrolling camera** if the floor fits the viewport
  (follow-cam only if it grows larger).
- **Movement:** WASD/arrows, velocity × dt; **per-axis AABB tile collision** (resolve X
  and Y separately so you slide along walls instead of sticking).
- **Proximity:** per-zone rectangles (cubicles, Claude's office); fire panel open/close
  on **enter/exit edges** (track the active zone), not every overlapping frame.
- **Sprites:** sprite sheets, `row = direction, col = walk frame`, advance frames only
  while moving. Render with `imageSmoothingEnabled = false` + CSS
  `image-rendering: pixelated` at **integer scale**, floored coordinates.
- **Recoloring:** **pre-bake** one tinted sheet per identity color at load (offscreen
  canvas, `source-atop` or grayscale+palette). Never per-frame `getImageData` pixel
  loops (≈8fps).
- **Panels:** DOM overlay panels for cubicle inspection (recent events/tools for that
  agent) and Claude's office (live conversation + a text input that `POST /say`s).
- **Theme:** a palette object swaps floor/wall/light colors; cast sheets are independent.

---

## 7. Server architecture

Node built-in `http` (no framework), bounded in-memory state. Four routes:

| Route | Job |
|---|---|
| `POST /hook` | receive a Claude Code hook event; normalize; buffer; fan out to SSE subscribers. The `Stop` event additionally triggers reading `transcript_path` for the latest reply. |
| `GET /events` | **SSE** stream to the browser. `text/event-stream`, `no-cache`, `X-Accel-Buffering: no`; `data:`/`event:`/`id:` lines + blank-line terminators; `:` comment heartbeat; support `Last-Event-ID` replay. |
| `POST /say` | append the browser's text to the **inbound FIFO** (drive channel). |
| `GET /inbound` | drain queued inbound items now; else **hold ~25–30s** then return empty (server timeout shorter than the client's) so Claude's Office-Mode loop re-polls. |

**Transport choice: SSE over WebSocket.** The office stream is one-way, append-only
event push to a local dashboard; SSE gives built-in `EventSource`, auto-reconnect, and
`Last-Event-ID` resume with no library. WebSocket's hand-rolled reconnection only pays
off for low-latency bidirectional traffic we don't have. (Inbound is a separate
long-poll, so no bidirectional socket is needed.) Add WebSocket later only if Phase 2
needs it. *Gotcha:* `EventSource` has a ~6-connection-per-domain limit on HTTP/1.1 — one
office tab is fine.

**State:** bounded event ring buffer (for replay), an `agent_id → cubicle/color` map,
current actor statuses, and a bounded inbound FIFO.

---

## 8. Distribution

Ship as a **Claude Code plugin** (cleanest packaging per
[plugins docs](https://code.claude.com/docs/en/plugins.md)):

```
the-office/
  .claude-plugin/plugin.json     # name, description, version, author
  skills/office/SKILL.md         # the /office skill (briefs Claude, enters Office Mode)
  hooks/hooks.json               # the HTTP hooks (auto-loaded by the plugin)
  server/                        # the Node server + browser app (started via npx / hook)
```

- **Hooks:** bundle a `hooks/hooks.json` the plugin loads automatically — preferred over
  instructing Claude to hand-edit `settings.json`. (Hooks live at **project scope**,
  `.claude/settings.json`, which takes precedence over user scope and is shareable.)
  The user still needs `allowedHttpHookUrls: ["http://localhost:*"]` set once.
- **Server start:** a `SessionStart` hook (or the `/office` skill) launches the Node
  server (e.g. `npx the-office serve &`) and the browser opens `http://localhost:<port>`.
- **The `/office` skill:** briefs Claude on the office metaphor and its role, ensures the
  server is up, and (optionally) enters Office Mode (§3.2) so the browser can drive.
- **Install UX:** `claude plugin install github:<org>/the-office` (or a marketplace
  entry), then `/office`. A `postinstall` on the npm package can run the plugin install.

*Caveat:* a Bash-launched server isn't daemonized; tie its lifecycle to `SessionStart`
or run it as a separate `npx the-office serve` the user starts alongside.

---

## 9. MVP scope & phases

### MVP (Phase 1)
- One floor: Claude's office + a row of cubicles + hallways.
- Avatar movement, fixed camera, collision, proximity panels.
- Observation pipeline fully working: real hooks → SSE → cubicles with live
  status + current tool (subject to §10 verification).
- Claude's-office panel showing the live conversation (Stop-hook transcript bridge).
- Drive channel via **Foreground Office Mode** (§3.2 option 1).
- Pixel Cozy art, Daylight default + 3 alternate themes.
- Plugin packaging + `/office` skill.

### Phase 2+ (designed-for, not built)
- Multiplayer: peer offices, visiting, talking to a friend or their Claude (each person
  authenticates with their **own** subscription — Anthropic prohibits sharing/reselling
  subscription auth).
- Background-poll pump (frees the terminal) where the environment supports wake-on-exit.
- Persistence, richer art/animation, sound, more themes.

---

## 10. Risks & things to spike first

Ordered by how much they gate the design:

> **Spike results (2026-06-13)** — see `docs/superpowers/notes/spikes.md`. **A: proven**
> here (a background process re-invokes the idle session on exit → background pump viable
> in this environment; Foreground Office Mode stays the portable baseline). **B: blocked**
> in-session — hooks added mid-session did **not** hot-reload, so the `agent_id` question
> is deferred to a fresh hook-preconfigured session. **Lesson: configure hooks at session
> start; don't rely on hot-reload.** Build/test Plans 1–2 against the mock feeder.

1. **Drive-channel wake mechanism (highest).** Confirm whether the target environment
   re-invokes on background-process exit. If not, ship **Foreground Office Mode**
   (expected to work) and treat the background pump as Phase 2. Spike: a 20-line poll
   loop against a stub server. **If even Foreground Office Mode is unworkable, stop and
   re-convene** — do not silently adopt the Agent SDK (see the §3.2 decision gate).
2. **Subagent tool attribution.** Verify `PreToolUse`/`PostToolUse` actually carry
   `agent_id` for tool calls made inside a subagent. If yes → live per-cubicle tool
   labels; if no → cubicles show lifecycle only. Spike: a logging hook during a run that
   spawns subagents.
3. **`SubagentStart` payload.** Its schema is **not fully documented**
   ([issue #19170](https://github.com/anthropics/claude-code/issues/19170)). Don't hard-
   depend on fields beyond `agent_id`/`agent_type`; confirm with a logging hook before
   relying on `agent_name`/description.
4. **Stop-hook latency / blocking.** Whether a `Stop` hook reading the transcript adds
   perceptible turn latency is undocumented; keep the hook fast (read tail of JSONL,
   POST, return).
5. **Server lifecycle.** Orphaned/duplicate servers across sessions; pick one ownership
   model (SessionStart-managed vs user-run `npx … serve`).

---

## 11. Billing & auth notes

- **Observation is free** of extra spend. A `"type": "http"` hook is a plain network
  POST with **no inference** — zero tokens, billed to *neither* pool. (Only `prompt`/
  `agent` hook types invoke a model; the office doesn't use those.) Only the underlying
  interactive session that produced the events counts, and it counts as **interactive**.
- **Foreground Office Mode keeps drive on the interactive session**, so it draws from
  your normal interactive subscription pool (the one `/usage` reflects) — **not** the
  separate monthly Agent-SDK credit pool ($20 Pro / $100 Max 5× / $200 Max 20×, effective
  2026-06-15).
- The **Agent SDK fallback** (§3.2) *would* draw from that separate Agent-SDK pool — a
  reason it's a fallback, not the default.
- **Multiplayer:** each participant authenticates with their **own** plan; Anthropic
  prohibits exposing/reselling subscription auth to others.

---

## 12. References

- Claude Code hooks: https://code.claude.com/docs/en/hooks.md
- Agent SDK hook payloads: https://code.claude.com/docs/en/agent-sdk/hooks.md
- Settings & `allowedHttpHookUrls`: https://code.claude.com/docs/en/settings.md
- Sessions / transcript JSONL: https://code.claude.com/docs/en/sessions.md
- Tools reference (Monitor, Bash background): https://code.claude.com/docs/en/tools-reference.md
- Headless mode: https://code.claude.com/docs/en/headless.md
- Skills: https://code.claude.com/docs/en/skills.md
- Plugins: https://code.claude.com/docs/en/plugins.md
- SubagentStart schema gap: https://github.com/anthropics/claude-code/issues/19170
- Agent SDK billing (subscription credit pool): https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- Transport (SSE vs WebSocket): https://ably.com/topic/server-sent-events-vs-websockets ; https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events
- Pixel rendering: https://developer.mozilla.org/en-US/docs/Web/CSS/image-rendering
