import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DEFAULT_THEME } from '../src/world.js';

test('THEMES has the default Daylight with the required palette keys', () => {
  assert.equal(DEFAULT_THEME, 'day');
  const keys = ['floorA', 'floorB', 'border', 'office', 'officeEdge', 'cube', 'cubeEdge', 'text', 'panelBg', 'name'];
  for (const t of Object.keys(THEMES)) {
    for (const k of keys) assert.ok(k in THEMES[t], `theme ${t} missing ${k}`);
  }
  assert.equal(THEMES.day.name, 'Daylight');
});

test('there are four themes', () => {
  assert.deepEqual(Object.keys(THEMES).sort(), ['day', 'forest', 'night', 'synth']);
});
