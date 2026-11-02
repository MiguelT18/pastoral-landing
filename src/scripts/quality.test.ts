// Run: node --test src/scripts/quality.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTier } from './quality.ts';

test('tiers follow the hardware', () => {
  assert.equal(pickTier(false, { hardwareConcurrency: 12, deviceMemory: 8 }), 'high');
  assert.equal(pickTier(false, { hardwareConcurrency: 4, deviceMemory: 8 }), 'mid');
  assert.equal(pickTier(true, { hardwareConcurrency: 8, deviceMemory: 8 }), 'mid');
  assert.equal(pickTier(true, { hardwareConcurrency: 4 }), 'low');
  assert.equal(pickTier(false, { hardwareConcurrency: 12, deviceMemory: 2 }), 'low');
  assert.equal(pickTier(false, { hardwareConcurrency: 12, deviceMemory: 8 }, 'ANGLE (Google, SwiftShader Device)'), 'low');
});

test('?q= forces a tier, junk is ignored', () => {
  assert.equal(pickTier(true, { hardwareConcurrency: 2 }, '', 'high'), 'high');
  assert.equal(pickTier(false, { hardwareConcurrency: 12, deviceMemory: 8 }, '', 'nope'), 'high');
});
