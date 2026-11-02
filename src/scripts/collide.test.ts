// Run: node --test src/scripts/collide.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { separate } from './collide.ts';

test('overlapping spheres end up apart', () => {
  const p = [{ x: 0, y: 0, z: 0 }, { x: 0.5, y: 0, z: 0 }];
  separate(p, [0.5, 0.5], [1, 1], 1);
  assert.ok(Math.abs(p[1].x - p[0].x - 1) < 1e-9);
});

test('a placed piece (weight 0) stays put; the flying one is moved clear', () => {
  const p = [{ x: 0, y: 0, z: 0 }, { x: 0.2, y: 0, z: 0 }];
  separate(p, [0.5, 0.5], [0, 1], 1);
  assert.deepEqual(p[0], { x: 0, y: 0, z: 0 });
  assert.ok(Math.abs(p[1].x - 1) < 1e-9);
});

test('two placed pieces are never moved', () => {
  const p = [{ x: 0, y: 0, z: 0 }, { x: 0.2, y: 0, z: 0 }];
  separate(p, [0.5, 0.5], [0, 0]);
  assert.deepEqual(p, [{ x: 0, y: 0, z: 0 }, { x: 0.2, y: 0, z: 0 }]);
});
