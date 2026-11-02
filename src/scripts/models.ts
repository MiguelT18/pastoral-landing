import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Q, type Quality } from './quality';
import { POLE, type Vec3 } from './daylight';

// World layout: facade at z=0, nave runs to the back wall at z=-40, Tarija valley beyond.
export const NAVE = { w: 12, h: 11, back: -40 };
export const ROSE = new THREE.Vector3(0, 7, NAVE.back + 0.3);
export const ROSE_R = 3;
// One colour per pastoral area, same order as data/pu.ts `areas`.
export const PETAL_COLORS = [0x2f62e0, 0xd8402f, 0x2fae6c, 0xf2a62e, 0x9045dc];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

let glow: THREE.Texture | undefined;
export function glowTexture() {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(c);
  return glow;
}

let flameTex: THREE.Texture | undefined;
/** A candle flame: a teardrop, white core to orange edge. */
function flameTexture() {
  if (flameTex) return flameTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 96, 2, 32, 84, 60);
  r.addColorStop(0, 'rgba(255,255,245,1)');
  r.addColorStop(0.2, 'rgba(255,236,160,1)');
  r.addColorStop(0.55, 'rgba(255,150,45,0.85)');
  r.addColorStop(1, 'rgba(255,80,20,0)');
  g.fillStyle = r;
  g.filter = 'blur(2px)';
  g.beginPath();
  g.moveTo(32, 4);
  g.bezierCurveTo(40, 40, 54, 70, 50, 96);
  g.bezierCurveTo(46, 122, 18, 122, 14, 96);
  g.bezierCurveTo(10, 70, 24, 40, 32, 4);
  g.fill();
  flameTex = new THREE.CanvasTexture(c);
  flameTex.colorSpace = THREE.SRGBColorSpace;
  return flameTex;
}

const sprite = (color: number, scale: number, opacity = 1, depthTest = true) => {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, depthTest, fog: false }),
  );
  s.scale.setScalar(scale);
  return s;
};

const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

// Value noise + fbm shared by the sky dome and the stars (clouds dim the stars behind them).
const SKY_NOISE = `
  float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  // thin high clouds, projected on a flat layer so they flatten toward the horizon
  float clouds(vec3 d, float t){
    float h = d.y;
    vec2 p = d.xz / (max(h, 0.0) + 0.22) * 0.9 + vec2(t * 0.006, t * 0.003);
    float c = smoothstep(0.52, 0.85, fbm(vec3(p, 1.7)));
    return c * smoothstep(-0.02, 0.12, h) * (1.0 - smoothstep(0.55, 0.95, h));
  }
`;

const MOON_POS = new THREE.Vector3(-170, 200, -290);
// Milky Way: the great circle with this normal arcs from the right horizon up over the valley
const BAND = new THREE.Vector3(-0.3, 0.85, 0.45).normalize();

function moonTexture() {
  const c = document.createElement('canvas');
  const S = (c.width = c.height = 256), R = S / 2 - 2;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(S / 2, S / 2, R, 0, Math.PI * 2);
  g.clip();
  // limb darkening: bright centre, greyer edge
  const base = g.createRadialGradient(S * 0.46, S * 0.44, 0, S / 2, S / 2, R);
  base.addColorStop(0, '#f6f3ea');
  base.addColorStop(0.75, '#ddd8cc');
  base.addColorStop(1, '#9d9a92');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  // maria: soft grey seas, clustered like the near side
  g.filter = 'blur(6px)';
  for (const [x, y, r] of [[0.36, 0.34, 0.16], [0.52, 0.3, 0.12], [0.6, 0.45, 0.14], [0.42, 0.55, 0.1], [0.3, 0.6, 0.09], [0.66, 0.62, 0.07]]) {
    g.fillStyle = `rgba(105,108,120,${rand(0.35, 0.55)})`;
    g.beginPath();
    g.ellipse(x * S, y * S, r * S * rand(0.9, 1.3), r * S, rand(0, Math.PI), 0, Math.PI * 2);
    g.fill();
  }
  g.filter = 'none';
  // craters: dark floor, lit rim
  for (let i = 0; i < 28; i++) {
    const x = rand(0.15, 0.85) * S, y = rand(0.15, 0.85) * S, r = rand(1.5, 7);
    g.fillStyle = 'rgba(80,80,90,0.25)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,250,0.3)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, y, r, Math.PI * 0.9, Math.PI * 1.9);
    g.stroke();
  }
  speckle(g, S, 600, '60,60,70', 0.15, [0.4, 1.2]);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sky(scene: THREE.Scene, mobile: boolean) {
  const group = new THREE.Group();
  const time = { value: 0 };
  const u = {
    uTime: time,
    uMoon: { value: MOON_POS.clone().normalize() },
    uSun: { value: new THREE.Vector3(0, -1, 0) },
    uBand: { value: BAND.clone() },
    uDay: { value: 0 },
    uGold: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(480, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: u,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uMoon; uniform vec3 uSun; uniform vec3 uBand; uniform float uDay; uniform float uGold; varying vec3 vDir;
        ${SKY_NOISE}
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y, night = 1.0 - uDay;
          // night: deep indigo zenith down to a hazier violet horizon; day: pale horizon up to a clear blue
          vec3 nightCol = mix(vec3(0.05, 0.042, 0.078), vec3(0.004, 0.007, 0.026), pow(smoothstep(-0.02, 0.75, h), 0.55));
          vec3 dayCol = mix(vec3(0.62, 0.70, 0.82), vec3(0.13, 0.28, 0.62), pow(smoothstep(-0.02, 0.7, h), 0.6));
          vec3 col = mix(nightCol, dayCol, uDay);
          // warm band on the horizon: toward the sun at dawn and dusk, the town glow over the valley (-z) at night
          vec3 sunH = normalize(vec3(uSun.x, 0.0, uSun.z) + 1e-5);
          vec3 glowDir = normalize(mix(vec3(0.0, 0.0, -1.0), sunH, clamp(uGold + uDay, 0.0, 1.0)) + 1e-5);
          float az = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), glowDir), 0.0);
          vec3 warm = (vec3(1.0, 0.42, 0.16) * pow(az, 5.0) * exp(-max(h, 0.0) * 7.0) * 0.6
                    + vec3(0.32, 0.16, 0.3) * pow(az, 2.0) * exp(-max(h, 0.0) * 3.0) * 0.07) * (night + uGold * 2.2);
          col += warm;
          // the sun's own glare, white by day, orange low on the horizon
          float s = max(dot(d, uSun), 0.0);
          col += mix(vec3(1.0, 0.92, 0.8), vec3(1.0, 0.55, 0.25), uGold) * (pow(s, 900.0) * 1.6 + pow(s, 16.0) * 0.08 + pow(s, 3.0) * 0.05 * uGold) * smoothstep(-0.12, 0.02, uSun.y);
          // moonlit aureole
          float m = max(dot(d, uMoon), 0.0);
          vec3 moonGlow = vec3(0.5, 0.58, 0.85) * (pow(m, 60.0) * 0.3 + pow(m, 8.0) * 0.035) * night * smoothstep(-0.05, 0.05, uMoon.y);
          col += moonGlow;
          // Milky Way: noisy band with darker dust lanes along its spine; only after dark
          float b = dot(d, uBand);
          float mw = fbm(d * 4.0) * 0.6 + fbm(d * 12.0) * 0.4;
          float lane = smoothstep(0.45, 0.72, fbm(d * 7.0 + 3.0)) * exp(-b * b * 180.0);
          float milky = exp(-b * b * 26.0) * smoothstep(0.3, 0.85, mw) * (1.0 - 0.85 * lane) * smoothstep(0.0, 0.3, h);
          col += vec3(0.16, 0.16, 0.22) * milky * 0.32 * night;
          // clouds: moon- and dawn-lit by night, white by day, gilded at golden hour
          float cl = clouds(d, uTime);
          vec3 cloudCol = mix(vec3(0.012, 0.012, 0.022) + moonGlow * 2.5, vec3(0.85, 0.86, 0.9), uDay) + warm * 0.9;
          col = mix(col, cloudCol, cl * mix(0.8, 0.9, uDay));
          col += (hash3(d * 900.0) - 0.5) * 0.0012; // dither against banding
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  dome.renderOrder = -2;
  group.add(dome);

  // stars over the whole sphere: the sky turns, so what is below the horizon now rises later
  const n = Math.round((mobile ? 2800 : 6000) * QL.particles);
  const pos = new Float32Array(n * 3), mag = new Float32Array(n), seed = new Float32Array(n), col = new Float32Array(n * 3);
  const temps = [new THREE.Color(0xa9c3ff), new THREE.Color(0xfff6ea), new THREE.Color(0xffd29a)];
  const v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    do {
      v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
    } while (v.lengthSq() > 1 || v.lengthSq() < 1e-4);
    v.normalize();
    if (i % 5 < 2) v.addScaledVector(BAND, -v.dot(BAND) * rand(0.75, 1)).normalize();
    v.multiplyScalar(470); // inside the dome, behind the far ridge
    pos.set([v.x, v.y, v.z], i * 3);
    mag[i] = 0.12 + Math.pow(Math.random(), 5) * 1.5;
    seed[i] = Math.random();
    const k = Math.random();
    c.copy(k < 0.25 ? temps[0] : k < 0.85 ? temps[1] : temps[2]);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const uNight = { value: 1 };
  const stars = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: time, uPx: { value: mobile ? 0.85 : 1 }, uNight },
      vertexShader: `uniform float uTime; uniform float uPx; uniform float uNight; attribute float aMag; attribute float aSeed; attribute vec3 aCol;
        varying vec3 vCol; varying float vA;
        ${SKY_NOISE}
        void main(){
          vec3 d = normalize(mat3(modelMatrix) * position); // world direction: the starfield rotates
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          float twinkle = 0.7 + 0.3 * sin(uTime * (1.2 + aSeed * 3.0) + aSeed * 60.0);
          float extinction = smoothstep(-0.02, 0.28, d.y); // thicker air near the horizon
          vA = aMag * twinkle * extinction * (1.0 - 0.9 * clouds(d, uTime)) * uNight;
          vCol = aCol;
          gl_PointSize = uPx * (1.6 + aMag * 2.8);
        }`,
      fragmentShader: `varying vec3 vCol; varying float vA;
        void main(){
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-r * r * 6.0) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vCol * a, 1.0);
        }`,
    }),
  );
  stars.renderOrder = -1;
  const starfield = new THREE.Group();
  starfield.add(stars);
  group.add(starfield);

  const sun = sprite(0xffb070, 150, 0.9);
  const sunMat = sun.material as THREE.SpriteMaterial;
  const moonMat = new THREE.MeshBasicMaterial({ map: moonTexture(), transparent: true, depthWrite: false, fog: false });
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(5, 48), moonMat);
  const halo = sprite(0xb8c8ff, 20, 0.5);
  const aureole = sprite(0x7f90c8, 80, 0.16);
  const moonParts = [moonDisc, halo, aureole];
  group.add(sun, aureole, halo, moonDisc);

  // mountains in layers: a hazy far range behind the black near ridge
  const ridgeAt = (z: number, color: number, y: (x: number) => number) => {
    const shape = new THREE.Shape();
    shape.moveTo(-700, -20);
    for (let x = -700; x <= 700; x += 10) shape.lineTo(x, y(x));
    shape.lineTo(700, -20);
    const mat = new THREE.MeshBasicMaterial({ color, fog: false });
    const ridge = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
    ridge.position.set(0, 0, z);
    ridge.renderOrder = -1;
    scene.add(ridge);
    return mat;
  };
  const ridges = [
    { mat: ridgeAt(-430, 0x1a1828, (x) => 34 + 20 * Math.sin(x * 0.007 + 2) + 9 * Math.sin(x * 0.023) + 4 * Math.sin(x * 0.09 + 0.5)), night: new THREE.Color(0x1a1828), day: new THREE.Color(0x9aa8bc), gold: new THREE.Color(0x9a7a84) },
    { mat: ridgeAt(-340, 0x06050a, (x) => 22 + 14 * Math.sin(x * 0.011) + 8 * Math.sin(x * 0.037 + 1) + 3 * Math.sin(x * 0.13)), night: new THREE.Color(0x06050a), day: new THREE.Color(0x66727a), gold: new THREE.Color(0x5a4440) },
  ];

  scene.add(group);

  const q = new THREE.Quaternion(), axis = new THREE.Vector3(...POLE), fwd = new THREE.Vector3(0, 0, 1), tmp = new THREE.Vector3();
  const sunWhite = new THREE.Color(0xfff1d6), sunOrange = new THREE.Color(0xffb070);
  return {
    group,
    time,
    /** Sky state from daylight.skyAt(). */
    set(s: { sun: Vec3; moon: Vec3; day: number; golden: number; night: number }) {
      u.uSun.value.set(...s.sun);
      u.uMoon.value.set(...s.moon);
      u.uDay.value = s.day;
      u.uGold.value = s.golden;
      uNight.value = s.night;
      sun.position.copy(u.uSun.value).multiplyScalar(400);
      sun.visible = s.sun[1] > -0.12;
      sunMat.color.copy(sunWhite).lerp(sunOrange, s.golden);
      sunMat.opacity = 0.06 * s.day + 0.22 * s.golden;
      const moonUp = THREE.MathUtils.smoothstep(s.moon[1], -0.03, 0.04) * (0.25 + 0.75 * s.night);
      tmp.copy(u.uMoon.value).multiplyScalar(340);
      for (const m of moonParts) m.position.copy(tmp);
      moonDisc.quaternion.setFromUnitVectors(fwd, tmp.clone().negate().normalize());
      moonMat.opacity = moonUp;
      (halo.material as THREE.SpriteMaterial).opacity = 0.5 * moonUp * s.night;
      (aureole.material as THREE.SpriteMaterial).opacity = 0.16 * moonUp * s.night;
      for (const r of ridges) r.mat.color.copy(r.night).lerp(r.day, s.day).lerp(r.gold, s.golden * 0.6);
    },
    /** Turn the starry sky about the celestial pole (radians); the Milky Way turns with it. */
    spin(angle: number) {
      q.setFromAxisAngle(axis, angle);
      starfield.quaternion.copy(q);
      u.uBand.value.copy(BAND).applyQuaternion(q);
    },
  };
}

