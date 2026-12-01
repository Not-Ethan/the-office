import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { latestAssistantText } from '../src/transcript.js';

function fixture(lines) {
  const dir = mkdtempSync(path.join(tmpdir(), 'office-tx-'));
  const p = path.join(dir, 'session.jsonl');
  writeFileSync(p, lines.map((l) => JSON.stringify(l)).join('\n'));
  return p;
}

test('returns the last assistant text turn, concatenating text blocks', () => {
  const p = fixture([
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'Part one. ' }, { type: 'text', text: 'Part two.' }] } },
  ]);
  assert.equal(latestAssistantText(p), 'Part one. Part two.');
});

test('skips a trailing assistant entry that has no text (thinking/tool_use only)', () => {
  const p = fixture([
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'the real reply' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: {} }] } },
  ]);
  assert.equal(latestAssistantText(p), 'the real reply');
});

test('ignores sidechain (subagent) assistant entries', () => {
  const p = fixture([
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'main reply' }] } },
    { type: 'assistant', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'subagent chatter' }] } },
  ]);
  assert.equal(latestAssistantText(p), 'main reply');
});

test('returns null for a missing file or no assistant text', () => {
  assert.equal(latestAssistantText('/no/such/file.jsonl'), null);
  const p = fixture([{ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'only user' }] } }]);
  assert.equal(latestAssistantText(p), null);
});

test('skips malformed lines without throwing', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'office-tx-'));
  const p = path.join(dir, 's.jsonl');
  writeFileSync(p, '{not json\n' + JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } }) + '\n\n');
  assert.equal(latestAssistantText(p), 'ok');
});
