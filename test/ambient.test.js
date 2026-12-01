import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambientLine } from '../src/ambient.js';

test('claude running lines come from the claude-running pool and cycle by tick', () => {
  const l0 = ambientLine('claude', 'running', null, 0);
  const l1 = ambientLine('claude', 'running', null, 1);
  assert.ok(['thinking…', 'let me see…', 'hmm…', 'one sec…'].includes(l0));
  assert.notEqual(l0, l1); // tick advances within the pool
});

test('a running agent uses its tool-specific pool', () => {
  assert.equal(ambientLine('agent', 'running', 'Grep', 0), 'grep…');
  assert.equal(ambientLine('agent', 'running', 'Grep', 1), 'searching…');
});

test('a running agent with an unknown tool falls back to the generic running pool', () => {
  const l = ambientLine('agent', 'running', 'Frobnicate', 0);
  assert.ok(['working…', 'on it', 'hmm'].includes(l));
});

test('idle and waiting agents use their pools; unknown status -> idle', () => {
  assert.ok(['done!', '✓', 'zzz'].includes(ambientLine('agent', 'idle', null, 0)));
  assert.ok(['…', 'one sec'].includes(ambientLine('agent', 'waiting', null, 0)));
  assert.ok(['done!', '✓', 'zzz'].includes(ambientLine('agent', 'bogus', null, 0)));
});

test('negative ticks are handled without error', () => {
  assert.equal(typeof ambientLine('agent', 'running', 'Grep', -3), 'string');
});
