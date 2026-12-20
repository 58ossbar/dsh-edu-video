import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShotLine, runShotLine } from '../lib/command.js';
import { createShotCommand } from '../lib/command.js';

test('parseShotLine accepts raw command input', () => {
  const parsed = parseShotLine('/shot list {}');
  assert.equal(parsed.action, 'list');
  assert.deepEqual(parsed.payload, {});
});

test('parseShotLine rejects invalid JSON', () => {
  assert.throws(() => parseShotLine('/shot create {oops'), /payload is not JSON/);
});

test('runShotLine formats service results as command output', async () => {
  const service = { list: async () => ({ projects: [] }) };
  const result = await runShotLine(service, '/shot list {}');
  assert.equal(result.kind, 'success');
  assert.deepEqual(JSON.parse(result.text), { ok: true, action: 'list', data: { projects: [] } });
});

test('createShotCommand exposes a command descriptor', () => {
  const command = createShotCommand({ service: {} });
  assert.equal(command.name, 'shot');
  assert.equal(command.input.hint, '<action> <json>');
});
