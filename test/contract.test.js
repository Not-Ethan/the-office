import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, EVENT_KINDS } from '../src/contract.js';

test('EVENT_KINDS lists the visualized kinds', () => {
  assert.deepEqual(EVENT_KINDS, [
    'session_start', 'prompt', 'tool_start', 'tool_end',
    'subagent_start', 'subagent_stop', 'turn_end',
  ]);
});

test('normalize maps SessionStart to session_start for claude', () => {
  assert.deepEqual(normalize({ hook_event_name: 'SessionStart' }),
    { kind: 'session_start', actor: 'claude', tool: null, text: null });
});

test('normalize maps UserPromptSubmit and keeps prompt text', () => {
  assert.deepEqual(normalize({ hook_event_name: 'UserPromptSubmit', prompt: 'hi' }),
    { kind: 'prompt', actor: 'claude', tool: null, text: 'hi' });
});

test('normalize maps a main-session PreToolUse to claude tool_start', () => {
  assert.deepEqual(normalize({ hook_event_name: 'PreToolUse', tool_name: 'Read' }),
    { kind: 'tool_start', actor: 'claude', tool: 'Read', text: null });
});

test('normalize attributes a tool call with agent_id to that subagent', () => {
  assert.deepEqual(normalize({ hook_event_name: 'PreToolUse', tool_name: 'Grep', agent_id: 'a1' }),
    { kind: 'tool_start', actor: 'a1', tool: 'Grep', text: null });
});

test('normalize maps SubagentStart/Stop and ignores them without agent_id', () => {
  assert.deepEqual(normalize({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' }),
    { kind: 'subagent_start', actor: 'a1', tool: null, text: 'Explore' });
  assert.deepEqual(normalize({ hook_event_name: 'SubagentStop', agent_id: 'a1' }),
    { kind: 'subagent_stop', actor: 'a1', tool: null, text: null });
  assert.equal(normalize({ hook_event_name: 'SubagentStart' }), null);
});

test('normalize maps Stop to turn_end and carries an optional reply', () => {
  assert.deepEqual(normalize({ hook_event_name: 'Stop', reply: 'done' }),
    { kind: 'turn_end', actor: 'claude', tool: null, text: 'done' });
});

test('normalize returns null for unknown/garbage input', () => {
  assert.equal(normalize({ hook_event_name: 'Notification' }), null);
  assert.equal(normalize(null), null);
  assert.equal(normalize('x'), null);
});
