import { initialState, reduce } from '/lib/reducer.js';
import { clamp, nearestZone, lerp } from '/public/geometry.js';
import { HUMAN, HUMAN_WALK, HUMAN_PALETTE, GUY, GUY_WALK, guyPalette, expandGrid, gridSize } from '/public/sprites.js';
import { THEMES, DEFAULT_THEME } from '/public/world.js';
import { TILE, layout } from '/public/layout.js';
import { clampCamera, screenToWorld } from '/public/camera.js';
import { ambientLine } from '/public/ambient.js';
import { CUSTOM_DEFAULTS, sanitizeCustom, playerPalette } from '/public/customize.js';

const canvas = document.getElementById('floor');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
ctx.imageSmoothingEnabled = false;
const VIEW_W = canvas.width;
const VIEW_H = canvas.height;
const CLAUDE_ORANGE = '#c8755a';
const SPX = 1;
const DOOR = layout(0).doorPoint;

let state = initialState();
let theme = DEFAULT_THEME;
let lay = layout(0);
let cam = { x: 0, y: 0 };
let pinned = null;
let nowMs = 0;
const player = { x: lay.spawn.x, y: lay.spawn.y, moving: false };
const keys = new Set();
let custom = loadCustom();
function loadCustom() { try { return sanitizeCustom(JSON.parse(localStorage.getItem('office-custom') || '{}')); } catch { return { ...CUSTOM_DEFAULTS }; } }
function saveCustom() { try { localStorage.setItem('office-custom', JSON.stringify(custom)); } catch { /* ignore */ } }
const actors = {}; // agentId -> { slot, x, y, phase: 'in'|'settled'|'out' }

const es = new EventSource('/events');
es.addEventListener('snapshot', (e) => { state = JSON.parse(e.data); });
es.addEventListener('office', (e) => { state = reduce(state, JSON.parse(e.data)); });
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function step() {
  const sp = keys.has('shift') ? 2.8 : 1.4;
  let dx = 0, dy = 0;
  if (keys.has('arrowup') || keys.has('w')) dy -= sp;
  if (keys.has('arrowdown') || keys.has('s')) dy += sp;
  if (keys.has('arrowleft') || keys.has('a')) dx -= sp;
  if (keys.has('arrowright') || keys.has('d')) dx += sp;
  player.moving = dx !== 0 || dy !== 0;
  player.x = clamp(player.x + dx, TILE, lay.worldW - TILE);
  player.y = clamp(player.y + dy, TILE, lay.worldH - TILE);
}

// --- actors: agents walk in on spawn, out when done ---
const activeCubicles = () => (state.cubicles || []).filter((c) => c.status !== 'idle');
function lowestFree() { const u = new Set(); for (const k in actors) u.add(actors[k].slot); let i = 0; while (u.has(i)) i++; return i; }
function maxSlot() { let m = -1; for (const k in actors) m = Math.max(m, actors[k].slot); return m; }
function reconcile() {
  const active = activeCubicles();
  const ids = new Set(active.map((c) => c.agentId));
  for (const c of active) {
    if (!actors[c.agentId]) actors[c.agentId] = { slot: lowestFree(), x: DOOR.x, y: DOOR.y, phase: 'in' };
    else if (actors[c.agentId].phase === 'out') actors[c.agentId].phase = 'in';
  }
  for (const id in actors) if (!ids.has(id) && actors[id].phase !== 'out') actors[id].phase = 'out';
}
function stepActors() {
  for (const id in actors) {
    const a = actors[id];
    const s = lay.cubicleSlot(a.slot);
    const tx = a.phase === 'out' ? DOOR.x : s.x;
    const ty = a.phase === 'out' ? DOOR.y : s.y;
    a.x = lerp(a.x, tx, 0.18);
    a.y = lerp(a.y, ty, 0.18);
    if (a.phase === 'out' && Math.abs(a.x - DOOR.x) < 1.5 && Math.abs(a.y - DOOR.y) < 1.5) delete actors[id];
    else if (a.phase === 'in' && Math.abs(a.x - s.x) < 1 && Math.abs(a.y - s.y) < 1) a.phase = 'settled';
  }
}

