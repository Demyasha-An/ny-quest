import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveMode } from '../../src/mode.ts';

test('в боевой сборке локальные режимы недоступны', () => {
  assert.equal(resolveMode(new URLSearchParams('dev=1'), '', false), 'gate');
  assert.equal(resolveMode(new URLSearchParams('dev=server'), '', false), 'gate');
  assert.equal(resolveMode(new URLSearchParams('dev=1'), 'init-data', false), 'telegram');
  assert.equal(resolveMode(new URLSearchParams(''), 'init-data', false), 'telegram');
  assert.equal(resolveMode(new URLSearchParams(''), '', false), 'gate');
});

test('в отладочной сборке локальные режимы работают', () => {
  assert.equal(resolveMode(new URLSearchParams('dev=1'), '', true), 'dev-local');
  assert.equal(resolveMode(new URLSearchParams('dev=server'), '', true), 'dev-server');
  assert.equal(resolveMode(new URLSearchParams('dev=1'), 'init-data', true), 'dev-local');
  assert.equal(resolveMode(new URLSearchParams(''), 'init-data', true), 'telegram');
  assert.equal(resolveMode(new URLSearchParams(''), '', true), 'gate');
});
