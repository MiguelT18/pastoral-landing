// Run: node --test src/scripts/track.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STOPS, N, START, locate, camU, copyAlpha, pAt, curveT } from './track.ts';

test('stops tile the track', () => {
  assert.equal(START[0], 0);
  for (let i = 1; i < N; i++) assert.ok(START[i] > START[i - 1]);
  assert.deepEqual(locate(0), { i: 0, t: 0 });
  assert.equal(locate(1).i, N - 1);
  assert.equal(locate(START[3]).i, 3);
  assert.equal(locate(START[3] - 1e-6).i, 2);
});

test('camera rests at each stop and never runs backwards', () => {
  for (let i = 0; i < N; i++) assert.ok(Math.abs(camU(START[i]) - i) < 1e-9);
  let last = -1;
  for (let k = 0; k <= 2000; k++) {
    const u = camU(k / 2000);
    assert.ok(u >= last - 1e-9, `backwards at ${k}`);
    last = u;
  }
  assert.equal(camU(1), N - 1);
});

test('copy is readable while the camera holds, gone while it travels', () => {
  assert.equal(copyAlpha(0, 0), 1);
  assert.equal(copyAlpha(N - 1, 1), 1);
  for (let i = 0; i < N; i++) {
    assert.equal(copyAlpha(i, pAt(i, Math.min(0.3, STOPS[i].hold - 0.1))), 1, `stop ${i} at rest`);
    if (i < N - 1) assert.equal(copyAlpha(i, pAt(i, (STOPS[i].hold + 1) / 2)), 0, `stop ${i} in transit`);
  }
  // never two stops' copy fully lit at once
  for (let k = 0; k <= 2000; k++) {
    const lit = STOPS.filter((_, i) => copyAlpha(i, k / 2000) > 0.5).length;
    assert.ok(lit <= 1, `overlap at ${k}`);
  }
});

test('the peak gets the most scroll room', () => {
  const max = Math.max(...STOPS.map((s) => s.w));
  assert.equal(STOPS.find((s) => s.w === max)?.id, 'vitral');
});

test('curveT lands each route point on its stop, waypoints in between', () => {
  const knots = [0, 0.35, 0.65, 0.88, 1, 2, 3];
  const M = knots.length - 1;
  knots.forEach((u, k) => assert.ok(Math.abs(curveT(knots, u) - k / M) < 1e-9));
  assert.ok(Math.abs(curveT(knots, 1.5) - 4.5 / M) < 1e-9);
  assert.equal(curveT(knots, 3), 1);
});
