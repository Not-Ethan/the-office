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