function exterior(scene: THREE.Scene, out: THREE.Object3D, mobile: boolean) {
  // dry Tarija ground: ochre earth with tufts of grass; world.ts darkens it by night through `color`
  const groundMat = new THREE.MeshStandardMaterial({
    map: canvasTex((g, s) => {
      g.fillStyle = '#6b5a43';
      g.fillRect(0, 0, s, s);
      g.filter = 'blur(10px)';
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `hsla(${rand(30, 85)},${rand(15, 35)}%,${rand(22, 40)}%,0.45)`;
        g.beginPath();
        g.arc(Math.random() * s, Math.random() * s, rand(s * 0.04, s * 0.14), 0, Math.PI * 2);
        g.fill();
      }
      g.filter = 'none';
      speckle(g, s, 900, '58,70,34', 0.55, [0.6, 1.8]);
      speckle(g, s, 500, '120,104,70', 0.4, [0.5, 1.4]);
      speckle(g, s, 300, '30,24,16', 0.4, [0.5, 1.6]);
    }, 150, 150),
    color: 0x2a2730,
    roughness: 1,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  out.add(ground);

  // flagstone path from the church steps out to the hero camera: running-bond rows, each slab a little off
  const slabs: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0), HALF = 1.3;
  for (let z = 1.6; z < 22; ) {
    const d = rand(0.45, 0.7);
    for (let x = -HALF; x < HALF - 0.01; ) {
      let wd = rand(0.45, 0.85);
      if (HALF - x - wd < 0.3) wd = HALF - x; // no slivers at the edge
      slabs.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x + wd / 2 + rand(-0.02, 0.02), 0.03 + rand(-0.015, 0.015), z + d / 2 + rand(-0.02, 0.02)),
        new THREE.Quaternion().setFromAxisAngle(up, rand(-0.07, 0.07)),
        new THREE.Vector3(wd - 0.06, 1, d - 0.06),
      ));
      x += wd;
    }
    z += d;
  }
  const flagTex = stoneTex(1, 1);
  const path = new THREE.InstancedMesh(
    new RoundedBoxGeometry(1, 0.1, 1, 2, 0.03),
    new THREE.MeshStandardMaterial({ map: flagTex, bumpMap: flagTex, bumpScale: 1.5, roughness: 0.9 }),
    slabs.length,
  );
  const tint = new THREE.Color();
  slabs.forEach((m, i) => {
    path.setMatrixAt(i, m);
    path.setColorAt(i, tint.setHSL(rand(0.07, 0.11), rand(0.05, 0.15), rand(0.42, 0.72)));
  });
  path.castShadow = path.receiveShadow = !mobile;
  out.add(path);

  const wind = { value: 0 };
  const footprints = trees(out, mobile, wind);

  // colonial iron street lamps leading to the door
  const iron = new THREE.MeshStandardMaterial({ color: 0x1a1612, metalness: 0.65, roughness: 0.45 });
  const post = new THREE.LatheGeometry(
    [[0, 0], [0.22, 0], [0.22, 0.08], [0.17, 0.14], [0.12, 0.3], [0.085, 0.45], [0.07, 0.6], [0.06, 2.6], [0.09, 2.65], [0.09, 2.72], [0.06, 2.78], [0.05, 2.95], [0.12, 3.0], [0.12, 3.04], [0, 3.04]].map(([x, y]) => new THREE.Vector2(x, y)),
    14,
  );
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffa95a, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
  const street = new THREE.Group();
  const glows: THREE.Sprite[] = [];
  // the street lamps get their own glass so daylight can switch them off without dimming the closing lantern
  const glass = (lanternModel(iron).children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.clone();
  for (const z of [4, 9, 14]) {
    for (const x of [-3.2, 3.2]) {
      const p = new THREE.Mesh(post, iron);
      p.position.set(x, 0, z);
      const lamp = lanternModel(iron);
      (lamp.children[0] as THREE.Mesh).material = glass;
      lamp.scale.setScalar(0.8);
      lamp.position.set(x, 3.35, z);
      const glow = sprite(0xffc27a, 0.6, 0.9);
      glow.position.set(x, 3.35, z);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, 0.1, z);
      street.add(p, lamp, pool);
      out.add(glow);
      glows.push(glow);
    }
  }
  // six lamps of a dozen parts each, drawn as three meshes (iron, glass, pools)
  const merged = mergeByMaterial(street);
  merged.children.forEach((m) => (m.castShadow = (m as THREE.Mesh).material === iron && !mobile));
  out.add(merged);
  const lampLight = new THREE.PointLight(0xffb36b, 10, 0, 2);
  lampLight.position.set(0, 2.8, 9);
  scene.add(lampLight);
  for (const z of [4, 9, 14]) for (const x of [-3.2, 3.2]) footprints.push({ x, z, r: 0.45, h: 3 });
  const contact = contactShadows(out, footprints);
  return { wind, lamps: { glass, glows, poolMat, light: lampLight }, groundMat, contact };
}

/** One mesh per material for a static group: fewer draw calls. Source meshes need position/normal/uv. */
function mergeByMaterial(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    if (!byMat.has(mat)) byMat.set(mat, []);
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); // RoundedBox has no index, the rest do
    byMat.get(mat)!.push(geo.applyMatrix4(m.matrixWorld));
  });
  const g = new THREE.Group();
  byMat.forEach((geos, mat) => g.add(new THREE.Mesh(mergeGeometries(geos), mat)));
  return g;
}

let lanternGlass: THREE.Material | null = null;
/** A four-sided colonial lantern: tapered warm glass, iron corner bars, pyramid cap. Origin at the glass centre. */
function lanternModel(iron: THREE.Material) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.15, 0.5, 4, 1).rotateY(Math.PI / 4),
    (lanternGlass ??= new THREE.MeshStandardMaterial({ color: 0x3a2410, emissive: 0xffb35a, emissiveIntensity: 2.2, roughness: 0.2 })),
  );
  g.add(glass);
  // corner bars follow the taper
  const r0 = 0.15, r1 = 0.21, h = 0.25;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const b = new THREE.Vector3(Math.cos(a) * r0, -h, Math.sin(a) * r0);
    const t = new THREE.Vector3(Math.cos(a) * r1, h, Math.sin(a) * r1);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, b.distanceTo(t), 0.03), iron);
    bar.position.copy(b).add(t).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.clone().sub(b).normalize());
    g.add(bar);
  }
  g.add(rbox(0.3, 0.06, 0.3, iron, 0, -0.28, 0, 0.015), rbox(0.36, 0.05, 0.36, iron, 0, 0.27, 0, 0.015));
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.24, 4).rotateY(Math.PI / 4), iron);
  cap.position.y = 0.41;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 6), iron);
  finial.position.y = 0.56;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 16), iron);
  ring.position.y = 0.64;
  g.add(cap, finial, ring);
  return g;
}

type TreeSpec = {
  trunk: number; radius: number; depth: number; kids: [number, number]; spread: [number, number];
  decay: number; droop: number; leafFrom: number; leaves: number; leafSize: number; lean: number;
};

/**
 * Recursive branching: each branch is three slightly bent tapered segments, then forks into
 * thinner children; leaf clusters (alpha cards) sit along the outer branches. Irregular by construction.
 */
function growTree(sp: TreeSpec) {
  const bark: THREE.BufferGeometry[] = [];
  const leafPos: THREE.Vector3[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const seg = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), r0 > 0.08 ? 7 : 4, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    bark.push(g);
  };
  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, d: number) => {
    let a = start.clone();
    const cur = dir.clone();
    const end = rad * 0.62;
    const segs = d >= 3 ? 2 : 3;
    for (let s = 0; s < segs; s++) {
      cur.add(new THREE.Vector3(rand(-0.22, 0.22), rand(-0.1, 0.1) - sp.droop * d * 0.12, rand(-0.22, 0.22))).normalize();
      const b = a.clone().addScaledVector(cur, len / segs);
      seg(a, b, THREE.MathUtils.lerp(rad, end, s / segs), THREE.MathUtils.lerp(rad, end, (s + 1) / segs));
      if (d >= sp.leafFrom) for (let k = 0; k < sp.leaves / segs; k++) leafPos.push(b.clone().add(new THREE.Vector3(rand(-0.45, 0.45), rand(-0.35, 0.35), rand(-0.45, 0.45))));
      a = b;
    }
    if (d === sp.depth) return;
    const n = Math.round(rand(sp.kids[0], sp.kids[1]));
    for (let i = 0; i < n; i++) {
      // child leaves the parent at a random angle around it
      const side = new THREE.Vector3().crossVectors(cur, new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1))).normalize();
      const cd = cur.clone().applyAxisAngle(side, rand(sp.spread[0], sp.spread[1])).applyAxisAngle(cur, (i / n) * Math.PI * 2);
      grow(a, cd, len * sp.decay * rand(0.8, 1.1), end, d + 1);
    }
  };
  grow(new THREE.Vector3(), new THREE.Vector3(rand(-sp.lean, sp.lean), 1, rand(-sp.lean, sp.lean)).normalize(), sp.trunk, sp.radius, 0);

  // leaf cards, lit as if their normal pointed away from the crown centre
  const centre = leafPos.reduce((c, p) => c.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, leafPos.length));
  const cards = leafPos.map((p) => {
    const card = new THREE.PlaneGeometry(sp.leafSize * rand(0.75, 1.2), sp.leafSize * rand(0.75, 1.2));
    card.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-1.4, 1.4), rand(0, Math.PI * 2), rand(-0.6, 0.6))));
    card.translate(p.x, p.y, p.z);
    const n = p.clone().sub(centre).normalize().lerp(up, 0.35).normalize();
    const nrm = card.getAttribute('normal') as THREE.BufferAttribute;
    for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, n.x, n.y, n.z);
    return card;
  });
  return { bark: mergeGeometries(bark), leaves: mergeGeometries(cards) };
}

