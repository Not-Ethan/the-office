// Start the office server (port 4319) detached if it isn't already listening.
// Invoked by the SessionStart hook; must return quickly (never block the session).
import net from 'node:net';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.OFFICE_PORT) || 4319;
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // plugin/repo root

const probe = net.connect(PORT, '127.0.0.1');
probe.setTimeout(500);
probe.once('connect', () => { probe.destroy(); process.exit(0); }); // already up
let started = false;
const start = () => {
  if (started) return;
  started = true;
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT) },
  });
  child.unref();
  process.exit(0);
};
probe.once('timeout', () => { probe.destroy(); start(); });
probe.once('error', start);
