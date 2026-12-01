import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './contract.js';
import { initialState, reduce } from './reducer.js';
import { latestAssistantText } from './transcript.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url)); // src/
const PUBLIC = path.join(ROOT, '..', 'public');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

async function serveFile(res, absPath) {
  try {
    const body = await readFile(absPath);
    res.writeHead(200, { 'content-type': TYPES[path.extname(absPath)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}

export function createServer({ inboundTimeoutMs = 25000, logCap = 500 } = {}) {
  let seq = 0;
  let state = initialState();
  const buffer = [];            // normalized events with id/ts (for SSE replay)
  const sseClients = new Set(); // http.ServerResponse
  const inboundQueue = [];      // { text }
  const waiters = [];           // { res, timer }

  function ingest(raw) {
    const partial = normalize(raw);
    if (!partial) return null;
    if (partial.kind === 'turn_end' && partial.text == null && raw.transcript_path) {
      partial.text = latestAssistantText(raw.transcript_path);
    }
    const evt = { id: ++seq, ts: Date.now(), ...partial };
    buffer.push(evt);
    if (buffer.length > logCap) buffer.shift();
    state = reduce(state, evt);
    const frame = `id: ${evt.id}\nevent: office\ndata: ${JSON.stringify(evt)}\n\n`;
    for (const res of sseClients) res.write(frame);
    return evt;
  }

  function pushInbound(text) {
    const item = { text };
    const w = waiters.shift();
    if (w) {
      clearTimeout(w.timer);
      sendJson(w.res, 200, item);
    } else {
      inboundQueue.push(item);
    }
  }

  function takeInbound(res) {
    if (inboundQueue.length) return sendJson(res, 200, inboundQueue.shift());
    const waiter = { res, timer: null };
    waiter.timer = setTimeout(() => {
      remove(waiters, waiter);
      res.writeHead(204).end();
    }, inboundTimeoutMs);
    waiters.push(waiter);
    res.on('close', () => {
      clearTimeout(waiter.timer);
      remove(waiters, waiter);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/hook') {
      return readJson(req, (body) => {
        const evt = ingest(body);
        sendJson(res, 200, evt ? { ok: true, id: evt.id } : { ignored: true });
      });
    }
    if (req.method === 'POST' && url.pathname === '/say') {
      return readJson(req, (body) => {
        const text = typeof body?.text === 'string' ? body.text : '';
        pushInbound(text);
        sendJson(res, 200, { ok: true });
      });
    }
    if (req.method === 'GET' && url.pathname === '/inbound') return takeInbound(res);
    if (req.method === 'GET' && url.pathname === '/state') return sendJson(res, 200, state);
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write(`event: snapshot\ndata: ${JSON.stringify(state)}\n\n`);
      sseClients.add(res);
      const hb = setInterval(() => res.write(': hb\n\n'), 15000);
      req.on('close', () => {
        clearInterval(hb);
        sseClients.delete(res);
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      return serveFile(res, path.join(PUBLIC, 'index.html'));
    }
    if (req.method === 'GET' && url.pathname === '/lib/reducer.js') {
      return serveFile(res, path.join(ROOT, 'reducer.js'));
    }
    if (req.method === 'GET' && /^\/public\/(geometry|sprites|world|layout|camera|ambient|customize)\.js$/.test(url.pathname)) {
      const name = url.pathname.slice('/public/'.length);
      return serveFile(res, path.join(ROOT, name));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/public/')) {
      const rel = url.pathname.slice('/public/'.length);
      const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
      return serveFile(res, path.join(PUBLIC, safe));
    }
    res.writeHead(404).end();
  });

  return server;
}

function readJson(req, cb) {
  let data = '';
  req.on('data', (c) => (data += c));
  req.on('end', () => {
    try {
      cb(data ? JSON.parse(data) : {});
    } catch {
      cb({});
    }
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function remove(arr, item) {
  const i = arr.indexOf(item);
  if (i >= 0) arr.splice(i, 1);
}

// Run directly: `npm run serve`
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 4319;
  createServer().listen(port, '127.0.0.1', () => console.log(`The Office server on http://localhost:${port}`));
}