/** Wind sway by height, driven by instance position so neighbours do not move in lockstep. */
function sway(mat: THREE.Material, wind: { value: number }, amount: number) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
      #else
        float ph = 0.0;
      #endif
      float lift = max(position.y - 2.0, 0.0);
      transformed.x += sin(uWind * 1.1 + ph + position.y * 0.3) * ${amount.toFixed(3)} * lift;
      transformed.z += cos(uWind * 0.8 + ph * 1.7) * ${(amount * 0.6).toFixed(3)} * lift;`,
    );
  };
}

/** Molles (broad, drooping) and eucalyptus (tall, open crown), a few generated variants each, instanced. */
function trees(scene: THREE.Object3D, mobile: boolean, wind: { value: number }) {
  // Lambert, not Standard: foliage and bark are matte, and the white room environment made the cards shine like plastic
  const bark = new THREE.MeshLambertMaterial({
    map: canvasTex((g, s) => {
      g.fillStyle = '#3b2e24';
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 220; i++) {
        g.strokeStyle = `rgba(${Math.random() < 0.6 ? '15,10,6' : '110,95,80'},${rand(0.15, 0.5)})`;
        g.lineWidth = rand(1, 5);
        const x = Math.random() * s;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + rand(-10, 10), s * 0.33, x + rand(-10, 10), s * 0.66, x + rand(-6, 6), s);
        g.stroke();
      }
    }, 1, 2, 256),
  });
  sway(bark, wind, 0.02);
  // a sprig: thin twigs with narrow leaves along them, on transparent ground
  const sprig = (hue: number, sat: number, leafLen: [number, number]) =>
    canvasTex((g, s) => {
      for (let t = 0; t < 7; t++) {
        const x0 = rand(s * 0.2, s * 0.8), y0 = rand(s * 0.15, s * 0.85), ang = rand(0, Math.PI * 2), L = rand(s * 0.25, s * 0.4);
        g.strokeStyle = 'rgba(40,30,20,0.9)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x0 + Math.cos(ang) * L, y0 + Math.sin(ang) * L);
        g.stroke();
        for (let k = 0; k < 14; k++) {
          const f = k / 14;
          g.save();
          g.translate(x0 + Math.cos(ang) * L * f, y0 + Math.sin(ang) * L * f);
          g.rotate(ang + (k % 2 ? 1 : -1) * rand(0.5, 1.1));
          g.fillStyle = `hsl(${hue + rand(-10, 10)},${sat + rand(-8, 8)}%,${rand(18, 36)}%)`;
          g.beginPath();
          g.ellipse(rand(leafLen[0], leafLen[1]) / 2, 0, rand(leafLen[0], leafLen[1]) / 2, rand(2, 3.5), 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }
    }, 1, 1, 256);

  const species: (TreeSpec & { n: number; tex: THREE.Texture })[] = [
    // molle: short leaning trunk, wide forked crown with drooping outer branches
    { n: Math.round((mobile ? 18 : 38) * QL.trees), trunk: 2.4, radius: 0.26, depth: 4, kids: [2, 3], spread: [0.55, 0.95], decay: 0.74, droop: 1, leafFrom: 3, leaves: 4, leafSize: 1.6, lean: 0.18, tex: sprig(95, 38, [10, 18]) },
    // eucalyptus: tall straight trunk, narrow open crown, long blue-green leaves
    { n: Math.round((mobile ? 9 : 20) * QL.trees), trunk: 5.2, radius: 0.24, depth: 4, kids: [2, 3], spread: [0.3, 0.6], decay: 0.68, droop: 0.4, leafFrom: 3, leaves: 4, leafSize: 1.4, lean: 0.06, tex: sprig(150, 18, [18, 30]) },
  ];

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tint = new THREE.Color();
  const heroCam = new THREE.Vector2(7.5, 24);
  const VARIANTS = 3;
  // every tree placed so far, all species: a minimum spacing keeps the wood even instead of clumped
  const placed: THREE.Vector2[] = [];
  const footprints: { x: number; z: number; r: number; h: number }[] = [];
  species.forEach((sp) => {
    const leaves = new THREE.MeshLambertMaterial({ map: sp.tex, alphaTest: 0.4, side: THREE.DoubleSide });
    sway(leaves, wind, 0.03);
    // leaves lit from behind glow yellow-green instead of going black
    // shortcut: only the first directional light (sun or moon) shines through; it is the only one outdoors
    const swayCompile = leaves.onBeforeCompile;
    leaves.onBeforeCompile = (sh, rd) => {
      swayCompile.call(leaves, sh, rd);
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#if NUM_DIR_LIGHTS > 0
          outgoingLight += diffuseColor.rgb * vec3(1.0, 1.05, 0.7) * directionalLights[0].color * max(-dot(normal, directionalLights[0].direction), 0.0) * 0.3;
        #endif
        #include <opaque_fragment>`,
      );
    };
    for (let v = 0; v < VARIANTS; v++) {
      const tree = growTree(sp);
      const count = Math.ceil(sp.n / VARIANTS);
      const parts = [new THREE.InstancedMesh(tree.bark, bark, count), new THREE.InstancedMesh(tree.leaves, leaves, count)];
      for (let i = 0; i < count; i++) {
        let x: number, z: number;
        // off the camera path, and never right in front of the hero camera
        let tries = 0;
        do {
          x = (Math.random() < 0.5 ? 1 : -1) * rand(9, 46);
          z = rand(-66, 22);
        } while ((heroCam.distanceTo(new THREE.Vector2(x, z)) < 8 || placed.some((p) => p.distanceTo(new THREE.Vector2(x, z)) < 4.2)) && ++tries < 40);
        placed.push(new THREE.Vector2(x, z));
        const s = rand(0.85, 1.25);
        footprints.push({ x, z, r: sp.leafSize * 2.2 * s, h: (sp.trunk + 4) * s });
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(0, Math.PI * 2));
        m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s * rand(0.9, 1.1), s));
        tint.setHSL(rand(0.14, 0.24), 0.18, rand(0.55, 0.72)); // olive to yellow-green, tree by tree
        for (const p of parts) p.setMatrixAt(i, m);
        parts[1].setColorAt(i, tint);
      }
      // desktop only: the shadow map is baked once at load (world.ts), so the leaf cards cost nothing per frame
      for (const p of parts) {
        p.castShadow = p.receiveShadow = !mobile;
        scene.add(p);
      }
    }
  });
  return footprints;
}

type Footprint = { x: number; z: number; r: number; h: number; l?: number };
/**
 * Soft dark discs on the ground under trees, lamps and the chapel: they anchor everything at every tier,
 * including low/mid where there is no shadow map. By day they lean away from the sun and stretch as it drops.
 */
