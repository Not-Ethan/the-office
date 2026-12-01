# The Office

A walkable pixel-art view of Claude Code sessions: agents become coworkers, hook events become activity, and conversations live in an office.

![Application preview](demo/app.png)

[Watch the short demo](demo/demo.mp4) · [Demo walkthrough](demo/README.md)

A cozy, top-down **pixel-art office** that turns a live Claude Code session into a place
you can walk around. You control an avatar; Claude (the main session) works in its own
office; the subagents it spawns appear as characters in cubicles with live status. Walk
over to a cubicle to see what an agent is doing, or into Claude's office to read the live
conversation and talk to it.

Single-player and local for the MVP; multiplayer (visit a friend's office) is designed
for as a later phase.

## Status

Working MVP — foundation (server + reducer), the canvas office (Plan 2), and real
Claude Code integration + Office Mode (Plan 3).

- **Try the demo:** `npm run serve` + `npm run mock`, then open http://localhost:4319
- **Watch a real session:** see [`docs/INSTALL.md`](docs/INSTALL.md)
- Design specs and plans live under [`docs/superpowers/`](docs/superpowers/).

## How it works (in brief)

- **Observe:** Claude Code `http` hooks POST session events to a small local Node server,
  which pushes them to a browser office (Canvas 2D) over SSE. Cubicles light up with real
  subagent activity. (Hooks are plain network POSTs — no model usage; the observation
  layer is free.)
- **Drive:** an "Office Mode" lets you talk to Claude from inside the office via a local
  inbound queue, keeping everything on your interactive Claude subscription.

Built with Claude Code.
