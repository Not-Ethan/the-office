import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, reduce, pickColor, PALETTE } from '../src/reducer.js';

const E = (kind, actor = 'claude', extra = {}) => ({ kind, actor, tool: null, text: null, ...extra });

test('initialState is asleep with an idle claude and no cubicles', () => {
  const s = initialState();
  assert.equal(s.awake, false);
  assert.deepEqual(s.claude, { status: 'idle', tool: null, lastPrompt: null, lastReply: null });
  assert.deepEqual(s.cubicles, []);
  assert.deepEqual(s.log, []);
});

test('PALETTE has six non-orange identity colors', () => {
  assert.equal(PALETTE.length, 6);
  assert.ok(!PALETTE.includes('#c8755a')); // orange is reserved for Claude
});

test('session_start wakes the floor', () => {
  const s = reduce(initialState(), E('session_start'));
  assert.equal(s.awake, true);
});

test('prompt sets claude running and records the prompt', () => {
  const s = reduce(initialState(), E('prompt', 'claude', { text: 'do it' }));
  assert.equal(s.claude.status, 'running');
  assert.equal(s.claude.lastPrompt, 'do it');
});

test('a main-session tool_start sets claude tool; tool_end clears it to waiting', () => {
  let s = reduce(initialState(), E('tool_start', 'claude', { tool: 'Read' }));
  assert.equal(s.claude.status, 'running');
  assert.equal(s.claude.tool, 'Read');
  s = reduce(s, E('tool_end', 'claude', { tool: 'Read' }));
  assert.equal(s.claude.tool, null);
  assert.equal(s.claude.status, 'waiting');
});

test('subagent_start adds a cubicle with the next palette color', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  assert.equal(s.cubicles.length, 1);
  assert.deepEqual(s.cubicles[0], { agentId: 'a1', color: PALETTE[0], status: 'waiting', tool: null });
  s = reduce(s, E('subagent_start', 'a2'));
  assert.equal(s.cubicles[1].color, PALETTE[1]);
});

test('a tool_start attributed to a subagent updates its cubicle, not claude', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  s = reduce(s, E('tool_start', 'a1', { tool: 'Grep' }));
  assert.equal(s.cubicles[0].status, 'running');
  assert.equal(s.cubicles[0].tool, 'Grep');
  assert.equal(s.claude.tool, null);
});

test('a tool event for an unseen agent auto-creates its cubicle', () => {
  const s = reduce(initialState(), E('tool_start', 'a9', { tool: 'Bash' }));
  assert.equal(s.cubicles.length, 1);
  assert.equal(s.cubicles[0].agentId, 'a9');
  assert.equal(s.cubicles[0].tool, 'Bash');
});

test('subagent_stop marks the cubicle idle', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  s = reduce(s, E('subagent_stop', 'a1'));
  assert.equal(s.cubicles[0].status, 'idle');
});

test('turn_end returns claude to idle and records the reply', () => {
  let s = reduce(initialState(), E('prompt', 'claude', { text: 'q' }));
  s = reduce(s, E('turn_end', 'claude', { text: 'a' }));
  assert.equal(s.claude.status, 'idle');
  assert.equal(s.claude.tool, null);
  assert.equal(s.claude.lastReply, 'a');
});

test('reduce does not mutate the previous state', () => {
  const s0 = initialState();
  const s1 = reduce(s0, E('subagent_start', 'a1'));
  assert.equal(s0.cubicles.length, 0);
  assert.notEqual(s0, s1);
});

test('pickColor returns an existing cubicle color or the next free one', () => {
  let s = reduce(initialState(), E('subagent_start', 'a1'));
  assert.equal(pickColor(s, 'a1'), PALETTE[0]);
  assert.equal(pickColor(s, 'new'), PALETTE[1]);
});

test('log is capped and keeps the most recent events', () => {
  let s = initialState();
  for (let i = 0; i < 250; i++) s = reduce(s, E('tool_start', 'claude', { tool: 'T' + i }));
  assert.equal(s.log.length, 200);
  assert.equal(s.log[s.log.length - 1].tool, 'T249');
});