function contactShadows(out: THREE.Object3D, fps: Footprint[]) {
  fps.push({ x: 0, z: NAVE.back / 2, r: NAVE.w / 2 + 3, h: 12, l: -NAVE.back / 2 + 3 });
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.25, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, fps.length);
  mesh.renderOrder = 1; // after the ground, before the lamp pools
  out.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  function update(sun: [number, number, number], day: number) {
    const flat = Math.hypot(sun[0], sun[2]) || 1;
    const dx = -sun[0] / flat, dz = -sun[2] / flat;
    const low = day * (1 - Math.max(sun[1], 0)); // 0 at noon or night, up to 1 with the sun on the horizon
    fps.forEach((f, i) => {
      if (f.l) {
        // the chapel: an oval that only slides a little, its outline stays put
        p.set(f.x + dx * 3 * low, 0.03, f.z + dz * 3 * low);
        q.identity();
        sc.set(f.r * 2, 1, f.l * 2);
      } else {
        const shift = f.h * 0.3 * low;
        p.set(f.x + dx * shift, 0.03, f.z + dz * shift);
        q.setFromAxisAngle(Y, Math.atan2(dx, dz));
        sc.set(f.r * 2, 1, f.r * 2 * (1 + 1.2 * low));
      }
      mesh.setMatrixAt(i, m.compose(p, q, sc));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  update([0, -1, 0], 0);
  return { mat, update };
}

// ---- procedural textures (no downloads): drawn once on a canvas, tiled with `repeat`
// set by build() from the quality tier, before any texture or particle count is made
let QL: Quality = Q.high;

function canvasTex(draw: (g: CanvasRenderingContext2D, s: number) => void, rx: number, ry: number, size: number = QL.tex) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const speckle = (g: CanvasRenderingContext2D, s: number, n: number, rgb: string, a: number, r: [number, number]) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${rgb},${Math.random() * a})`;
    g.beginPath();
    g.arc(Math.random() * s, Math.random() * s, rand(r[0], r[1]), 0, Math.PI * 2);
    g.fill();
  }
};
/** Lime whitewash over adobe: soft blotches and grain. */
const whitewash = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    g.fillStyle = '#ddd3c1';
    g.fillRect(0, 0, s, s);
    g.filter = 'blur(18px)'; // soft clouds, not visible circles
    speckle(g, s, 220, '150,130,100', 0.1, [20, 70]);
    g.filter = 'none';
    speckle(g, s, 3000, '90,80,70', 0.12, [0.5, 1.6]);
  }, rx, ry);
/** Colonial clay tiles: curved tiles in overlapping rows, each a little different. */
const tiles = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    const cols = 8, rows = 4, tw = s / cols, th = s / rows;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        // canvas x runs down the slope (rows), canvas y along the eave (tiles side by side)
        const x = r * th, y = c * tw + (r % 2 ? tw / 2 : 0);
        const hue = rand(10, 22), l = rand(28, 40);
        const gr = g.createLinearGradient(0, y, 0, y + tw);
        gr.addColorStop(0, `hsl(${hue},55%,${l - 12}%)`);
        gr.addColorStop(0.5, `hsl(${hue},60%,${l + 6}%)`);
        gr.addColorStop(1, `hsl(${hue},55%,${l - 14}%)`);
        g.fillStyle = gr;
        for (const dy of [0, -s]) g.fillRect(x, y + dy, th, tw);
        g.fillStyle = 'rgba(20,8,4,0.55)';
        g.fillRect(x + th - 5, 0, 5, s);
      }
    speckle(g, s, 400, '30,40,20', 0.2, [1, 4]);
  }, rx, ry);
/** Fired-clay floor tiles with grout. */
const clayFloor = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    const n = 4, t = s / n;
    g.fillStyle = '#2a1a12';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = `hsl(${rand(14, 22)},${rand(38, 48)}%,${rand(22, 30)}%)`;
        g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      }
    speckle(g, s, 1500, '0,0,0', 0.18, [0.6, 2.5]);
  }, rx, ry);
const woodGrain = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    g.fillStyle = '#4b2e1b';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) {
      g.strokeStyle = `rgba(${Math.random() < 0.5 ? '25,12,6' : '120,80,50'},${rand(0.05, 0.25)})`;
      g.lineWidth = rand(0.5, 3);
      const y = Math.random() * s;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.3, y + rand(-8, 8), s * 0.7, y + rand(-8, 8), s, y);
      g.stroke();
    }
  }, rx, ry);
/** Knotty pine: pale gold boards, amber growth rings, a few dark knots with rings bent around them. */
const pine = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    g.fillStyle = '#d0a266';
    g.fillRect(0, 0, s, s);
    const knots = Array.from({ length: 4 }, () => [rand(0, s), rand(0, s), rand(6, 14)]);
    for (let i = 0; i < 110; i++) {
      const y = Math.random() * s;
      g.strokeStyle = `rgba(${Math.random() < 0.7 ? '160,95,40' : '235,200,150'},${rand(0.12, 0.4)})`;
      g.lineWidth = rand(0.6, 3);
      g.beginPath();
      for (let x = 0; x <= s; x += 8) {
        // grain bulges around each knot
        let dy = Math.sin(x * 0.01 + y) * 3;
        for (const [kx, ky, kr] of knots) {
          const d = y - ky;
          dy += Math.sign(d) * kr * 2.5 * Math.exp(-((x - kx) ** 2) / (kr * kr * 18)) * Math.exp(-(d * d) / (kr * kr * 9));
        }
        x ? g.lineTo(x, y + dy) : g.moveTo(x, y + dy);
      }
      g.stroke();
    }
    for (const [kx, ky, kr] of knots) {
      const gr = g.createRadialGradient(kx, ky, 0, kx, ky, kr);
      gr.addColorStop(0, 'rgba(70,35,12,0.95)');
      gr.addColorStop(0.6, 'rgba(110,60,22,0.8)');
      gr.addColorStop(1, 'rgba(150,90,40,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(kx, ky, kr * 1.6, kr, 0, 0, Math.PI * 2);
      g.fill();
    }
    speckle(g, s, 800, '120,70,30', 0.12, [0.4, 1.2]);
  }, rx, ry);
const stoneTex = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    g.fillStyle = '#9b8c78';
    g.fillRect(0, 0, s, s);
    speckle(g, s, 4000, '60,50,40', 0.25, [0.5, 2]);
    g.filter = 'blur(8px)';
    speckle(g, s, 200, '200,190,170', 0.12, [6, 30]);
    g.filter = 'none';
  }, rx, ry);
/** Ashlar masonry: cut blocks in running-bond courses, dark sunken mortar. One tile = 2 m at repeat 0.5/m. */
const ashlar = (rx: number, ry: number) =>
  canvasTex((g, s) => {
    g.fillStyle = '#4a4239';
    g.fillRect(0, 0, s, s);
    const rows = 6, rh = s / rows, joint = 4;
    for (let r = 0; r < rows; r++) {
      // block widths that sum to the tile width, so the courses wrap seamlessly
      const ws: number[] = [];
      let sum = 0;
      while (sum < s) sum += ws[ws.push(rand(110, 200)) - 1];
      let x = rand(0, s);
      for (const raw of ws) {
        const bw = (raw * s) / sum;
        const l = rand(44, 60);
        for (const ox of [0, -s]) {
          const gr = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
          gr.addColorStop(0, `hsl(${rand(28, 40)},${rand(10, 20)}%,${l + 4}%)`);
          gr.addColorStop(1, `hsl(${rand(28, 40)},${rand(10, 20)}%,${l - 6}%)`);
          g.fillStyle = gr;
          g.beginPath();
          g.roundRect(x + ox + joint / 2, r * rh + joint / 2, bw - joint, rh - joint, 4);
          g.fill();
        }
        x = (x + bw) % s;
      }
    }
    g.filter = 'blur(10px)'; // weathering stains
    speckle(g, s, 120, '40,32,24', 0.12, [10, 40]);
    g.filter = 'none';
    speckle(g, s, 5000, '50,44,36', 0.2, [0.5, 1.8]);
    speckle(g, s, 1500, '230,220,200', 0.12, [0.5, 1.4]);
  }, rx, ry);

/** Scale a box's UVs to metres (u x v = su x sv), so one texture repeat works for every size. */
const metresUV = (geo: THREE.BufferGeometry, su: number, sv: number) => {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
};
const rbox = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, r = 0.04) => {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), mat);
  m.position.set(x, y, z);
  return m;
};
const arch = (w: number, h: number, y0 = 0) => {
  // rectangle with a semicircular top, width w, total height h
  const s = new THREE.Shape();
  const r = w / 2;
  s.moveTo(-r, y0);
  s.lineTo(r, y0);
  s.lineTo(r, y0 + h - r);
  s.absarc(0, y0 + h - r, r, 0, Math.PI, false);
  s.lineTo(-r, y0);
  return s;
};

// Roof geometry shared by roof, back gable and facade: eave at x=±7.2, ridge at y=14.6.
const RIDGE = 14.6, EAVE_X = 7.2, SLOPE = (RIDGE - 10.9) / EAVE_X;
const roofY = (x: number) => RIDGE - Math.abs(x) * SLOPE;
// Inner ceiling (par y nudillo): boards from the wall top to a flat centre.
const NUD_X = 2.5, NUD_Y = 12.9;
// Skylight the camera leaves through (z range), cut through the nudillo and the roof.
const SKY0 = -27.5, SKY1 = -37.5;

/**
 * Colonial Tarija chapel: whitewashed adobe, stone plinth, clay-tile gable roof,
 * a bell gable (espadaña) on the facade, a par-y-nudillo wooden ceiling inside.
 * Rule against z-fighting: no two same-facing faces share a plane; parts overlap by >= 2 cm instead.
 */
function oratory(scene: THREE.Scene, mobile: boolean) {
  const { w, h, back } = NAVE;
  const T = 0.7; // wall thickness
  const len = -back + 0.7;
  // texture repeats are per metre: extrude/shape UVs are already metres, boxes go through metresUV
  const calTex = whitewash(0.25, 0.25);
  const cal = new THREE.MeshStandardMaterial({ map: calTex, bumpMap: calTex, bumpScale: 1.2, roughness: 0.95 });
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex(2, 1), bumpMap: stoneTex(2, 1), bumpScale: 1.5, roughness: 0.9 });
  // outside faces only: the nave stays whitewashed
  const ashTex = ashlar(0.5, 0.5);
  const ashlarMat = new THREE.MeshStandardMaterial({ map: ashTex, bumpMap: ashTex, bumpScale: 2, roughness: 0.92 });
  const wood = new THREE.MeshStandardMaterial({ map: woodGrain(2, 1), roughness: 0.75 });
  const darkWood = new THREE.MeshStandardMaterial({ map: woodGrain(1, 1), color: 0x8a6a55, roughness: 0.7 });
  const tileTex = tiles(1 / 1.4, 1 / 2);
  const tile = new THREE.MeshStandardMaterial({ map: tileTex, bumpMap: tileTex, bumpScale: 3, roughness: 0.85 });
  const boards = new THREE.MeshStandardMaterial({ map: woodGrain(0.5, 0.5), roughness: 0.75 });
  const floor = new THREE.MeshStandardMaterial({ map: clayFloor(0.5, 0.5), roughness: 0.6 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x15120f, metalness: 0.7, roughness: 0.45 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 0.9, roughness: 0.35, side: THREE.DoubleSide });
  const warmGlass = new THREE.MeshStandardMaterial({ color: 0x2a1a0a, emissive: 0xffa94d, emissiveIntensity: 1.6, roughness: 0.3 });
  const nightGlass = new THREE.MeshStandardMaterial({ color: 0x0a1020, emissive: 0x1d2c5a, emissiveIntensity: 0.6, roughness: 0.2 });
  const g = new THREE.Group();

  // ---- facade: a gable between two bell towers
  const fx = w / 2 + T + 0.2;
  const TX = w / 2 + 0.05; // towers start just inside the side walls' inner face, so they never show in the nave
  const f = new THREE.Shape();
  f.moveTo(-fx, 0);
  f.lineTo(fx, 0);
  f.lineTo(fx, roofY(fx) + 0.35);
  f.lineTo(0, RIDGE + 0.35);
  f.lineTo(-fx, roofY(fx) + 0.35);
  f.lineTo(-fx, 0);
  // shortcut: holes stop 2 cm above the ground so earcut never sees a touching edge; the threshold hides it
  f.holes.push(arch(2.6, 4.4, 0.02));
  const oc = new THREE.Path();
  oc.absarc(0, 8.4, 1.0, 0, Math.PI * 2, true);
  f.holes.push(oc);
  const facade = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 0.8, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 24 }), ashlarMat);
  facade.position.z = -0.73; // front face at z = +0.1
  g.add(facade);

  // cornices run between the towers
  g.add(rbox(2 * TX + 0.1, 0.22, 0.5, stone, 0, 11.05, 0.2, 0.05), rbox(2 * TX + 0.1, 0.14, 0.38, stone, 0, 10.88, 0.16, 0.04));
  // pilasters framing the door bay
  for (const x of [-3.6, 3.6]) {
    const p = rbox(0.55, 10.7, 0.28, ashlarMat, x, 5.35, 0.2, 0.05);
    metresUV(p.geometry, 0.55, 10.7);
    g.add(p);
  }
  // stone plinth (zócalo), split around the door
  for (const s of [-1, 1]) g.add(rbox(TX - 1.87, 0.95, 0.36, stone, s * (1.85 + (TX - 1.87) / 2), 0.47, 0.22, 0.06));
  // door: stone archivolt + jambs; two arched, panelled leaves hinged at the jambs, opened by the scroll (world.ts)
  const leaves: THREE.Group[] = [];
  const archivolt = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.2, 10, 32, Math.PI), stone);
  archivolt.position.set(0, 3.1, 0.18);
  g.add(archivolt);
  for (const s of [-1, 1]) {
    g.add(rbox(0.4, 3.12, 0.42, stone, s * 1.5, 1.56, 0.18, 0.05));
    // half of the door arch (radius 1.3, centre y 3.12), 1 cm inside the opening
    const ls = new THREE.Shape();
    ls.moveTo(s * 0.01, 0.02);
    ls.lineTo(s * 1.29, 0.02);
    for (let i = 0; i <= 16; i++) {
      const x = 1.29 - (1.28 * i) / 16;
      ls.lineTo(s * x, 3.12 + Math.sqrt(1.29 * 1.29 - x * x));
    }
    ls.lineTo(s * 0.01, 0.02);
    const leafGeo = new THREE.ExtrudeGeometry(ls, { depth: 0.1, bevelEnabled: false }).translate(-s * 1.3, 0, -0.05);
    const leaf = new THREE.Group();
    leaf.add(new THREE.Mesh(leafGeo, darkWood));
    for (const y of [1.1, 2.85]) leaf.add(rbox(0.9, 1.5, 0.05, wood, -s * 0.64, y, 0.06, 0.02));
    // recessed inside the opening, behind the jambs; swings inward
    leaf.position.set(s * 1.3, 0, -0.05);
    leaf.userData.side = s;
    leaves.push(leaf);
    g.add(leaf);
  }
  g.add(rbox(4.8, 0.18, 1.3, stone, 0, 0.07, 0.85, 0.03), rbox(4.2, 0.18, 0.8, stone, 0, 0.24, 0.6, 0.03));
  // oculus: stone ring + warm glass
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.14, 10, 40), stone);
  ring.position.set(0, 8.4, 0.12);
  const ocGlass = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), warmGlass);
  ocGlass.position.set(0, 8.4, -0.4);
  g.add(ring, ocGlass);
  const cross = (x: number, y: number, z: number, k = 1) =>
    g.add(rbox(0.12 * k, 1.4 * k, 0.12 * k, iron, x, y + 0.7 * k, z, 0.02), rbox(0.75 * k, 0.1 * k, 0.1 * k, iron, x, y + 1.0 * k, z, 0.02));
  cross(0, RIDGE + 0.3, -0.33, 0.8);

  // two bell towers, castle-like: ashlar shaft, open belfry, crenellated parapet around a small dome
  const bell = new THREE.LatheGeometry([[0, 0.72], [0.12, 0.7], [0.2, 0.62], [0.24, 0.42], [0.3, 0.2], [0.42, 0.04], [0.45, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
  const TW = 3.2, TH = 14, BH = 4.25;
  for (const s of [-1, 1]) {
    const t = new THREE.Group();
    t.position.set(s * (TX + TW / 2), 0, 0.4 - TW / 2);
    const shaft = box(TW, TH, TW, ashlarMat, 0, TH / 2, 0);
    metresUV(shaft.geometry, TW, TH);
    t.add(shaft);
    t.add(rbox(TW + 0.2, 0.95, TW + 0.2, stone, 0, 0.47, 0, 0.06), rbox(TW + 0.2, 0.22, TW + 0.2, stone, 0, 7, 0, 0.05), rbox(TW + 0.3, 0.3, TW + 0.3, stone, 0, TH, 0, 0.05));
    // belfry: four arched panels; the side ones are narrower so no two faces overlap at the corners
    for (let k = 0; k < 4; k++) {
      const pw = k % 2 ? TW - 0.8 : TW;
      const sh = new THREE.Shape();
      sh.moveTo(-pw / 2, 0);
      sh.lineTo(pw / 2, 0);
      sh.lineTo(pw / 2, BH);
      sh.lineTo(-pw / 2, BH);
      sh.lineTo(-pw / 2, 0);
      sh.holes.push(arch(1.3, 2.6, 0.7));
      const panel = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false, curveSegments: 16 }), ashlarMat);
      panel.position.set(0, 0, TW / 2 - 0.4);
      const pivot = new THREE.Group();
      pivot.position.y = TH + 0.15;
      pivot.rotation.y = (k * Math.PI) / 2;
      pivot.add(panel);
      t.add(pivot);
    }
    const b = new THREE.Mesh(bell, bronze);
    b.position.set(0, TH + 1.2, 0);
    t.add(b, rbox(TW - 0.82, 0.16, 0.18, darkWood, 0, TH + 2.05, 0, 0.02));
    // cornice + merlons: one square merlon per corner, two along each side
    const top = TH + 0.15 + BH;
    t.add(rbox(TW + 0.4, 0.3, TW + 0.4, stone, 0, top + 0.1, 0, 0.05));
    const my = top + 0.25 + 0.38, e = TW / 2 + 0.05;
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) t.add(rbox(0.55, 0.76, 0.55, stone, cx * (e - 0.1), my, cz * (e - 0.1), 0.03));
    for (const o of [-0.5, 0.5]) {
      t.add(rbox(0.5, 0.76, 0.32, stone, o, my, e - 0.06, 0.03), rbox(0.5, 0.76, 0.32, stone, o, my, -(e - 0.06), 0.03));
      t.add(rbox(0.32, 0.76, 0.5, stone, e - 0.06, my, o, 0.03), rbox(0.32, 0.76, 0.5, stone, -(e - 0.06), my, o, 0.03));
    }
    // dome on a drum, a small lantern, the cross
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.8, 28), cal);
    drum.position.y = top + 0.65;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.08, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), cal);
    dome.position.y = top + 1.04;
    const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.45, 12), stone);
    lan.position.y = top + 2.25;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 8), stone);
    knob.position.y = top + 2.5;
    t.add(drum, dome, lan, knob);
    t.add(rbox(0.1, 1.1, 0.1, iron, 0, top + 3.2, 0, 0.02), rbox(0.6, 0.09, 0.09, iron, 0, top + 3.42, 0, 0.02));
    g.add(t);
  }

  // ---- side walls (outer face whitewash, plinth, buttresses, glowing arched windows)
  for (const s of [-1, 1]) {
    const wx = s * (w / 2 + T / 2);
    // BoxGeometry faces: +x, -x, +y, -y, +z, -z; the outer one is ashlar
    const wall = box(T, h, len, [s > 0 ? ashlarMat : cal, s > 0 ? cal : ashlarMat, cal, cal, cal, cal], wx, h / 2, -0.02 - len / 2);
    metresUV(wall.geometry, len, h);
    g.add(wall);
    g.add(rbox(0.16, 0.95, len - 0.6, stone, s * (w / 2 + T + 0.06), 0.47, -0.4 - len / 2, 0.04));
    for (const z of [-9, -21, -33]) {
      // tapered buttress, extruded from its side profile
      const p = new THREE.Shape();
      p.moveTo(0, 0);
      p.lineTo(1.1, 0);
      p.lineTo(0.35, 8.2);
      p.lineTo(0, 8.6);
      const bt = new THREE.Mesh(new THREE.ExtrudeGeometry(p, { depth: 0.9, bevelEnabled: false }), ashlarMat);
      bt.rotation.y = s > 0 ? 0 : Math.PI;
      bt.position.set(s * (w / 2 + T - 0.02), 0, z + (s > 0 ? -0.45 : 0.45));
      g.add(bt);
    }
    for (const z of [-5, -15, -27]) {
      const out = new THREE.Mesh(new THREE.ShapeGeometry(arch(1.0, 1.9, 0), 12), warmGlass);
      out.position.set(s * (w / 2 + T + 0.02), 7.2, z);
      out.rotation.y = s * Math.PI / 2;
      const inn = new THREE.Mesh(new THREE.ShapeGeometry(arch(1.0, 1.9, 0), 12), nightGlass);
      inn.position.set(s * (w / 2 - 0.02), 7.2, z);
      inn.rotation.y = -s * Math.PI / 2;
      g.add(out, inn);
    }
  }

  // ---- back wall with the rose window, closed up to the roof
  const bw = new THREE.Shape();
  bw.moveTo(-w / 2 - 0.01, 0);
  bw.lineTo(w / 2 + 0.01, 0);
  bw.lineTo(w / 2 + 0.01, roofY(w / 2) - 0.15);
  bw.lineTo(0, RIDGE - 0.2);
  bw.lineTo(-w / 2 - 0.01, roofY(w / 2) - 0.15);
  const hole = new THREE.Path();
  hole.absarc(0, ROSE.y, ROSE_R + 0.05, 0, Math.PI * 2, true);
  bw.holes.push(hole);
  const backWall = new THREE.Mesh(new THREE.ExtrudeGeometry(bw, { depth: 0.5, bevelEnabled: false, curveSegments: 48 }), cal);
  backWall.position.z = back;
  g.add(backWall);
  const tracery = new THREE.Mesh(new THREE.TorusGeometry(ROSE_R + 0.05, 0.16, 8, 64), stone);
  tracery.position.copy(ROSE).setZ(back + 0.55);
  g.add(tracery);
  // simple gilded retablo framing the window
  const gold = new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.85, roughness: 0.35 });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(ROSE_R + 0.38, 0.1, 8, 64), gold);
  frame.position.copy(ROSE).setZ(back + 0.62);
  g.add(frame);
  for (const s of [-1, 1]) g.add(rbox(0.38, 7.6, 0.3, gold, s * (ROSE_R + 0.95), 6.1, back + 0.68, 0.05), rbox(0.6, 0.3, 0.42, gold, s * (ROSE_R + 0.95), 10.05, back + 0.7, 0.05));

  // ---- floor
  const fl = box(w, 0.2, -back, floor, 0, -0.1, back / 2);
  metresUV(fl.geometry, w, -back);
  g.add(fl);

  // ---- roof: two tiled slopes with eaves, cut open over the skylight
  const roofHalf = (s: number, z0: number, z1: number, x0 = 0) => {
    const run = EAVE_X - x0;
    const rise = roofY(x0) - roofY(EAVE_X);
    const slopeLen = Math.hypot(run, rise);
    const m = new THREE.Mesh(metresUV(new THREE.BoxGeometry(slopeLen, 0.16, z0 - z1), slopeLen, z0 - z1), tile);
    m.position.set(s * (x0 + run / 2), (roofY(x0) + roofY(EAVE_X)) / 2 + 0.08, (z0 + z1) / 2);
    m.rotation.z = -s * Math.atan2(rise, run);
    return m;
  };
  const front = -0.3, rear = back - 0.75;
  for (const s of [-1, 1]) {
    g.add(roofHalf(s, front, SKY0), roofHalf(s, SKY1, rear), roofHalf(s, SKY0, SKY1, 3.6));
  }
  const ridgeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, front - SKY0, 10), tile);
  ridgeCap.rotation.x = Math.PI / 2;
  ridgeCap.position.set(0, RIDGE + 0.14, (front + SKY0) / 2);
  const ridgeCap2 = ridgeCap.clone();
  ridgeCap2.scale.y = (SKY1 - rear) / (front - SKY0);
  ridgeCap2.position.z = (SKY1 + rear) / 2;
  g.add(ridgeCap, ridgeCap2);
  // skylight curb around the roof opening
  for (const s of [-1, 1]) g.add(box(0.15, 0.5, SKY0 - SKY1, darkWood, s * 3.6, roofY(3.6) + 0.1, (SKY0 + SKY1) / 2));

  // ---- par y nudillo ceiling: sloped boards, flat centre with the skylight, tie beams
  const boardRun = w / 2 - NUD_X, boardRise = NUD_Y - h;
  const boardLen = Math.hypot(boardRun, boardRise);
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(metresUV(new THREE.BoxGeometry(boardLen + 0.1, 0.1, -back - 0.02), boardLen, -back), boards);
    b.position.set(s * (NUD_X + boardRun / 2), (h + NUD_Y) / 2, back / 2);
    b.rotation.z = -s * Math.atan2(boardRise, boardRun);
    g.add(b);
    // rafters under the boards
    for (let z = -1.5; z > back; z -= 1.5) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(boardLen, 0.14, 0.12), darkWood);
      r.position.set(s * (NUD_X + boardRun / 2), (h + NUD_Y) / 2 - 0.1, z);
      r.rotation.z = b.rotation.z;
      g.add(r);
    }
  }
  const nud = (z0: number, z1: number) => {
    const n = box(2 * NUD_X + 0.1, 0.12, z0 - z1, boards, 0, NUD_Y + 0.02, (z0 + z1) / 2);
    metresUV(n.geometry, 2 * NUD_X, z0 - z1);
    return n;
  };
  g.add(nud(0, SKY0), nud(SKY1, back));
  for (let z = -2; z > back; z -= 3) if (z > SKY0 || z < SKY1) g.add(rbox(w - 0.02, 0.3, 0.26, darkWood, 0, h - 0.17, z, 0.03));

  // ---- pews with softened edges
  // pine: seat, backrest, a kneeler for the row behind, and cut side panels with a scrolled top
  const pewParts = [[3.84, 0.1, 0.55, 0, 0.5, 0], [3.84, 0.65, 0.07, 0, 0.88, 0.27], [3.84, 0.07, 0.16, 0, 0.16, 0.5], [3.84, 0.12, 0.04, 0, 0.36, -0.24]];
  const endShape = new THREE.Shape();
  endShape.moveTo(-0.3, 0);
  endShape.lineTo(0.62, 0);
  endShape.lineTo(0.62, 0.24);
  endShape.lineTo(0.34, 0.28);
  endShape.lineTo(0.34, 1.2);
  endShape.quadraticCurveTo(0.34, 1.3, 0.24, 1.3);
  endShape.lineTo(0.18, 1.22);
  endShape.quadraticCurveTo(0.12, 0.68, -0.2, 0.64);
  endShape.quadraticCurveTo(-0.3, 0.63, -0.3, 0.54);
  endShape.lineTo(-0.3, 0);
  // profile drawn in (z, y); rotated so the extrusion (its thickness) runs along -x
  const end = new THREE.ExtrudeGeometry(endShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 10 }).rotateY(-Math.PI / 2);
  const flat = (geo: THREE.BufferGeometry) => (geo.index ? geo.toNonIndexed() : geo);
  const pew = mergeGeometries([
    ...pewParts.map(([a, b, c, x, y, z]) => flat(new RoundedBoxGeometry(a, b, c, 2, 0.03).translate(x, y, z))),
    end.clone().translate(1.98, 0, 0),
    end.clone().translate(-1.9, 0, 0),
  ]);
  const pews = new THREE.InstancedMesh(pew, new THREE.MeshStandardMaterial({ map: pine(1, 1), roughness: 0.6 }), 20);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 20; i++) {
    m.setPosition(i % 2 ? 2.9 : -2.9, 0, -7 - Math.floor(i / 2) * 2.1);
    pews.setMatrixAt(i, m);
  }
  g.add(pews);

  // ---- hanging iron lamps
  for (const z of [-6, -15, -24]) {
    for (const x of [-3, 3]) {
      const top = NUD_Y - Math.max(0, Math.abs(x) - NUD_X) * ((NUD_Y - h) / (w / 2 - NUD_X));
      g.add(box(0.025, top - 7.7, 0.025, iron, x, (top + 7.7) / 2, z));
      g.add(rbox(0.5, 0.06, 0.5, iron, x, 7.72, z, 0.02));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc06a).multiplyScalar(2.2) }));
      bulb.position.set(x, 7.5, z);
      g.add(bulb);
    }
  }
  scene.add(g);

  // shadows: desktop only, cast and received by the building
  if (!mobile)
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material instanceof THREE.MeshBasicMaterial)) o.castShadow = o.receiveShadow = true;
    });
  // the shadow map is baked once, so the moving leaves must not cast into it
  for (const l of leaves) l.traverse((o) => (o.castShadow = false));

  for (const z of [-8, -21]) {
    const l = new THREE.PointLight(0xffb066, 26, 0, 2);
    l.position.set(0, 7.0, z);
    scene.add(l);
  }
  const doorGlow = new THREE.PointLight(0xffa04a, 18, 0, 2);
  doorGlow.position.set(0, 2.6, -1.5);
  scene.add(doorGlow);
  // light spilling out of the door
  const spill = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 7),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffa64d, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.1, 2.8);
  scene.add(spill);
  return { leaves, spill: spill.material };
}

/** Four pillars of the PU: turned stone columns joined by arches; their light rings turn on one by one. */
function columns(scene: THREE.Object3D) {
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex(1, 3), bumpMap: stoneTex(1, 3), bumpScale: 1.2, color: 0xd8cbb8, roughness: 0.85 });
  const profile = [
    [0, 0.25], [0.6, 0.25], [0.6, 0.36], [0.52, 0.42], [0.56, 0.5], [0.47, 0.6],
    [0.48, 2.0], [0.46, 5.5], [0.41, 9.0], [0.45, 9.1], [0.5, 9.25], [0.6, 9.45], [0.66, 9.6], [0, 9.6],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const shaft = new THREE.LatheGeometry(profile, 28);
  const mats: THREE.MeshStandardMaterial[] = [];
  const spots: [number, number][] = [[-4.3, -12], [4.3, -12], [-4.3, -20], [4.3, -20]];
  for (const [x, z] of spots) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(shaft, stone), rbox(1.35, 0.25, 1.35, stone, 0, 0.125, 0, 0.03), rbox(1.5, 0.22, 1.5, stone, 0, 9.71, 0, 0.03));
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffc77a, emissiveIntensity: 0 });
    mats.push(mat);
    for (const y of [0.75, 9.0]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.045, 8, 40), mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    g.add(box(0.05, 8, 0.05, mat, -Math.sign(x) * 0.49, 4.8, 0));
    g.position.set(x, 0, z);
    scene.add(g);
  }
  // segmental arches: across the nave at each column pair, and along each side
  const segArch = (span: number, rise: number, y: number) => {
    const R = (span * span / 4 + rise * rise) / (2 * rise);
    const ang = 2 * Math.asin(span / 2 / R);
    const a = new THREE.Mesh(new THREE.TorusGeometry(R, 0.26, 10, 48, ang), stone);
    a.rotation.z = Math.PI / 2 - ang / 2;
    a.position.y = y + rise - R;
    return a;
  };
  for (const z of [-12, -20]) {
    const a = segArch(8.6, 2.0, 9.82);
    a.position.z = z;
    scene.add(a);
  }
  for (const x of [-4.3, 4.3]) {
    const a = segArch(8, 1.4, 9.82);
    a.rotation.order = 'YXZ';
    a.rotation.y = Math.PI / 2;
    a.position.set(x, a.position.y, -16);
    scene.add(a);
  }
  return mats;
}

export type Shard = { mesh: THREE.Mesh; petal: number; base: THREE.Color; home: THREE.Vector3; from: THREE.Vector3; fromQ: THREE.Quaternion; delay: number; spin: THREE.Vector3; radius: number };

/** The rose window: shards that float in the nave until the scroll calls them home. */
function rose(scene: THREE.Object3D) {
  const shards: Shard[] = [];
  // cathedral glass: mottled density, drawn streaks and seed bubbles; extrude UVs are shape units, so each piece reads a different patch
  const glassTex = canvasTex((g, s) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    g.filter = 'blur(10px)';
    speckle(g, s, 160, '255,255,255', 0.35, [10, 40]);
    speckle(g, s, 160, '60,60,60', 0.15, [10, 40]);
    g.filter = 'none';
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(255,255,255,${rand(0.05, 0.18)})`;
      g.lineWidth = rand(1, 4);
      const y = Math.random() * s;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.3, y + rand(-20, 20), s * 0.7, y + rand(-20, 20), s, y + rand(-10, 10));
      g.stroke();
    }
    speckle(g, s, 120, '255,255,255', 0.6, [0.6, 2]);
  }, 0.7, 0.7, 256);
  const lead = new THREE.MeshStandardMaterial({ color: 0x1a1714, metalness: 0.6, roughness: 0.5 });
  const add = (shape: THREE.Shape, color: number, petal: number, delay: number) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 12 });
    geo.computeBoundingBox();
    const c = geo.boundingBox!.getCenter(new THREE.Vector3());
    geo.translate(-c.x, -c.y, -c.z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveMap: glassTex, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.94, fog: false, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    // lead came around the piece; flies with it
    const pts = shape.getPoints(24);
    if (pts[0].distanceTo(pts[pts.length - 1]) < 1e-4) pts.pop();
    // polyline, not a spline: a spline through a triangle's 3 corners bulges into a loop
    const v = pts.map((p) => new THREE.Vector3(p.x - c.x, p.y - c.y, 0));
    const path = new THREE.CurvePath<THREE.Vector3>();
    v.forEach((p, k) => path.add(new THREE.LineCurve3(p, v[(k + 1) % v.length])));
    mesh.add(new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(pts.length * 4, 48), 0.035, 5, true), lead));
    const home = ROSE.clone().add(new THREE.Vector3(c.x, c.y, 0));
    const from = new THREE.Vector3(rand(-4.5, 4.5), rand(1.8, 8.5), rand(-9, -34));
    const fromQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-3, 3), rand(-3, 3), rand(-3, 3)));
    mesh.position.copy(from);
    mesh.userData.petal = petal;
    geo.computeBoundingSphere();
    // collision sphere a bit inside the bounds: the pieces are flat, a full sphere would keep them too far apart
    const radius = geo.boundingSphere!.radius * 0.8;
    shards.push({ mesh, petal, base: new THREE.Color(color), home, from, fromQ, delay, spin: new THREE.Vector3(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4)), radius });
    scene.add(mesh);
  };
  const polar = (r: number, a: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);

  const center = new THREE.Shape();
  center.absarc(0, 0, 0.62, 0, Math.PI * 2, false);
  add(center, 0xffd27a, -1, 0);

  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 5;
    const col = PETAL_COLORS[k];
    // lens petal
    const p0 = polar(0.82, a), p1 = polar(2.25, a);
    const l = new THREE.Shape();
    l.moveTo(p0.x, p0.y);
    const c1 = polar(1.7, a + 0.42), c2 = polar(1.7, a - 0.42);
    l.quadraticCurveTo(c1.x, c1.y, p1.x, p1.y);
    l.quadraticCurveTo(c2.x, c2.y, p0.x, p0.y);
    add(l, col, k, 0.15 + k * 0.03);
    // outer arc
    const arc = new THREE.Shape();
    arc.absarc(0, 0, 2.95, a - 0.55, a + 0.55, false);
    arc.absarc(0, 0, 2.45, a + 0.55, a - 0.55, true);
    add(arc, col, k, 0.45 + k * 0.03);
    // two roundels
    for (const off of [-0.36, 0.36]) {
      const c = polar(2.05, a + off * 1.25);
      const r = new THREE.Shape();
      r.absarc(c.x, c.y, 0.24, 0, Math.PI * 2, false);
      add(r, new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.35).getHex(), k, 0.3 + k * 0.03);
    }
    // gold wedge between petals
    const b = a + Math.PI / 5;
    const wdg = new THREE.Shape();
    const q0 = polar(0.95, b), q1 = polar(2.3, b - 0.2), q2 = polar(2.3, b + 0.2);
    wdg.moveTo(q0.x, q0.y);
    wdg.lineTo(q1.x, q1.y);
    wdg.lineTo(q2.x, q2.y);
    add(wdg, 0x2bb3b8, -1, 0.6 + k * 0.03);
  }

  // what the glass throws into the nave: a coloured pool on the floor and soft shafts
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.filter = 'blur(14px)';
  PETAL_COLORS.forEach((col, k) => {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 5;
    g.fillStyle = '#' + col.toString(16).padStart(6, '0');
    g.beginPath();
    g.arc(128 + Math.cos(a) * 62, 128 - Math.sin(a) * 62, 42, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = '#ffd27a';
  g.beginPath();
  g.arc(128, 128, 30, 0, Math.PI * 2);
  g.fill();
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 48),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.03, -29);
  scene.add(pool);

  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xffe2b0) } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uOpacity; uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float e = pow(abs(dot(vN, vV)), 2.5); float a = e * smoothstep(0.0, 0.9, vY) * uOpacity; gl_FragColor = vec4(uColor * a, a); }`,
  });
  const shaft = new THREE.Group();
  const top = ROSE.clone(), bottom = pool.position.clone();
  const len = top.distanceTo(bottom);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(ROSE_R * 0.9, 4, len, 40, 1, true), shaftMat);
  cone.position.copy(top).add(bottom).multiplyScalar(0.5);
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bottom).normalize());
  shaft.add(cone);
  scene.add(shaft);

  const backlight = sprite(0xfff0d0, 5, 0);
  backlight.position.copy(ROSE).setZ(NAVE.back - 1.5);
  scene.add(backlight);

  const colorLight = new THREE.SpotLight(0xffd9a0, 0, 30, 0.5, 0.8, 1.2);
  colorLight.position.copy(ROSE).setZ(NAVE.back + 0.5);
  colorLight.target.position.copy(pool.position);
  scene.add(colorLight, colorLight.target);

  return { shards, pool, shaftMat, backlight, colorLight };
}

export const TAU_Y = 2.75;
function altar(scene: THREE.Object3D) {
  const z = -37.5;
  const stone = new THREE.MeshStandardMaterial({ color: 0x6f604f, roughness: 0.85 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x8f8270, roughness: 0.95 });
  const wax = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.6, emissive: 0xffb060, emissiveIntensity: 0 });
  scene.add(box(11.9, 0.4, 4.4, stone, 0, 0.2, z - 0.1), box(3.6, 1, 1.2, stone, 0, 0.7, z), box(3.8, 0.04, 1.3, cloth, 0, 1.22, z));

  // Franciscan Tau, bronze, floating above the altar
  const t = new THREE.Shape();
  t.moveTo(-0.3, -1.7);
  t.lineTo(0.3, -1.7);
  t.lineTo(0.17, 0.82);
  t.lineTo(1.05, 0.92);
  t.lineTo(1.1, 1.36);
  t.lineTo(-1.1, 1.36);
  t.lineTo(-1.05, 0.92);
  t.lineTo(-0.17, 0.82);
  t.lineTo(-0.3, -1.7);
  const tauGeo = new THREE.ExtrudeGeometry(t, { depth: 0.2, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 });
  tauGeo.center();
  const tau = new THREE.Mesh(tauGeo, new THREE.MeshStandardMaterial({ color: 0xc89a5a, metalness: 0.85, roughness: 0.32 }));
  // floats below the rose window: from the altar camera nothing in the glass sits behind it
  tau.scale.setScalar(0.85);
  tau.position.set(0, TAU_Y, z - 1.2);
  scene.add(tau);
  const halo = sprite(0xffcf8a, 7, 0);
  halo.position.set(0, TAU_Y + 0.1, z - 1.6);
  scene.add(halo);

  // candles: brass candlesticks on the altar, two floor stands, a stepped votive rack; all lit one by one
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.85, roughness: 0.3 });
  const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 20);
  const stick = lathe([[0, 0], [0.11, 0], [0.11, 0.02], [0.05, 0.05], [0.025, 0.09], [0.045, 0.12], [0.025, 0.15], [0.02, 0.19], [0.08, 0.2], [0.08, 0.22], [0, 0.22]]);
  const stand = lathe([[0, 0], [0.24, 0], [0.24, 0.04], [0.12, 0.12], [0.05, 0.22], [0.035, 0.6], [0.06, 0.65], [0.035, 0.7], [0.03, 1.12], [0.13, 1.17], [0.13, 1.2], [0, 1.2]]);
  // [x, base y, z, candle height, width, flame size, support]
  const spots: [number, number, number, number, number, number, THREE.BufferGeometry | null][] = [];
  for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) spots.push([-1.5 + i * 0.6, 1.24, z, 0.5, 1, 1, stick]);
  spots.push([-2.7, 0.4, z + 1.1, 0.5, 1.6, 1.15, stand], [2.7, 0.4, z + 1.1, 0.5, 1.6, 1.15, stand]);
  const rackWood = new THREE.MeshStandardMaterial({ map: woodGrain(1, 1), color: 0x6a4a35, roughness: 0.8 });
  for (let r = 0; r < 3; r++) {
    const top = 0.6 + r * 0.32, rz = -33.2 - r * 0.3;
    // each step stands on the floor; its top is that row's shelf
    scene.add(rbox(1.8, top, 0.3, rackWood, -4.26, top / 2, rz, 0.02));
    for (let c = 0; c < 5; c++) spots.push([-4.9 + c * 0.32, top, rz, 0.12, 1, 0.6, null]);
  }
  // votive glasses, open-topped
  const cups = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff3a1a, emissiveIntensity: 0, roughness: 0.15, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const cupGeo = new THREE.CylinderGeometry(0.075, 0.065, 0.15, 14, 1, true).translate(0, 0.075, 0);
  // wax: a melted cup at the top, a raised rim and a few drips running down
  const candleGeo = mergeGeometries([
    lathe([[0, 0], [0.055, 0], [0.056, 0.9], [0.058, 0.97], [0.05, 1], [0.03, 0.985], [0, 0.98]]),
    ...[0.4, 2.3, 4.4].map((a, k) => new THREE.SphereGeometry(0.012, 6, 6).scale(1, 5 + k * 2, 1).translate(0.056, 0.92 - k * 0.03, 0).rotateY(a)),
  ].map((g) => g.toNonIndexed()));
  candleGeo.computeVertexNormals();
  const wickMat = new THREE.MeshBasicMaterial({ color: 0x120c08 });
  const wickGeo = new THREE.CylinderGeometry(0.004, 0.005, 0.04, 5).translate(0, 0.02, 0);
  const flames = spots.map(([x, y, cz, hgt, wd, s, support]) => {
    if (support) {
      const m = new THREE.Mesh(support, brass);
      m.position.set(x, y, cz);
      scene.add(m);
      y += support === stick ? 0.22 : 1.2;
    } else {
      const cup = new THREE.Mesh(cupGeo, cups);
      cup.position.set(x, y, cz);
      scene.add(cup);
    }
    const body = new THREE.Mesh(candleGeo, wax);
    body.scale.set(wd, hgt, wd);
    body.position.set(x, y, cz);
    const wick = new THREE.Mesh(wickGeo, wickMat);
    wick.position.set(x, y + hgt * 0.98, cz);
    scene.add(body, wick);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    // a soft glow around the flame; it scales and goes out with it
    const glowS = sprite(0xff9a40, 1, 0.35);
    glowS.scale.set(4, 2, 1);
    flame.add(glowS);
    // the flame's base sits on the wick (the teardrop's bottom is at 0.1 of the sprite height)
    flame.position.set(x, y + hgt + 0.02 + 0.34 * s * 0.4, cz);
    flame.scale.set(0, 0, 0);
    flame.userData.s = s;
    scene.add(flame);
    return flame;
  });
  const light = new THREE.PointLight(0xff9e45, 0, 0, 2);
  light.position.set(0, 2.6, z + 1.5);
  scene.add(light);
  return { tau, halo, flames, light, wax, cups };
}

type SaintSpec = { robe: number; mantle: number; hood?: boolean; hair?: number; beard?: number; habit?: boolean; stars?: boolean; extra?: (f: THREE.Group, m: (c: number) => THREE.Material) => void };

/** Polychrome carved figures: the Virgin and Franciscan saints on pedestals and wall corbels. */
function statues(scene: THREE.Object3D) {
  const mats = new Map<number, THREE.Material>();
  const m = (c: number) => mats.get(c) ?? mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, side: THREE.DoubleSide })).get(c)!;
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a84f, metalness: 0.9, roughness: 0.28 });
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex(1, 1), color: 0xd8cbb8, roughness: 0.85 });
  const SKIN = 0xd6a37c;
  // encarnado: the glossy varnished flesh of colonial polychrome
  const skin = new THREE.MeshPhysicalMaterial({ color: SKIN, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const lathe = (pts: number[][], phi0 = 0, phiLen = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48, phi0, phiLen);
  /** Carved drapery: radial ripples, deeper toward the hem. n is an integer so the lathe seam still closes. */
  const folds = (geo: THREE.BufferGeometry, n: number, amp: number) => {
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + amp * Math.sin(Math.atan2(x, z) * n + y * 1.7) * Math.max(0, 1.2 - y / 1.4);
      p.setXYZ(i, x * k, y, z * k);
    }
    geo.computeVertexNormals();
    return geo;
  };
  /** Chisel-mark roughness for hair and beards: same position, same offset, so seams stay closed. */
  const rough = (geo: THREE.BufferGeometry, amp: number) => {
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + amp * Math.sin(x * 140) * Math.sin(y * 170 + z * 90);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
    return geo;
  };
  /** A carved face on a sphere: brow, eye sockets, nose, cheekbones, chin, narrower jaw. Front is +z. */
  const faceGeo = (() => {
    const g = new THREE.SphereGeometry(0.105, 40, 30);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const d = new THREE.Vector3();
    const G = (x: number, y: number, sx: number, sy: number) => Math.exp(0 - ((d.x - x) / sx) ** 2 - ((d.y - y) / sy) ** 2);
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize();
      const front = Math.max(d.z, 0);
      const ax = Math.abs(d.x);
      const off = front * (
        0.2 * G(0, -0.04, 0.09, 0.2) + // nose
        -0.07 * Math.exp(0 - ((ax - 0.32) / 0.12) ** 2 - ((d.y - 0.12) / 0.09) ** 2) + // eye sockets
        0.04 * Math.exp(0 - ((d.y - 0.26) / 0.06) ** 2 - (d.x / 0.45) ** 2) + // brow
        0.03 * Math.exp(0 - ((ax - 0.45) / 0.15) ** 2 - ((d.y + 0.05) / 0.12) ** 2) + // cheekbones
        0.05 * G(0, -0.72, 0.18, 0.14)); // chin
      const jaw = d.y < 0 ? 1 + 0.18 * d.y : 1;
      p.setXYZ(i, d.x * 0.105 * (1 + off) * jaw, d.y * 0.105 * (1 + off), d.z * 0.105 * (1 + off));
    }
    g.computeVertexNormals();
    return g;
  })();
  /** Estofado: painted cloth with gilded flowers and borders; the gilding is metallic through its own map. */
  const cloths = new Map<string, THREE.Material>();
  const cloth = (c: number, kind: 'habit' | 'robe' | 'mantle') => {
    const key = c + kind;
    if (cloths.has(key)) return cloths.get(key)!;
    const draw = (g: CanvasRenderingContext2D, s: number, base: string, gilt: string) => {
      g.fillStyle = base;
      g.fillRect(0, 0, s, s);
      if (kind === 'habit') return;
      g.fillStyle = gilt;
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * s, y = Math.random() * s * 0.9;
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.arc(x + Math.cos(k * 1.256) * 5, y + Math.sin(k * 1.256) * 5, 2.4, 0, Math.PI * 2);
          g.fill();
        }
      }
      // canvas bottom is the lathe's hem (v = 0); the mantle's open edges are u = 0 and u = 1
      g.fillRect(0, s - 26, s, 18);
      g.fillRect(0, s - 34, s, 3);
      if (kind === 'mantle') g.fillRect(0, 0, 16, s), g.fillRect(s - 16, 0, 16, s);
    };
    const hex = '#' + c.toString(16).padStart(6, '0');
    const mat = new THREE.MeshStandardMaterial({
      map: canvasTex((g, s) => draw(g, s, hex, '#c9a046'), 1, 1),
      metalnessMap: kind === 'habit' ? null : canvasTex((g, s) => draw(g, s, '#000', '#fff'), 1, 1),
      metalness: kind === 'habit' ? 0 : 1,
      roughness: kind === 'habit' ? 0.85 : 0.5,
      side: THREE.DoubleSide,
    });
    cloths.set(key, mat);
    return mat;
  };
  // robe: hem flare, waist, rounded shoulders (front is +z)
  const robeGeo0 = lathe([[0, 0], [0.3, 0], [0.31, 0.06], [0.27, 0.5], [0.21, 0.85], [0.2, 1.05], [0.215, 1.2], [0.19, 1.29], [0.12, 1.34], [0.06, 1.37], [0, 1.37]]);
  // mantle: falls from the shoulders, open at the front; the hooded one rises over the head as a veil
  const mantleGeo0 = lathe([[0.33, 0.04], [0.31, 0.5], [0.26, 0.9], [0.245, 1.2], [0.21, 1.31], [0.13, 1.38]], 0.75, Math.PI * 2 - 1.5);
  const hoodGeo0 = lathe([[0.33, 0.04], [0.31, 0.5], [0.26, 0.9], [0.245, 1.2], [0.21, 1.31], [0.155, 1.42], [0.14, 1.55], [0.1, 1.65], [0.03, 1.69], [0, 1.69]], 0.75, Math.PI * 2 - 1.5);
  const robeGeo = folds(robeGeo0, 11, 0.035), mantleGeo = folds(mantleGeo0, 7, 0.045), hoodGeo = folds(hoodGeo0, 7, 0.045);
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, a.distanceTo(b), 10), mat);
    l.position.copy(a).add(b).multiplyScalar(0.5);
    l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return l;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const saint = (sp: SaintSpec) => {
    const f = new THREE.Group();
    const robeMat = cloth(sp.robe, sp.habit ? 'habit' : 'robe');
    f.add(new THREE.Mesh(robeGeo, robeMat), new THREE.Mesh(sp.hood ? hoodGeo : mantleGeo, cloth(sp.mantle, sp.habit ? 'habit' : 'mantle')));
    const head = new THREE.Group();
    head.add(new THREE.Mesh(faceGeo, skin));
    // painted eyes in the sockets, and the lips
    for (const sx of [-1, 1]) {
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), m(0xf0e8dc));
      white.scale.set(1, 0.6, 0.5);
      white.position.set(sx * 0.031, 0.012, 0.09);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6), m(0x2a1a10));
      iris.position.set(sx * 0.031, 0.012, 0.096);
      head.add(white, iris);
    }
    const lips = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 6), m(0xa8605a));
    lips.scale.set(1.6, 0.5, 0.6);
    lips.position.set(0, -0.045, 0.092);
    head.add(lips);
    head.scale.set(1, 1.12, 1);
    head.position.y = 1.5;
    f.add(head, limb(V(0, 1.33, 0), V(0, 1.42, 0), 0.05, skin));
    if (sp.beard !== undefined) {
      // front half of a lower spherical band, from below the cheekbones down past the chin
      const beard = new THREE.Mesh(rough(new THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI, Math.PI * 0.6, Math.PI * 0.32), 0.06), m(sp.beard));
      beard.scale.set(1.05, 1.25, 1.12);
      beard.position.y = 1.5;
      f.add(beard);
    }
    if (sp.hair !== undefined) {
      const hair = new THREE.Mesh(rough(new THREE.SphereGeometry(0.112, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), 0.05), m(sp.hair));
      hair.position.set(0, 1.52, -0.015);
      hair.rotation.x = -0.35;
      f.add(hair);
    }
    // sleeves to hands joined at the chest
    for (const sx of [-1, 1]) f.add(limb(V(sx * 0.2, 1.25, 0.02), V(sx * 0.05, 1.04, 0.2), 0.065, robeMat));
    // hands joined in prayer: palms pressed together, four fingers and a thumb each
    const hands = new THREE.Group();
    const finger = new THREE.CapsuleGeometry(0.0072, 0.045, 3, 8);
    for (const sx of [-1, 1]) {
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), skin);
      palm.scale.set(0.42, 1.15, 0.95);
      palm.position.set(sx * 0.013, 0, 0);
      hands.add(palm);
      for (let k = 0; k < 4; k++) {
        const fg = new THREE.Mesh(finger, skin);
        fg.position.set(sx * 0.009, 0.068 - Math.abs(k - 1.5) * 0.008, -0.022 + k * 0.0145);
        hands.add(fg);
      }
      const thumb = new THREE.Mesh(finger, skin);
      thumb.scale.y = 0.8;
      thumb.position.set(sx * 0.02, 0.025, 0.038);
      thumb.rotation.x = 0.5;
      hands.add(thumb);
    }
    hands.position.set(0, 1.06, 0.22);
    hands.rotation.x = -0.35;
    f.add(hands);
    // halo behind the head; the Virgin's is a crown of twelve stars
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.011, 6, 40), gold);
    halo.position.set(0, 1.56, -0.13);
    f.add(halo);
    if (sp.stars)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.025), gold);
        st.position.set(Math.cos(a) * 0.2, 1.56 + Math.sin(a) * 0.2, -0.13);
        f.add(st);
      }
    sp.extra?.(f, m);
    return f;
  };
  const lilies = (f: THREE.Group, from: THREE.Vector3, to: THREE.Vector3) => {
    f.add(limb(from, to, 0.008, m(0x3f6a2a)));
    for (let k = 0; k < 3; k++) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 6, 1, true), m(0xf6f2e8));
      fl.position.copy(to).add(V(Math.cos(k * 2.1) * 0.03, -k * 0.06, Math.sin(k * 2.1) * 0.03));
      fl.rotation.z = Math.PI + Math.cos(k * 2.1) * 0.6;
      f.add(fl);
    }
  };
  const cord = (f: THREE.Group) => {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.014, 6, 28), m(0xe9e0cc));
    c.rotation.x = Math.PI / 2;
    c.position.y = 0.88;
    f.add(c, limb(V(0.06, 0.88, 0.2), V(0.08, 0.35, 0.27), 0.012, m(0xe9e0cc)));
  };

  const VIRGIN: SaintSpec = {
    robe: 0xf1ece2, mantle: 0x27489a, hood: true, stars: true,
    // Inmaculada: standing on clouds over a silver crescent, horns up
    extra: (f, mm) => {
      for (let k = 0; k < 5; k++) {
        const cl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10), mm(0xe6ebf2));
        cl.scale.set(1.3, 0.45, 1);
        cl.position.set(Math.cos(k * 1.26) * 0.26, 0.07, Math.sin(k * 1.26) * 0.2 + 0.04);
        f.add(cl);
      }
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 10, 40, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd8dde4, metalness: 0.95, roughness: 0.25 }));
      moon.rotation.set(-0.35, 0, Math.PI);
      // horns at y = 0.32, lowest point just above the pedestal
      moon.position.set(0, 0.32, 0.3);
      f.add(moon);
    },
  };
  const FRANCIS: SaintSpec = { robe: 0x5b3d26, mantle: 0x5b3d26, hood: true, habit: true, beard: 0x3a2616, extra: (f) => cord(f) };
  const ROQUE: SaintSpec = {
    robe: 0x7a3b2a, mantle: 0x4b3424, hair: 0x2e1d12, beard: 0x2e1d12,
    // pilgrim's staff with a gourd
    extra: (f, mm) => {
      f.add(limb(V(0.3, 0, 0.12), V(0.3, 1.85, 0.12), 0.018, mm(0x5a3a1e)));
      const gourd = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mm(0xb08040));
      gourd.position.set(0.3, 1.6, 0.17);
      f.add(gourd);
    },
  };
  const JOSE: SaintSpec = { robe: 0x5a3f73, mantle: 0xb8873a, hair: 0x3a2616, beard: 0x3a2616, extra: (f) => lilies(f, V(0.05, 0.95, 0.23), V(0.18, 1.85, 0.26)) };
  const ANTONIO: SaintSpec = {
    robe: 0x5b3d26, mantle: 0x5b3d26, hair: 0x3a2616, habit: true,
    extra: (f, mm) => {
      cord(f);
      const book = rbox(0.2, 0.04, 0.27, mm(0x6b1e1e), 0, 1.0, 0.27, 0.01);
      book.rotation.x = 0.5;
      f.add(book);
      lilies(f, V(-0.05, 1.0, 0.24), V(-0.16, 1.7, 0.27));
    },
  };

  // the Virgin behind the votive candles, San Francisco across the presbytery
  for (const [sp, x, ry] of [[VIRGIN, -4.9, 0.4], [FRANCIS, 4.9, -0.4]] as const) {
    const ped = rbox(1.0, 1.1, 1.0, stone, x, 0.4 + 0.55, -36.1, 0.03);
    const cap = rbox(1.2, 0.12, 1.2, stone, x, 1.55, -36.1, 0.03);
    const f = saint(sp);
    f.scale.setScalar(1.5);
    f.position.set(x, 1.61, -36.1);
    f.rotation.y = ry;
    scene.add(ped, cap, f);
  }
  const glowV = sprite(0xffd9a0, 2.6, 0.22);
  glowV.position.set(-4.9, 4.0, -36.5);
  const spot = new THREE.SpotLight(0xffd2a0, 14, 12, 0.35, 0.7, 1.6);
  spot.position.set(-2.6, 6.5, -31.5);
  spot.target.position.set(-4.9, 3.0, -36.1);
  scene.add(glowV, spot, spot.target);

  // the others on stone corbels between the nave windows, facing the aisle
  for (const [sp, side, z] of [[ROQUE, -1, -10], [JOSE, 1, -10], [ANTONIO, -1, -22]] as const) {
    // scaled 1.3: the back of the mantle (0.43 m) stays inside the wall face at |x| = 6
    const x = side * 5.5;
    scene.add(rbox(0.9, 0.16, 0.95, stone, side * 5.53, 3.02, z, 0.03));
    const bracket = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 4, 1).rotateY(Math.PI / 4), stone);
    bracket.rotation.x = Math.PI;
    bracket.scale.set(1.17, 1.3, 1.43);
    bracket.position.set(side * 5.72, 2.55, z);
    const f = saint(sp);
    f.scale.setScalar(1.3);
    f.position.set(x, 3.1, z);
    f.rotation.y = -side * Math.PI / 2;
    scene.add(bracket, f);
  }
}

/** Night view of the valley: city lights and the network of the PU across Tarija and Bolivia. */
function valley(scene: THREE.Scene, out: THREE.Object3D, mobile: boolean, time: { value: number }) {
  const hubs = [
    new THREE.Vector3(0, 0.3, -48),
    new THREE.Vector3(-26, 0.3, -96),
    new THREE.Vector3(22, 0.3, -112),
    new THREE.Vector3(-8, 0.3, -140),
    new THREE.Vector3(40, 0.3, -160),
    new THREE.Vector3(-46, 0.3, -170),
    new THREE.Vector3(6, 0.3, -205),
    new THREE.Vector3(-70, 0.3, -250),
    new THREE.Vector3(80, 0.3, -260),
    new THREE.Vector3(0, 0.3, -300),
  ];
  // towns as street grids of lamps (dense centre, ragged edge), roads between them, scattered farms
  const pos: number[] = [], col: number[] = [], size: number[] = [];
  const sodium = new THREE.Color(0xffa040), warmWhite = new THREE.Color(0xffdcb0), led = new THREE.Color(0xdbe6ff);
  const lamp = (x: number, z: number, bright: number) => {
    pos.push(x, 0.15, z);
    const k = Math.random();
    const c = k < 0.65 ? sodium : k < 0.9 ? warmWhite : led;
    col.push(c.r, c.g, c.b);
    size.push(bright * rand(0.6, 1.2));
  };
  const keep = (mobile ? 0.3 : 0.6) * QL.particles;
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff8a3a, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const h of hubs.slice(1)) {
    const R = rand(8, 18), ang = rand(0, Math.PI), step = rand(1.2, 1.6);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let u = -R * 1.8; u <= R * 1.8; u += step)
      for (let v = -R * 1.8; v <= R * 1.8; v += 0.5)
        for (const [a, b] of [[u, v], [v, u]]) {
          // the valley seen at a low angle: towns read wider than deep
          const wx = a * ca - b * sa, wz = a * sa + b * ca;
          const r2 = ((wx / 1.6) ** 2 + wz * wz) / (R * R);
          if (Math.random() > Math.exp(-r2 * 2.2) * keep) continue;
          lamp(h.x + wx + rand(-0.08, 0.08), h.z + wz + rand(-0.08, 0.08), r2 < 0.06 ? 1.5 : 1);
        }
    // urban sky glow over the town
    const halo = new THREE.Mesh(new THREE.CircleGeometry(R * 2.2, 32), glowMat);
    halo.rotation.x = -Math.PI / 2;
    halo.scale.x = 1.6;
    halo.position.set(h.x, 0.1, h.z);
    out.add(halo);
  }
  // roads: a slight bend, a lamp every ~0.9
  const road = (a: THREE.Vector3, b: THREE.Vector3) => {
    const len = a.distanceTo(b), bend = rand(-6, 6);
    const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
    for (let d = 0; d < len; d += 0.9) {
      const t = d / len, o = Math.sin(t * Math.PI) * bend;
      if (Math.random() < 0.8) lamp(a.x + (b.x - a.x) * t + nx * o, a.z + (b.z - a.z) * t + nz * o, 0.8);
    }
  };
  for (let i = 1; i < hubs.length - 1; i++) road(hubs[i], hubs[i + 1]);
  road(hubs[0], hubs[1]);
  road(hubs[0], hubs[2]);
  for (let i = 0; i < (mobile ? 150 : 350) * QL.particles; i++) lamp(rand(-160, 160), rand(-70, -330), rand(0.4, 0.8));

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  const cityNight = { value: 1 }; // daylight switches the town off
  const city = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: time, uNight: cityNight },
      vertexShader: `uniform float uTime; attribute vec3 aCol; attribute float aSize; varying vec3 vCol; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float seed = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453);
          float shimmer = 0.85 + 0.15 * sin(uTime * (2.0 + seed * 4.0) + seed * 50.0); // heat and air over the valley
          float px = aSize * 260.0 / -mv.z;
          gl_PointSize = clamp(px, 1.0, 4.0);
          vA = shimmer * min(px, 1.0); // far lamps dim instead of shrinking below a pixel
          vCol = aCol;
        }`,
      fragmentShader: `uniform float uNight; varying vec3 vCol; varying float vA;
        void main(){
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = (exp(-r * r * 10.0) + 0.25 * exp(-r * r * 2.5)) * vA * uNight;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol * a * 1.4, 1.0);
        }`,
    }),
  );
  out.add(city);

  // drawn without depth test so the ground doesn't cut them in half; hidden while the camera is indoors
  const hubGlow = new THREE.Group();
  for (const h of hubs.slice(1)) {
    const s = sprite(0xffd38a, 2.4, 0.7, false);
    s.position.copy(h).setY(1.2);
    hubGlow.add(s);
  }
  scene.add(hubGlow);
  // links: campus to every hub, then a chain across the valley, then out to the rest of Bolivia
  const pts: number[] = [];
  const link = (a: THREE.Vector3, b: THREE.Vector3) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y += a.distanceTo(b) * 0.18;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(24);
    for (let i = 0; i < curve.length - 1; i++) pts.push(...curve[i].toArray(), ...curve[i + 1].toArray());
  };
  for (const h of hubs.slice(1, 7)) link(hubs[0], h);
  for (let i = 1; i < 6; i++) link(hubs[i], hubs[i + 1]);
  for (const h of hubs.slice(7)) link(hubs[6], h);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  lg.setDrawRange(0, 0);
  const net = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffcf7a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  out.add(net);

  // the lantern: the close's call to action, standing in the world
  const lantern = lanternModel(new THREE.MeshStandardMaterial({ color: 0x1c1712, metalness: 0.6, roughness: 0.4 }));
  lantern.add(sprite(0xffb85a, 0.9), sprite(0xffcf8a, 2.6, 0.5), new THREE.PointLight(0xffa850, 4, 0, 2));
  lantern.position.set(2.1, 28.9, -64.5);
  scene.add(lantern);

  return { net, lantern, hubGlow, cityNight, cityGlow: glowMat };
}

function dust(scene: THREE.Object3D, mobile: boolean) {
  const n = Math.round((mobile ? 220 : 500) * QL.particles);
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos.set([rand(-5.5, 5.5), rand(0.2, 10.5), rand(-39, 6)], i * 3);
    seed[i] = Math.random() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uMap: { value: glowTexture() }, uScale: { value: 1 } },
    vertexShader: `attribute float seed; uniform float uTime; uniform float uScale; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(uTime*0.065 + seed)*0.6, sin(uTime*0.035 + seed*1.7)*0.8, cos(uTime*0.055 + seed)*0.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uScale * (0.6 + fract(seed)*1.2) * 22.0 / -mv.z, 5.0);
        vA = 0.25 + 0.75 * fract(seed * 7.3);
      }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).r * vA * 0.3; gl_FragColor = vec4(vec3(1.0,0.82,0.6) * a, a); }`,
  });
  scene.add(new THREE.Points(g, mat));
  return mat;
}

export function build(scene: THREE.Scene, mobile: boolean, q: Quality = Q.high) {
  QL = q;
  // hidden by zone in world.ts: `outside` while the camera is in the nave, `inside` while it is away from the chapel
  const outside = new THREE.Group(), inside = new THREE.Group();
  scene.add(outside, inside);
  const sk = sky(scene, mobile);
  const ext = exterior(scene, outside, mobile);
  const door = oratory(scene, mobile);
  statues(inside);
  const w = {
    skyGroup: sk.group,
    sky: sk,
    lamps: ext.lamps,
    ground: ext.groundMat,
    contact: ext.contact,
    door,
    skyTime: sk.time,
    outside,
    inside,
    wind: ext.wind,
    columns: columns(inside),
    rose: rose(inside),
    altar: altar(inside),
    valley: valley(scene, outside, mobile, sk.time),
    dust: dust(inside, mobile),
  };
  // lights stay in the scene: hiding one changes the light count and recompiles every shader
  inside.children.filter((o) => (o as THREE.Light).isLight).forEach((l) => scene.add(l));
  return w;
}
