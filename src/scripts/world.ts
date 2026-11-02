import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STOPS, camU, curveT, localT, locate, ramp, smooth } from './track';
import { build, NAVE, ROSE, ROSE_R, TAU_Y } from './models';
import { separate } from './collide';
import type { Quality } from './quality';
import { skyAt } from './daylight';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// Camera position, look target and route position u (stop index; fractions are waypoints between stops).
const ROUTE: [THREE.Vector3, THREE.Vector3, number][] = [
  [V(7.5, 2.2, 24), V(-2.2, 8.0, -1), 0],
  // into the lane between the lamps, then straight through the middle of the door
  [V(1.0, 2.2, 15), V(0, 3.0, 0), 0.35],
  [V(0, 2.1, 5), V(0, 2.4, -20), 0.65],
  [V(0, 2.0, -1.8), V(0, 2.7, -24), 0.88],
  [V(0, 2.0, -5), V(0, 2.8, -24), 1],
  [V(-1.4, 2.3, -8.6), V(1.2, 4.6, -18), 2],
  [V(0, 3.4, -24.5), V(2.3, 6.4, -40), 3],
  [V(1.2, 3.3, -28.6), V(-0.3, 2.3, -38), 4],
  [V(0, 19, -33), V(0, 27, -120), 5],
  [V(0, 30, -58), V(-3.5, 6, -150), 6],
];
const KNOTS = ROUTE.map((r) => r[2]);

