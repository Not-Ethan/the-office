import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampCamera, worldToScreen, screenToWorld } from '../src/camera.js';

test('camera centers on the player when there is room', () => {
  const cam = clampCamera(500, 500, 2000, 2000, 264, 168);
  assert.equal(cam.x, 500 - 132);
  assert.equal(cam.y, 500 - 84);
});

test('camera clamps at the world edges', () => {
  assert.deepEqual(clampCamera(0, 0, 2000, 2000, 264, 168), { x: 0, y: 0 });
  const far = clampCamera(5000, 5000, 2000, 2000, 264, 168);
  assert.equal(far.x, 2000 - 264);
  assert.equal(far.y, 2000 - 168);
});

test('camera centers a world smaller than the viewport (letterbox)', () => {
  const cam = clampCamera(50, 50, 100, 80, 264, 168);
  assert.equal(cam.x, (100 - 264) / 2);
  assert.equal(cam.y, (80 - 168) / 2);
});

test('worldToScreen and screenToWorld are inverses', () => {
  const cam = { x: 120, y: 40 };
  const s = worldToScreen(300, 200, cam);
  assert.deepEqual(s, { x: 180, y: 160 });
  assert.deepEqual(screenToWorld(s.x, s.y, cam), { x: 300, y: 200 });
});