// --- drawing ---
function drawSprite(grid, palette, cx, footY) {
  const { w, h } = gridSize(grid);
  const ox = Math.round(cx - (w * SPX) / 2);
  const oy = Math.round(footY - h * SPX);
  for (const p of expandGrid(grid, palette)) { ctx.fillStyle = p.color; ctx.fillRect(ox + p.x * SPX, oy + p.y * SPX, SPX, SPX); }
}
const statusColor = (s) => (s === 'running' ? '#41d67c' : s === 'waiting' ? '#f2b134' : '#6b6b6b');
function shadow(cx, footY) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(cx, footY, 7, 2.5, 0, 0, Math.PI * 2); ctx.fill(); }
function statusDot(cx, topY, status) {
  const r = status === 'running' ? 2 + (Math.sin(nowMs / 180) * 0.5 + 0.5) * 1.4 : 1.6;
  ctx.fillStyle = statusColor(status);
  ctx.beginPath(); ctx.arc(Math.round(cx) + 6, Math.round(topY) - 2, r, 0, Math.PI * 2); ctx.fill();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function bubble(cx, topY, text) {
  if (!text) return;
  ctx.font = '6px monospace'; ctx.textAlign = 'center';
  const w = Math.ceil(ctx.measureText(text).width) + 6;
  const x = Math.round(cx - w / 2), y = Math.round(topY) - 12;
  ctx.fillStyle = 'rgba(20,16,12,.85)'; roundRect(x, y, w, 11, 3); ctx.fill();
  ctx.fillStyle = '#f3ead9'; ctx.fillText(text, Math.round(cx), y + 7);
}
function plant(x, y) { ctx.fillStyle = '#3a7d3a'; ctx.fillRect(x - 2, y - 6, 7, 3); ctx.fillRect(x, y - 4, 3, 4); ctx.fillStyle = '#6b4a2a'; ctx.fillRect(x, y, 3, 2); }
function room(t, rect, fill, edge, label) {
  ctx.fillStyle = fill; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(rect.x + rect.w * 0.2, rect.y + rect.h - 6, rect.w * 0.6, 3); // desk
  if (label) { ctx.fillStyle = t.text; ctx.font = '6px monospace'; ctx.textAlign = 'center'; ctx.fillText(label, rect.x + rect.w / 2, rect.y + 8); }
}
const idleBob = (seed) => Math.round(Math.sin(nowMs / 420 + seed) * 1);

function render() {
  const t = THEMES[theme];
  reconcile();
  lay = layout(Math.max(activeCubicles().length, maxSlot() + 1));
  stepActors();
  player.x = clamp(player.x, TILE, lay.worldW - TILE);
  player.y = clamp(player.y, TILE, lay.worldH - TILE);
  cam = clampCamera(player.x, player.y, lay.worldW, lay.worldH, VIEW_W, VIEW_H);

  ctx.fillStyle = '#14110d';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  for (let y = 0; y < lay.worldH; y += TILE) {
    for (let x = 0; x < lay.worldW; x += TILE) {
      ctx.fillStyle = ((x / TILE + y / TILE) % 2 === 0) ? t.floorA : t.floorB;
      ctx.fillRect(x, y, TILE, TILE);
    }
  }
  ctx.strokeStyle = t.border; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, lay.worldW - 3, lay.worldH - 3);
  ctx.fillStyle = 'rgba(255,255,255,.10)';
  for (let wx = 4 * TILE; wx < lay.worldW - 2 * TILE; wx += 4 * TILE) ctx.fillRect(wx, 2, 2 * TILE, 2); // windows
  plant(2 * TILE, lay.worldH - 2 * TILE);
  plant(lay.worldW - 2 * TILE, lay.worldH - 2 * TILE);

  // Claude
  const o = lay.claudeOffice;
  room(t, o, t.office, t.officeEdge, 'CLAUDE');
  ctx.fillStyle = t.officeEdge; ctx.fillRect(DOOR.x - 3, DOOR.y - 2, 6, 3); // door
  const a = lay.claudeAnchor;
  const crun = state.claude?.status === 'running';
  shadow(a.x, a.y + 16);
  drawSprite(GUY, guyPalette(CLAUDE_ORANGE), a.x, a.y + 16 + (crun ? 0 : idleBob(0)));
  statusDot(a.x, a.y - 16, state.claude?.status);
  bubble(a.x, a.y - 18, ambientLine('claude', state.claude?.status || 'idle', state.claude?.tool, Math.floor(nowMs / 2500)));

  // agents (via actors so they can walk in/out)
  for (const id in actors) {
    const ac = actors[id];
    const c = (state.cubicles || []).find((x) => x.agentId === id) || { color: '#888', status: 'idle', tool: null };
    if (ac.phase !== 'out') {
      const s = lay.cubicleSlot(ac.slot);
      room(t, { x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h }, t.cube, t.cubeEdge, null);
    }
    const bob = ac.phase === 'settled' && c.status !== 'running' ? idleBob(ac.slot + 1) : 0;
    shadow(ac.x, ac.y + 10);
    drawSprite(GUY, guyPalette(c.color), ac.x, ac.y + 10 + bob);
    statusDot(ac.x, ac.y - 12, c.status);
    if (ac.phase === 'settled') bubble(ac.x, ac.y - 14, ambientLine('agent', c.status, c.tool, Math.floor(nowMs / 2500) + ac.slot));
  }

  // player: walk-cycle while moving, idle bob when still; customized palette + name tag
  const pframe = player.moving && Math.floor(nowMs / 150) % 2 === 0 ? HUMAN_WALK : HUMAN;
  const pbobY = player.moving ? 0 : idleBob(7);
  shadow(player.x, player.y + 6);
  drawSprite(pframe, playerPalette(HUMAN_PALETTE, custom), player.x, player.y + 6 + pbobY);
  bubble(player.x, player.y - 8 + pbobY, custom.name);

  ctx.restore();
  updatePanel();
}