export function createWorld(canvas: HTMLCanvasElement, { mobile, reduced, q }: { mobile: boolean; reduced: boolean; q: Quality }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
  let dpr = Math.min(devicePixelRatio, q.dpr);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0710, 0.026);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.18;
  const hemi = new THREE.HemisphereLight(0x3b4a7e, 0x140d08, 0.5);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xaab8ff, 0.9);
  moon.position.set(-30, 40, 25);
  moon.target.position.set(0, 0, -22);
  scene.add(moon, moon.target);
  if (q.shadows) {
    // moon shadows give the chapel volume; high tier only
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // nothing that casts a shadow moves (tree sway is vertex-only), so the map is baked once below
    renderer.shadowMap.autoUpdate = false;
    moon.castShadow = true;
    // the whole wood, not just the chapel: baked only when the light moves, so the size costs nothing per frame
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 180 });
    moon.shadow.bias = -0.0006;
    moon.shadow.normalBias = 0.03;
  }

  // near 0.25 rather than 0.1: four times the depth precision, no z-fighting on thin offsets
  const camera = new THREE.PerspectiveCamera(mobile ? 62 : 48, 1, 0.25, 1200);
  const posCurve = new THREE.CatmullRomCurve3(ROUTE.map((r) => r[0]), false, 'centripetal');
  const tgtCurve = new THREE.CatmullRomCurve3(ROUTE.map((r) => r[1]), false, 'centripetal');

  const w = build(scene, mobile, q);
  // one render with everything visible: bakes the shadow map and compiles every shader up front
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  // no bloom: the renderer draws straight to the screen and applies tone mapping and sRGB itself
  let composer: EffectComposer | null = null, bloom: UnrealBloomPass | null = null;
  if (q.bloom > 0) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.55, 0.72);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  function resize() {
    const wd = innerWidth, ht = innerHeight;
    renderer.setSize(wd, ht, false);
    composer?.setPixelRatio(dpr);
    composer?.setSize(wd, ht);
    bloom?.resolution.set(wd * q.bloom, ht * q.bloom);
    camera.aspect = wd / ht;
    // portrait screens: pull back so the subject still fits
    camera.fov = (mobile ? 62 : 48) + (wd < ht ? 10 : 0);
    camera.updateProjectionMatrix();
  }
  resize();

  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  const sun = new THREE.Vector2();
  let userMoved = false;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3();
  const quat = new THREE.Quaternion(), ident = new THREE.Quaternion();
  const raycaster = new THREE.Raycaster();
  const shardMeshes = w.rose.shards.map((s) => s.mesh);
  const shardPos = shardMeshes.map((m) => m.position);
  const shardR = w.rose.shards.map((s) => s.radius);
  const shardA: number[] = [], shardFree: number[] = [];
  let assembled = 0;
  const euler = new THREE.Euler(), want = new THREE.Vector2(), ndc = new THREE.Vector2();

  // governor: if frames stay slow, step quality down (never up, so it cannot oscillate)
  // Only frames while the scroll moves count: that is when jank shows, and idle frames may be throttled on purpose.
  let lastNow = 0, lastP = -1, avg = 16, slowFor = 0, coolUntil = 0;
  function govern(now: number, p: number) {
    const dt = now - lastNow, moving = p !== lastP;
    lastNow = now;
    lastP = p;
    if (reduced || !moving || dt <= 0 || dt > 250) return; // on-demand renders, hidden tabs and stalls say nothing about speed
    avg += (dt - avg) * 0.1;
    slowFor = avg > 22 ? slowFor + dt : 0;
    if (slowFor < 2000 || now < coolUntil) return;
    slowFor = 0;
    coolUntil = now + 3000;
    if (dpr > 0.75) dpr = Math.max(0.75, dpr * 0.75);
    else if (composer) composer = null;
    else if (dpr > 0.6) dpr = 0.6;
    else return;
    renderer.setPixelRatio(dpr);
    resize();
  }

  // ---- time of day: the visitor's clock sets morning, afternoon or night (?h=7.5 forces an hour)
  const forced = parseFloat(new URLSearchParams(location.search).get('h') ?? '');
  const hourOverride = Number.isFinite(forced) ? forced : undefined;
  let sky = skyAt(new Date(), hourOverride);
  let skyAge = -Infinity, indoor = 0, lastDaylight = 0;
  const C = (h: number) => new THREE.Color(h);
  const LIGHT = { night: C(0xaab8ff), gold: C(0xffb070), day: C(0xfff2dc) };
  const HEMI_SKY = { night: C(0x3b4a7e), day: C(0x9cc4ff) }, HEMI_GND = { night: C(0x140d08), day: C(0x4a4230) };
  // fog by day is aerial perspective, thin and horizon-coloured; a morning mist is pale gold, dusk air warm and dark so it never bleaches the trees
  const FOG = { night: C(0x0a0710), morning: C(0xb7a28e), dusk: C(0x7d6458), day: C(0x8fa3b8) };
  const GROUND = { night: C(0x2a2730), day: C(0xd9d9d9) };
  let morningMist = 0;
  const NIGHT_DIR = moon.position.clone().sub(moon.target.position).normalize(); // the art-directed moonlight
  const lightDir = new THREE.Vector3(), bakedDir = NIGHT_DIR.clone();
  const fog = scene.fog as THREE.FogExp2;
  const lampGlass0 = w.lamps.glass.emissiveIntensity;
  function daylight(now: number, time: number) {
    if (now - skyAge > 1000) {
      skyAge = now;
      sky = skyAt(new Date(), hourOverride);
      w.sky.set(sky);
      w.contact.update(sky.sun, sky.day);
      document.documentElement.dataset.phase = sky.day < 0.5 ? 'night' : sky.golden > 0.5 ? 'golden' : 'day';
    }
    // the sky turns about the south celestial pole: the real hour sets where it starts, then a slow visible drift
    const hours = hourOverride ?? new Date().getHours() + new Date().getMinutes() / 60;
    w.sky.spin(((hours - 12) * 15 * Math.PI) / 180 + (reduced ? 0 : time * 0.0087));

    // indoors the chapel keeps its candlelight: the daylight outside only reaches it faintly
    const ease = reduced ? 1 : Math.min(1, (now - lastDaylight) / 350); // ~1/3 s, whatever the frame rate
    lastDaylight = now;
    indoor += ((w.outside.visible ? 0 : 1) - indoor) * ease;
    const k = 1 - 0.85 * indoor;
    const d = sky.day * k, g = sky.golden * k;
    moon.color.copy(LIGHT.night).lerp(LIGHT.day, d).lerp(LIGHT.gold, g);
    moon.intensity = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.9, 2.4, d), 1.8, g);
    hemi.color.copy(HEMI_SKY.night).lerp(HEMI_SKY.day, d);
    hemi.groundColor.copy(HEMI_GND.night).lerp(HEMI_GND.day, d);
    hemi.intensity = THREE.MathUtils.lerp(0.5, 0.8, d);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.18, 0.3, d);
    const east = sky.sun[2] < 0;
    morningMist = east ? sky.golden * (1 - indoor) : 0;
    fog.color.copy(FOG.night).lerp(FOG.day, d).lerp(east ? FOG.morning : FOG.dusk, g * 0.8);
    w.ground.color.copy(GROUND.night).lerp(GROUND.day, sky.day);
    // contact shadows: real ones exist on the high tier, so the discs only add a little there
    w.contact.mat.opacity = (0.25 + 0.2 * sky.day) * (q.shadows ? 0.5 : 1);

    // by day the light comes from the sun (never grazing below 9°, or the shadows run off the map)
    if (sky.sun[1] > -0.05) lightDir.set(sky.sun[0], Math.max(sky.sun[1], 0.16), sky.sun[2]).normalize();
    else lightDir.copy(NIGHT_DIR);
    moon.position.copy(moon.target.position).addScaledVector(lightDir, 60);
    // re-bake only from outside: indoors the trees are hidden and would drop out of the map
    if (q.shadows && w.outside.visible && lightDir.angleTo(bakedDir) > 0.009) {
      bakedDir.copy(lightDir);
      renderer.shadowMap.needsUpdate = true;
    }

    // street lamps and the town go dark by day; the closing lantern stays lit
    const n = sky.night;
    w.lamps.glass.emissiveIntensity = lampGlass0 * (0.08 + 0.92 * n);
    for (const s of w.lamps.glows) (s.material as THREE.SpriteMaterial).opacity = 0.9 * n;
    w.lamps.poolMat.opacity = 0.32 * n;
    w.lamps.light.intensity = 10 * n;
    w.valley.cityNight.value = n;
    w.valley.cityGlow.opacity = 0.09 * n;
  }

  function update(p: number, time: number, activePetal: number) {
    const u = camU(p);
    const s = curveT(KNOTS, u);
    posCurve.getPoint(s, pos);
    tgtCurve.getPoint(s, tgt);
    const { i, t } = locate(p);
    // a slow breath toward the subject while the copy holds
    dir.subVectors(tgt, pos).normalize();
    pos.addScaledVector(dir, 0.7 * smooth(t, 0, STOPS[i].hold));

    eased.lerp(pointer, reduced ? 1 : 0.06);
    right.crossVectors(dir, camera.up).normalize();
    pos.addScaledVector(right, eased.x * 0.35).addScaledVector(camera.up, eased.y * 0.2);
    camera.position.copy(pos);
    camera.lookAt(tgt);

    // draw only the zone the camera is in; the interior shows a little early, through the open door
    const c = camera.position;
    const indoors = Math.abs(c.x) < NAVE.w / 2 + 0.5 && c.z < 0.1 && c.z > NAVE.back && c.y < 13;
    w.outside.visible = !indoors;
    w.inside.visible = c.y < 13 && c.z < 10;
    // the door stays shut until the camera nears it, then opens with the scroll
    const open = 1 - smooth(c.z, 2, 15);
    for (const l of w.door.leaves) l.rotation.y = l.userData.side * -1.15 * open;
    w.door.spill.opacity = 0.5 * open;

    w.skyGroup.position.copy(camera.position);
    daylight(performance.now(), time);
    (scene.fog as THREE.FogExp2).density = THREE.MathUtils.lerp(0.026, 0.0028, smooth(u, 4.25, 5));
    // clear air by day: night fog density would turn the whole campus to milk once it is lit
    (scene.fog as THREE.FogExp2).density *= THREE.MathUtils.lerp(1, 0.12, sky.day * (1 - indoor)) + 0.25 * morningMist;
    w.dust.uniforms.uTime.value = time;
    w.skyTime.value = time;
    w.wind.value = time;

    // pillars light one by one
    const pv = ramp(localT(2, p), 0.06, 0.5) * 4;
    w.columns.forEach((m, k) => (m.emissiveIntensity = 2.4 * smooth(pv - k, 0, 1)));

    // signature: shards fly home, then the pointer moves the light behind the glass
    assembled = ramp(localT(3, p), 0, 0.38);
    if (userMoved && i >= 3) want.set(pointer.x * ROSE_R, pointer.y * ROSE_R);
    else want.set(Math.cos(time * 0.35) * 1.6, Math.sin(time * 0.5) * 1.1);
    sun.lerp(want, reduced ? 1 : 0.08);
    // the shards only exist on screen indoors; skip their per-frame work everywhere else
    if (w.inside.visible) w.rose.shards.forEach((sh, k) => {
      const a = (shardA[k] = smooth(assembled * 1.6 - sh.delay, 0, 1));
      // collisions fade out over the last stretch, so every piece lands exactly home beside its neighbours
      shardFree[k] = 1 - smooth(a, 0.8, 1);
      sh.mesh.position.lerpVectors(sh.from, sh.home, a);
      sh.mesh.position.y += Math.sin(a * Math.PI) * 1.2 + (1 - a) * Math.sin(time * 0.6 + sh.delay * 9) * 0.25;
      quat.setFromEuler(euler.set(sh.spin.x * time, sh.spin.y * time, sh.spin.z * time)).premultiply(sh.fromQ);
      sh.mesh.quaternion.slerpQuaternions(quat, ident, a);
    });
    // pieces bump off each other instead of passing through
    if (w.inside.visible) separate(shardPos, shardR, shardFree);
    if (w.inside.visible) w.rose.shards.forEach((sh, k) => {
      const a = shardA[k];
      const d2 = (sh.mesh.position.x - ROSE.x - sun.x) ** 2 + (sh.mesh.position.y - ROSE.y - sun.y) ** 2;
      const lit = 0.3 + 1.6 * Math.exp(-d2 / 2.2) + (activePetal === sh.petal ? 0.9 : 0);
      const mat = sh.mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.copy(sh.base).multiplyScalar(THREE.MathUtils.lerp(0.75, lit, a));
    });
    w.rose.backlight.material.opacity = assembled * 0.9;
    w.rose.backlight.position.set(ROSE.x + sun.x, ROSE.y + sun.y, w.rose.backlight.position.z);
    const glass = assembled * (1 - smooth(u, 4.6, 5.2));
    w.rose.pool.material.opacity = glass * 0.75;
    w.rose.pool.position.x = -sun.x * 0.9;
    w.rose.pool.position.z = -29 + sun.y * 0.9;
    w.rose.shaftMat.uniforms.uOpacity.value = glass * 0.22;
    w.rose.colorLight.intensity = glass * 60;
    w.rose.colorLight.target.position.copy(w.rose.pool.position);

    // candles light one by one; the Tau catches them
    const lit = ramp(localT(4, p), 0.02, 0.5) * w.altar.flames.length;
    w.altar.flames.forEach((f, k) => {
      const on = smooth(lit - k, 0, 1);
      const flick = 1 + (reduced ? 0 : Math.sin(time * 13 + k * 3.1) * 0.06 + Math.sin(time * 7.3 + k) * 0.05);
      const s = f.userData.s as number;
      f.scale.set(0.16 * s * on * flick, 0.34 * s * on * flick, 1);
    });
    const litFrac = lit / w.altar.flames.length;
    w.altar.light.intensity = 16 * litFrac;
    w.altar.wax.emissiveIntensity = 0.25 * litFrac;
    w.altar.cups.emissiveIntensity = 0.8 * litFrac;
    (w.altar.halo.material as THREE.SpriteMaterial).opacity = 0.35 * litFrac;
    w.altar.tau.rotation.y = Math.sin(time * 0.3) * 0.25 + eased.x * 0.3;
    w.altar.tau.position.y = TAU_Y + Math.sin(time * 0.8) * 0.06;

    // the network draws itself over the valley
    w.valley.hubGlow.visible = u > 4.5;
    const total = w.valley.net.geometry.getAttribute('position').count;
    const drawn = Math.floor(ramp(localT(6, p), 0, 0.6) * total);
    w.valley.net.geometry.setDrawRange(0, drawn - (drawn % 2));
    w.valley.lantern.position.y = 28.9 + Math.sin(time * 1.1) * 0.05;
    w.valley.lantern.rotation.y = time * 0.2;

    if (composer) composer.render();
    else renderer.render(scene, camera);
    govern(performance.now(), p);
  }

  return {
    update,
    resize,
    setPointer(x: number, y: number) {
      pointer.set(x, y);
      userMoved = true;
    },
    /** Which petal of the rose window is under the screen point, or -1. */
    pick(x: number, y: number) {
      if (assembled < 1) return -1;
      raycaster.setFromCamera(ndc.set(x, y), camera);
      const hit = raycaster.intersectObjects(shardMeshes, false)[0];
      return hit ? (hit.object.userData.petal as number) : -1;
    },
  };
}
