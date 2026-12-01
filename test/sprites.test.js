import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUMAN, GUY, HUMAN_PALETTE, guyPalette, expandGrid, gridSize } from '../src/sprites.js';
import { HUMAN_WALK, GUY_WALK } from '../src/sprites.js';

test('GUY grid is 12 wide and 10 tall', () => {
  assert.deepEqual(gridSize(GUY), { w: 12, h: 10 });
  for (const row of GUY) assert.equal(row.length, 12);
});

test('HUMAN grid is 10 wide and 13 tall', () => {
  assert.deepEqual(gridSize(HUMAN), { w: 10, h: 13 });
  for (const row of HUMAN) assert.equal(row.length, 10);
});

test('guyPalette maps body to the given color and eyes to dark', () => {
  const p = guyPalette('#3bb0a0');
  assert.equal(p.C, '#3bb0a0');
  assert.equal(p.e, '#191919');
});

test('expandGrid emits one pixel per non-blank cell with its color', () => {
  const grid = ['C.', '.e'];
  const px = expandGrid(grid, { C: '#fff', e: '#000' });
  assert.deepEqual(px, [
    { x: 0, y: 0, color: '#fff' },
    { x: 1, y: 1, color: '#000' },
  ]);
});

test('expandGrid skips characters not in the palette (blanks/dots)', () => {
  const px = expandGrid(['.. ', 'C..'], { C: '#abc' });
  assert.deepEqual(px, [{ x: 0, y: 1, color: '#abc' }]);
});

test('expanding GUY with a color yields a non-trivial pixel list', () => {
  const px = expandGrid(GUY, guyPalette('#e07ab0'));
  assert.ok(px.length > 40);
  assert.ok(px.every((p) => p.color === '#e07ab0' || p.color === '#191919'));
});

test('walk frames match their base sprite dimensions', () => {
  assert.deepEqual(gridSize(HUMAN_WALK), { w: 10, h: 13 });
  for (const row of HUMAN_WALK) assert.equal(row.length, 10);
  assert.deepEqual(gridSize(GUY_WALK), { w: 12, h: 10 });
  for (const row of GUY_WALK) assert.equal(row.length, 12);
});

test('walk frames differ from the base frame (a step)', () => {
  assert.notDeepEqual(HUMAN_WALK, HUMAN);
  assert.notDeepEqual(GUY_WALK, GUY);
});
