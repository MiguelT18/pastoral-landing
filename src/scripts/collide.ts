type P = { x: number; y: number; z: number };

/**
 * Pushes overlapping spheres apart, in place. Each moves in proportion to its weight:
 * a placed piece (weight 0) stays put and the one still flying steps around it.
 */
export function separate(p: P[], r: number[], w: number[], iterations = 3) {
  for (let it = 0; it < iterations; it++)
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) {
        const k = w[i] + w[j];
        if (k <= 0) continue;
        const dx = p[i].x - p[j].x, dy = p[i].y - p[j].y, dz = p[i].z - p[j].z;
        const d = Math.hypot(dx, dy, dz), min = r[i] + r[j];
        if (d >= min || d < 1e-6) continue;
        const push = (min - d) / d / k, a = push * w[i], b = push * w[j];
        p[i].x += dx * a; p[i].y += dy * a; p[i].z += dz * a;
        p[j].x -= dx * b; p[j].y -= dy * b; p[j].z -= dz * b;
      }
}
