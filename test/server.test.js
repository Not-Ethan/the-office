import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';

let server, base;

before(async () => {
  server = createServer({ inboundTimeoutMs: 150 });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

const hook = (body) =>
  fetch(`${base}/hook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('POST /hook ingests events and GET /state reflects them', async () => {
  await hook({ hook_event_name: 'SessionStart' });
  await hook({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' });
  await hook({ hook_event_name: 'PreToolUse', tool_name: 'Grep', agent_id: 'a1' });

  const state = await (await fetch(`${base}/state`)).json();
  assert.equal(state.awake, true);
  assert.equal(state.cubicles.length, 1);
  assert.equal(state.cubicles[0].agentId, 'a1');
  assert.equal(state.cubicles[0].tool, 'Grep');
  assert.equal(state.cubicles[0].status, 'running');
});

test('POST /hook ignores non-visualized events without error', async () => {
  const res = await hook({ hook_event_name: 'Notification' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ignored, true);
});

test('POST /say enqueues; GET /inbound drains it immediately', async () => {
  await fetch(`${base}/say`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hello claude' }) });
  const res = await fetch(`${base}/inbound`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'hello claude' });
});

test('GET /inbound long-polls then returns 204 when nothing arrives', async () => {
  const t0 = Date.now();
  const res = await fetch(`${base}/inbound`);
  assert.equal(res.status, 204);
  assert.ok(Date.now() - t0 >= 140, 'should have waited ~the inbound timeout');
});

test('a waiting GET /inbound is resolved by a later POST /say', async () => {
  const pending = fetch(`${base}/inbound`); // opens the long-poll first
  await new Promise((r) => setTimeout(r, 20));
  await fetch(`${base}/say`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'wake up' }) });
  const res = await pending;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'wake up' });
});

test('GET /events streams a snapshot then live events', async () => {
  const res = await fetch(`${base}/events`, { headers: { accept: 'text/event-stream' } });
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  const reader = res.body.getReader();
  const first = new TextDecoder().decode((await reader.read()).value);
  assert.match(first, /event: snapshot/);
  // trigger a live event and read the next chunk
  await hook({ hook_event_name: 'UserPromptSubmit', prompt: 'hi there' });
  let buf = '';
  while (!buf.includes('event: office')) buf += new TextDecoder().decode((await reader.read()).value);
  assert.match(buf, /"kind":"prompt"/);
  await reader.cancel();
});

test('GET / serves the office HTML', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /<canvas/);
});

test('GET /lib/reducer.js serves the shared reducer module', async () => {
  const res = await fetch(`${base}/lib/reducer.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.match(await res.text(), /export function reduce/);
});

test('GET /public/style.css serves CSS', async () => {
  const res = await fetch(`${base}/public/style.css`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /css/);
});

test('unknown path still 404s', async () => {
  const res = await fetch(`${base}/nope`);
  assert.equal(res.status, 404);
});

import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('a Stop event with transcript_path sets claude.lastReply from the transcript', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'office-srv-tx-'));
  const tp = path.join(dir, 'session.jsonl');
  writeFileSync(tp, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'bridged reply' }] } }) + '\n');

  await hook({ hook_event_name: 'Stop', transcript_path: tp });
  const state = await (await fetch(`${base}/state`)).json();
  assert.equal(state.claude.lastReply, 'bridged reply');
});

test('an inline reply on Stop still wins (mock feeder path)', async () => {
  await hook({ hook_event_name: 'Stop', reply: 'inline wins' });
  const state = await (await fetch(`${base}/state`)).json();
  assert.equal(state.claude.lastReply, 'inline wins');
});

test('serves the new pure modules (layout, camera) to the browser', async () => {
  for (const name of ['layout', 'camera']) {
    const res = await fetch(`${base}/public/${name}.js`);
    assert.equal(res.status, 200, `${name}.js should 200`);
    assert.match(res.headers.get('content-type'), /javascript/);
  }
});

test('serves ambient.js to the browser', async () => {
  const res = await fetch(`${base}/public/ambient.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
});

test('serves customize.js to the browser', async () => {
  const res = await fetch(`${base}/public/customize.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
});
