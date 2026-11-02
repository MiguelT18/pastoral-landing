// Where the sun and moon are over Tarija at a given moment, in scene axes: east = -z, north = -x, up = +y.
const RAD = Math.PI / 180;
const LAT = -21.5 * RAD;
const SYNODIC = 29.530588;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

export type Vec3 = [number, number, number];

const smooth = (x: number, a: number, b: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Direction of a body with declination dec and hour angle ha (radians). */
function dir(dec: number, ha: number): Vec3 {
  const e = -Math.cos(dec) * Math.sin(ha);
  const n = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(ha);
  const u = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(ha);
  return [-n, u, -e];
}

/** The south celestial pole: the sky turns around this axis. */
export const POLE: Vec3 = [Math.cos(LAT), -Math.sin(LAT), 0];

/** Sun and moon from the visitor's clock. `hour` overrides the local hour (for ?h= testing). */
export function skyAt(date: Date, hour?: number) {
  // shortcut: local clock time stands in for solar time, and the moon shares the sun's declination; fine for a mood sky.
  const h = hour ?? date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const start = new Date(date.getFullYear(), 0, 0).getTime();
  const doy = (date.getTime() - start) / 864e5;
  const dec = -23.44 * RAD * Math.cos((2 * Math.PI * (doy + 10)) / 365);
  const ha = (h - 12) * 15 * RAD;
  const phase = ((((date.getTime() - NEW_MOON) / 864e5) % SYNODIC) + SYNODIC) % SYNODIC / SYNODIC;
  const sun = dir(dec, ha);
  const moon = dir(dec, ha - phase * 2 * Math.PI);
  const alt = Math.asin(sun[1]) / RAD;
  const day = smooth(alt, -6, 8);
  const golden = smooth(alt, -6, 1) * (1 - smooth(alt, 6, 22));
  return { sun, moon, phase, day, golden, night: 1 - day };
}
