import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOM_DEFAULTS, sanitizeCustom, playerPalette } from '../src/customize.js';

test('defaults are a 6-hex shirt + hair and a non-empty name', () => {
  assert.match(CUSTOM_DEFAULTS.shirt, /^#[0-9a-fA-F]{6}$/);
  assert.match(CUSTOM_DEFAULTS.hair, /^#[0-9a-fA-F]{6}$/);
  assert.ok(CUSTOM_DEFAULTS.name.length > 0);
});

test('sanitizeCustom fills defaults for missing/garbage input', () => {
  assert.deepEqual(sanitizeCustom(null), CUSTOM_DEFAULTS);
  assert.deepEqual(sanitizeCustom({}), CUSTOM_DEFAULTS);
  assert.deepEqual(sanitizeCustom('nope'), CUSTOM_DEFAULTS);
});

test('sanitizeCustom keeps valid hex colors and rejects bad ones', () => {
  const c = sanitizeCustom({ shirt: '#abcdef', hair: 'red', name: 'Ada' });
  assert.equal(c.shirt, '#abcdef');
  assert.equal(c.hair, CUSTOM_DEFAULTS.hair); // "red" is not 6-hex
  assert.equal(c.name, 'Ada');
});

test('sanitizeCustom clamps name to 16 chars and falls back when empty', () => {
  assert.equal(sanitizeCustom({ name: 'x'.repeat(40) }).name.length, 16);
  assert.equal(sanitizeCustom({ name: '' }).name, CUSTOM_DEFAULTS.name);
  assert.equal(sanitizeCustom({ name: 42 }).name, CUSTOM_DEFAULTS.name);
});

test('playerPalette overrides shirt (S) and hair (h), keeps the rest', () => {
  const base = { o: '#000', h: '#111', k: '#222', e: '#333', S: '#444', P: '#555', b: '#666' };
  const p = playerPalette(base, { shirt: '#ff0000', hair: '#00ff00', name: 'Z' });
  assert.equal(p.S, '#ff0000');
  assert.equal(p.h, '#00ff00');
  assert.equal(p.o, '#000'); // untouched
  assert.equal(p.P, '#555');
});
