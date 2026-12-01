// Follow-camera offset (world px) + screen<->world transforms.
// "screen" here means viewport-logical px (the canvas backing), before any CSS scale.
import { clamp } from './geometry.js';

export function clampCamera(playerX, playerY, worldW, worldH, viewW, viewH) {
  const x = worldW <= viewW ? (worldW - viewW) / 2 : clamp(playerX - viewW / 2, 0, worldW - viewW);
  const y = worldH <= viewH ? (worldH - viewH) / 2 : clamp(playerY - viewH / 2, 0, worldH - viewH);
  return { x, y };
}

export function worldToScreen(wx, wy, cam) {
  return { x: wx - cam.x, y: wy - cam.y };
}

export function screenToWorld(sx, sy, cam) {
  return { x: sx + cam.x, y: sy + cam.y };
}
