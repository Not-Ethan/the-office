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
