# Plan 1 — Validation spike findings (2026-06-13)

Environment: the live Claude Code session used for this design/build (enhanced Opus 4.8
harness). Findings may be environment-specific — noted where so.

## Spike A — does a backgrounded process wake an idle session on exit?  ✅ PROVEN (here)

**Test:** launched `sleep 6; date > /tmp/office-spikeA.txt` as a *background* Bash command,
then ended the turn (went idle).

**Result:** the harness emitted a completion notification and **re-invoked the session
automatically** with no user input; the output file was written (`2026-06-13 17:31:04`).

**Conclusion:** in this environment a backgrounded process re-invokes the idle session on
exit → the **background long-poll pump is viable here**.

**Caveat:** this is this harness's behavior. Public Claude Code docs do not document
wake-on-background-exit (spec §3.2 / §10), so **Foreground Office Mode remains the portable
baseline**; the background pump is an opportunistic upgrade where the environment supports it.

## Spike B — do subagent tool calls carry `agent_id`? (+ SubagentStart fields)  ⚠️ BLOCKED in-session

**Test:** added PreToolUse/PostToolUse/SubagentStart/SubagentStop/UserPromptSubmit/Stop
command hooks (append payload to `/tmp/office-hooklog.jsonl`) to `.claude/settings.local.json`
**mid-session**, then (a) ran a probe Bash call and (b) spawned an Explore subagent that ran
Grep + Glob.

**Result:** the log file was **never created** — the hooks **did not fire at all**, even after
a subagent made many tool calls.

**Conclusion / KEY FINDING:** **hooks added mid-session did not hot-reload in this harness.**
The blocker is hook *activation timing*, not the hooks themselves. Implications:

- **Design:** do not rely on mid-session hot-reload — ensure hooks are present **before** the
  session that should be observed starts (plugin install + fresh session, or SessionStart-
  managed setup). This softens spec §3.1's earlier "reload without restart" claim, which came
  from docs rather than observation here.
- **Dev/testing:** validate the whole observation pipeline with the **mock feeder** (Plan 1
  Task 6) — it needs no live hooks — and defer live-hook validation to an environment/session
  where hooks are active (Plan 3).
- **The `agent_id`-on-subagent-tool-calls question is still unverified empirically.** Cited docs
  say PreToolUse/PostToolUse carry `agent_id`/`agent_type` "when applicable"; confirm in a fresh
  session started with the hook pre-configured before building Plan 3's cubicle tool-fidelity on
  it. The reducer already handles either outcome (auto-creates a cubicle and attaches the tool
  when `agent_id` is present; lifecycle-only otherwise).

## Net effect on the plan

- Background pump is a viable Phase-2 upgrade in environments like this one; ship Foreground
  Office Mode first (unchanged).
- Build and test Plans 1–2 entirely against the mock feeder; wire real hooks in Plan 3 with
  hooks pre-configured at session start, and confirm `agent_id` attribution then.
