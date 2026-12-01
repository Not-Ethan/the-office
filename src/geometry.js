// Pure geometry helpers for the office client.

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Nearest zone {id, x, y, ...} to (px, py) within `radius`, or null.
export function nearestZone(px, py, zones, radius) {
  let best = null;
  let bestD = radius * radius;
  for (const z of zones) {
    const dx = px - z.x;
    const dy = py - z.y;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      bestD = d;
      best = z;
    }
  }
  return best;
}
