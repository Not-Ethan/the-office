import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE, layout } from '../src/layout.js';

test('TILE is 12', () => assert.equal(TILE, 12));

test('floor has a minimum size (clamps low agent counts)', () => {
  const a = layout(0), b = layout(2), c = layout(4);
  assert.equal(a.worldW, c.worldW);
  assert.equal(b.worldW, c.worldW);
  assert.equal(a.worldH, c.worldH);
});

test('floor grows with more agents', () => {
  assert.ok(layout(9).worldW > layout(4).worldW);
  assert.ok(layout(16).worldW >= layout(9).worldW);
});

test('cubicle slots are distinct and inside the world', () => {
  const L = layout(10);
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    const s = L.cubicleSlot(i);
    assert.ok(s.x > 0 && s.x < L.worldW && s.y > 0 && s.y < L.worldH, `slot ${i} in bounds`);
    seen.add(`${s.x},${s.y}`);
  }
  assert.equal(seen.size, 10);
});

test('claude office, anchor, spawn and door are inside the world', () => {
  const L = layout(6);
  const o = L.claudeOffice;
  assert.ok(o.x >= 0 && o.x + o.w <= L.worldW && o.y >= 0 && o.y + o.h <= L.worldH);
  assert.ok(L.claudeAnchor.x > o.x && L.claudeAnchor.x < o.x + o.w);
  for (const p of [L.spawn, L.doorPoint]) {
    assert.ok(p.x > 0 && p.x < L.worldW && p.y > 0 && p.y < L.worldH);
  }
});
