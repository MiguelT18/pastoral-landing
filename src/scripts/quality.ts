// Quality tiers: what the hardware can afford, decided once at boot. world.ts can still step down at runtime.
export type Tier = 'low' | 'mid' | 'high';

export const Q = {
  low: { tier: 'low', dpr: 0.75, bloom: 0.25, shadows: false, antialias: false, trees: 0.4, particles: 0.4, tex: 256 },
  mid: { tier: 'mid', dpr: 1, bloom: 0.5, shadows: false, antialias: false, trees: 0.7, particles: 0.7, tex: 512 },
  high: { tier: 'high', dpr: 1.5, bloom: 1, shadows: true, antialias: true, trees: 1, particles: 1, tex: 512 },
} as const;
export type Quality = (typeof Q)[Tier];

type Nav = { hardwareConcurrency?: number; deviceMemory?: number };

/** `force` is ?q=…; `gpu` is the unmasked WebGL renderer string, when the browser exposes it. */
export function pickTier(mobile: boolean, nav: Nav, gpu = '', force: string | null = null): Tier {
  if (force === 'low' || force === 'mid' || force === 'high') return force;
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 4;
  if (/swiftshader|llvmpipe|software/i.test(gpu) || mem <= 2 || (mobile && cores <= 4)) return 'low';
  if (mobile || cores <= 4 || mem <= 4) return 'mid';
  return 'high';
}

export function detectQuality(mobile: boolean): Quality {
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {}
  return Q[pickTier(mobile, navigator as Nav, gpu, new URLSearchParams(location.search).get('q'))];
}
