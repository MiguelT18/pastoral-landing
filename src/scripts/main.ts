import Lenis from 'lenis';
import { STOPS, TOTAL, N, copyAlpha, localT, locate, pAt, ramp } from './track';
import { detectQuality } from './quality';

export async function boot() {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const canvas = document.getElementById('world') as HTMLCanvasElement;
  const stops = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
  const railLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-go]')];
  const fill = document.querySelector<HTMLElement>('.rail__fill')!;
  const wordmark = document.querySelector<HTMLElement>('.wordmark')!;
  const pillars = [...document.querySelectorAll<HTMLElement>('#pilares li')];
  const areas = [...document.querySelectorAll<HTMLElement>('#vitral li')];
  const lines = [...document.querySelectorAll<HTMLElement>('#cantico .canticle li')];

  let world: Awaited<ReturnType<typeof import('./world').createWorld>> | null = null;
  try {
    const { createWorld } = await import('./world');
    const q = detectQuality(mobile);
    root.dataset.q = q.tier;
    world = createWorld(canvas, { mobile, reduced, q });
  } catch (e) {
    // No WebGL: the page stays a readable document.
    console.warn('Sin WebGL, se muestra la versión de lectura.', e);
    return;
  }
  root.classList.add('has-world');
  const flight = !reduced;
  if (flight) root.classList.add('flight');

  const spacer = document.querySelector<HTMLElement>('.spacer')!;
  // Sized once per width: mobile URL bars change innerHeight while scrolling and must not move the track.
  let lastW = 0;
  const sizeTrack = () => {
    if (innerWidth === lastW) return;
    lastW = innerWidth;
    if (flight) spacer.style.height = `${(TOTAL + 1) * innerHeight}px`;
  };
  // Copy taller than its screen shrinks until it fits, whatever the phone, browser bars or system text size.
  // shortcut: 0.05 steps down to 0.7, below that the layer scrolls (CSS overflow-y); fine for this copy length.
  const fit = (el: HTMLElement) => {
    if (!flight) return;
    let z = 1;
    el.style.setProperty('zoom', '1');
    while (el.scrollHeight > el.clientHeight + 1 && z > 0.7) el.style.setProperty('zoom', (z -= 0.05).toFixed(2));
  };
  const inners = stops.map((el) => el.querySelector<HTMLElement>('.stop__inner')!);
  const fitAll = () => inners.forEach(fit);
  fitAll();
  document.fonts.ready.then(fitAll);
  document.querySelector('.team')?.addEventListener('toggle', fitAll);

  sizeTrack();
  addEventListener('resize', () => {
    sizeTrack();
    fitAll();
    world!.resize();
  });

  const lenis = flight ? new Lenis({ autoRaf: false, lerp: 0.08 }) : null;
  const maxScroll = () => spacer.offsetHeight - innerHeight; // the album below the spacer is not part of the flight

  // In reading mode each section is a page; the camera snaps to its stop.
  const flowProgress = () => {
    let i = 0;
    stops.forEach((el, k) => {
      if (el.getBoundingClientRect().top < innerHeight * 0.5) i = k;
    });
    return pAt(i, Math.min(STOPS[i].hold - 0.02, 0.98));
  };
  const progress = () => (flight ? Math.min(1, scrollY / Math.max(1, maxScroll())) : flowProgress());

  const go = (i: number, immediate = false) => {
    if (!flight) return stops[i].scrollIntoView();
    lenis!.scrollTo(pAt(i, STOPS[i].jump) * maxScroll(), { immediate, duration: 2.2 });
  };
  railLinks.forEach((a, i) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      go(i);
    }),
  );
  // Keyboard users tabbing into a stop's links get taken to that stop.
  if (flight) stops.forEach((el, i) => el.addEventListener('focusin', () => locate(progress()).i !== i && go(i, true)));

  let hoverPetal = -1;
  let hoverArea = -1;
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return; // a scrolling finger is not a hover; it would pin the active area
    const x = (e.clientX / innerWidth) * 2 - 1, y = -(e.clientY / innerHeight) * 2 + 1;
    world!.setPointer(x, y);
    hoverPetal = world!.pick(x, y);
    canvas.style.cursor = hoverPetal >= 0 ? 'pointer' : '';
  });
  areas.forEach((li, k) => {
    li.addEventListener('pointerenter', () => (hoverArea = k));
    li.addEventListener('pointerleave', () => (hoverArea = -1));
    li.addEventListener('focusin', () => (hoverArea = k));
    li.addEventListener('focusout', () => (hoverArea = -1));
    li.addEventListener('click', () => (picked = k));
  });
  // A chosen light stays lit until the visitor leaves the window (colour buttons, a list item, or a tapped petal).
  let picked = -1;
  const petalBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-petal]')];
  petalBtns.forEach((b, k) => b.addEventListener('click', () => (picked = k)));
  addEventListener('click', (e) => {
    if ((e.target as Element).closest('a, button, summary, .areas')) return;
    const k = world!.pick((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (k >= 0) picked = k;
  });
  let lastActive = -2;

  // the album below the flight covers the canvas: no point drawing a world nobody sees
  let worldSeen = true;
  new IntersectionObserver(([e]) => (worldSeen = e.isIntersecting)).observe(spacer);
  // low tier: while the scroll rests only dust, flames and wind move, and 30 fps is plenty for those
  const idleHalf = root.dataset.q === 'low';
  let still = 0, odd = false;

  let lastP = -1;
  const frame = (now: number) => {
    lenis?.raf(now);
    const p = progress();
    const { i } = locate(p);

    if (flight) {
      stops.forEach((el, k) => {
        const a = copyAlpha(k, p);
        el.style.opacity = a.toFixed(3);
        el.style.transform = `translate3d(0, ${((1 - a) * 18).toFixed(1)}px, 0)`;
        el.toggleAttribute('data-on', a > 0.5);
      });
      // the hero already names the PU, so the wordmark only appears once it has gone
      wordmark.style.opacity = (1 - copyAlpha(0, p)).toFixed(3);
      const pv = ramp(localT(2, p), 0.06, 0.5) * pillars.length;
      pillars.forEach((li, k) => li.style.setProperty('--a', Math.min(1, Math.max(0, pv - k)).toFixed(3)));
      const lv = ramp(localT(5, p), 0.04, 0.55) * lines.length;
      lines.forEach((li, k) => li.style.setProperty('--a', Math.min(1, Math.max(0, lv - k)).toFixed(3)));
    }
    const scrollArea = Math.min(areas.length - 1, Math.floor(ramp(localT(3, p), 0.38, 0.84) * areas.length));
    if (i !== 3) picked = -1;
    const active = hoverPetal >= 0 ? hoverPetal : hoverArea >= 0 ? hoverArea : picked >= 0 ? picked : flight ? scrollArea : -1;
    if (active !== lastActive) {
      lastActive = active;
      areas.forEach((li, k) => li.toggleAttribute('data-active', k === active));
      petalBtns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === active)));
      fit(inners[3]); // each area's text has its own length
    }

    railLinks.forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
    fill.style.setProperty('--fill', ((i + (flight ? locate(p).t : 1)) / N).toFixed(4));

    // Reduced motion renders only when something changed.
    still = p === lastP ? still + 1 : 0;
    odd = !odd;
    const skip = (flight && !worldSeen) || (idleHalf && still > 60 && odd);
    if (!skip && (flight || p !== lastP || hoverPetal >= 0 || hoverArea >= 0)) world!.update(p, reduced ? 0 : now / 1000, active);
    lastP = p;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
