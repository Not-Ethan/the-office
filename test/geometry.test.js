import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, nearestZone } from '../src/geometry.js';
import { lerp } from '../src/geometry.js';

test('clamp bounds a value', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
});

test('nearestZone returns null when nothing is within radius', () => {
  const zones = [{ id: 'a', x: 100, y: 100 }];
  assert.equal(nearestZone(0, 0, zones, 20), null);
});

test('nearestZone returns the closest zone within radius', () => {
  const zones = [{ id: 'far', x: 100, y: 0 }, { id: 'near', x: 10, y: 0 }];
  const z = nearestZone(0, 0, zones, 50);
  assert.equal(z.id, 'near');
});

test('nearestZone includes a zone exactly at the radius edge', () => {
  const zones = [{ id: 'edge', x: 30, y: 40 }]; // distance 50
  assert.equal(nearestZone(0, 0, zones, 50).id, 'edge');
});

test('lerp interpolates linearly', () => {
  assert.equal(lerp(0, 10, 0), 0);
  assert.equal(lerp(0, 10, 1), 10);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(lerp(4, 4, 0.3), 4);
});