// --- click to pin ---
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  const sx = (e.clientX - r.left) * (canvas.width / r.width);
  const sy = (e.clientY - r.top) * (canvas.height / r.height);
  const w = screenToWorld(sx, sy, cam);
  const o = lay.claudeOffice;
  if (w.x >= o.x && w.x <= o.x + o.w && w.y >= o.y && w.y <= o.y + o.h) { pinned = { kind: 'claude' }; return; }
  for (const id in actors) {
    const ac = actors[id];
    if (ac.phase === 'out') continue;
    const s = lay.cubicleSlot(ac.slot);
    if (w.x >= s.x - s.w / 2 && w.x <= s.x + s.w / 2 && w.y >= s.y - s.h / 2 && w.y <= s.y + s.h / 2) { pinned = { kind: 'cubicle', id }; return; }
  }
  pinned = null;
});

// --- panels (unchanged behavior) ---
const esc = (s) => (s == null ? '' : String(s).replace(/[<>&]/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[m])));
function recentLogHtml(actor) {
  const items = (state.log || []).filter((e) => e.actor === actor).slice(-6).reverse();
  if (!items.length) return '';
  return '<div class="k" style="margin-top:6px">recent</div>' + items.map((e) => `<div>${e.kind.replace('_', ' ')}${e.tool ? ' · ' + esc(e.tool) : ''}</div>`).join('');
}
function updatePanel() {
  if (pinned) {
    panel.classList.remove('hidden');
    if (pinned.kind === 'claude') {
      const cl = state.claude || {};
      panel.innerHTML = `<h3>🟧 Claude</h3>` +
        `<div><span class="k">status</span> ${cl.status ?? '-'}${cl.tool ? ' · ' + esc(cl.tool) : ''}</div>` +
        `<div><span class="k">last prompt</span> ${esc(cl.lastPrompt) || '-'}</div>` +
        `<div><span class="k">last reply</span> ${esc(cl.lastReply) || '-'}</div>` +
        recentLogHtml('claude') + `<button class="closepin">close</button>`;
    } else {
      const c = (state.cubicles || []).find((x) => x.agentId === pinned.id);
      if (!c) { pinned = null; panel.classList.add('hidden'); return; }
      panel.innerHTML = `<h3 style="color:${c.color}">subagent ${esc(c.agentId)}</h3>` +
        `<div><span class="k">status</span> ${c.status}</div><div><span class="k">tool</span> ${c.tool ?? '—'}</div>` +
        recentLogHtml(c.agentId) + `<button class="closepin">close</button>`;
    }
    const btn = panel.querySelector('.closepin');
    if (btn) btn.onclick = () => { pinned = null; };
    return;
  }
  const zones = [{ id: 'claude', kind: 'claude', x: lay.claudeAnchor.x, y: lay.claudeAnchor.y }];
  for (const id in actors) { if (actors[id].phase === 'out') continue; const s = lay.cubicleSlot(actors[id].slot); const c = (state.cubicles || []).find((x) => x.agentId === id); if (c) zones.push({ id, kind: 'cubicle', x: s.x, y: s.y, c }); }
  const z = nearestZone(player.x, player.y, zones, 26);
  if (!z) { panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden');
  if (z.kind === 'claude') {
    const cl = state.claude || {};
    panel.innerHTML = `<h3>🟧 Claude</h3><div><span class="k">status</span> ${cl.status ?? '-'}${cl.tool ? ' · ' + esc(cl.tool) : ''}</div><div><span class="k">last reply</span> ${esc(cl.lastReply) || '-'}</div>`;
  } else {
    const c = z.c;
    panel.innerHTML = `<h3 style="color:${c.color}">subagent ${esc(c.agentId)}</h3><div><span class="k">status</span> ${c.status}</div><div><span class="k">tool</span> ${c.tool ?? '—'}</div>`;
  }
}

// --- theme switcher + talk box (unchanged) ---
const themesEl = document.getElementById('themes');
for (const key of Object.keys(THEMES)) {
  const b = document.createElement('button');
  b.textContent = THEMES[key].name;
  b.className = key === theme ? 'active' : '';
  b.onclick = () => { theme = key; [...themesEl.children].forEach((c) => c.classList.remove('active')); b.classList.add('active'); };
  themesEl.appendChild(b);
}
const sayForm = document.getElementById('say');
const sayInput = document.getElementById('sayInput');
sayForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = sayInput.value.trim();
  if (!text) return;
  sayInput.value = '';
  try { await fetch('/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); } catch { /* ignore */ }
});

// --- customization panel ---
const cBtn = document.getElementById('customizeBtn');
const cPanel = document.getElementById('customize');
const cShirt = document.getElementById('cShirt');
const cHair = document.getElementById('cHair');
const cName = document.getElementById('cName');
cShirt.value = custom.shirt;
cHair.value = custom.hair;
cName.value = custom.name;
cBtn.addEventListener('click', () => cPanel.classList.toggle('hidden'));
function onCustomChange() {
  custom = sanitizeCustom({ shirt: cShirt.value, hair: cHair.value, name: cName.value });
  saveCustom();
}
for (const el of [cShirt, cHair, cName]) el.addEventListener('input', onCustomChange);

// --- loop ---
function frame(ts) { nowMs = ts || 0; step(); render(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
