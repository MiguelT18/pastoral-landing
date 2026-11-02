// Run: node --test src/scripts/daylight.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skyAt } from './daylight.ts';

const nov = new Date(2026, 10, 2);

test('day and night follow the clock', () => {
  const noon = skyAt(nov, 12), midnight = skyAt(nov, 0);
  assert.ok(noon.sun[1] > 0.9, 'noon sun high');
  assert.equal(noon.day, 1);
  assert.ok(midnight.sun[1] < -0.5, 'midnight sun below');
  assert.equal(midnight.night, 1);
});

test('the sun rises in the east (-z) and sets in the west (+z)', () => {
  const am = skyAt(nov, 6.2), pm = skyAt(nov, 17.8);
  assert.ok(Math.abs(am.sun[1]) < 0.15 && am.sun[2] < -0.8, `sunrise ${am.sun}`);
  assert.ok(Math.abs(pm.sun[1]) < 0.15 && pm.sun[2] > 0.8, `sunset ${pm.sun}`);
  assert.ok(am.golden > 0.5 && pm.golden > 0.5);
});

test('factors stay in range and the moon is a unit vector', () => {
  for (let h = 0; h < 24; h += 0.25) {
    const s = skyAt(nov, h);
    for (const f of [s.day, s.golden, s.night]) assert.ok(f >= 0 && f <= 1);
    assert.ok(Math.abs(Math.hypot(...s.moon) - 1) < 1e-9);
  }
});
