// What every picture shares: repeatable chance, soft noise, irregular edges and compact path data.

/** Repeatable random numbers. The same seed always draws the same picture. */
export function chance(seed) {
  let a = 2166136261;
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    between: (lo, hi) => lo + (hi - lo) * next(),
    near: (mid, spread) => mid + (next() + next() - 1) * spread,
    pick: list => list[Math.floor(next() * list.length)],
    yes: p => next() < p,
  };
  return r;
}

/** Smooth noise from -1 to 1 over the plane. */
export function noise(seed) {
  const r = chance(seed), size = 64, v = Array.from({ length: size * size }, () => r.next() * 2 - 1);
  const at = (i, j) => v[(((j % size) + size) % size) * size + (((i % size) + size) % size)];
  const ease = t => t * t * (3 - 2 * t);
  const one = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), w = ease(y - j);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
  return (x, y = 0, octaves = 1) => {
    let sum = 0, amp = 1, all = 0;
    for (let o = 0; o < octaves; o++) { sum += one(x * 2 ** o + o * 17.3, y * 2 ** o + o * 9.1) * amp; all += amp; amp /= 2; }
    return sum / all;
  };
}

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
/** A color part of the way from one to another. */
export const blend = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(mix(v, rgb(b)[i], clamp(t))).toString(16).padStart(2, '0')).join('');

const num = n => { const s = String(Math.round(n * 10) / 10); return s.replace(/^(-?)0\./, '$1.'); };
const join = list => list.map(num).reduce((s, n) => s + (s && !n.startsWith('-') ? ' ' : '') + n, '');

/** Path data for a run of points, written as short relative steps. `fine` keeps a decimal. */
export function run(points, closed = false, fine = false) {
  const snap = v => (fine ? Math.round(v * 10) / 10 : Math.round(v));
  let [x, y] = points[0].map(snap), out = `M${join([x, y])}l`, steps = [];
  for (const p of points.slice(1)) {
    const nx = snap(p[0]), ny = snap(p[1]);
    if (nx === x && ny === y) continue;
    steps.push(nx - x, ny - y); x = nx; y = ny;
  }
  if (!steps.length) steps = [0, 0];
  return out + join(steps) + (closed ? 'z' : '');
}
/** Path data for a soft curve through points. */
export function curve(points, closed = false) {
  const p = closed ? [points.at(-1), ...points, points[0], points[1]] : [points[0], ...points, points.at(-1)];
  let [x, y] = p[1].map(Math.round), out = `M${join([x, y])}c`, all = [];
  for (let i = 1; i < p.length - 2; i++) {
    const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    const ex = Math.round(c[0]), ey = Math.round(c[1]);
    all.push(...[b[0] + (c[0] - a[0]) / 6 - x, b[1] + (c[1] - a[1]) / 6 - y, c[0] - (d[0] - b[0]) / 6 - x, c[1] - (d[1] - b[1]) / 6 - y, ex - x, ey - y].map(Math.round));
    x = ex; y = ey;
  }
  return out + join(all) + (closed ? 'z' : '');
}

export const fill = (d, color, opacity) => `<path d="${d}" fill="${color}"${opacity ? ` opacity="${opacity}"` : ''}/>`;
export const line = (d, color, width, opacity, more = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${opacity ? ` opacity="${opacity}"` : ''}${more}/>`;
export const ground = (W, H, color) => `<path d="M0 0h${W}v${H}H0z" fill="${color}"/>`;

/** Points of an ellipse, turned by `turn`. */
export const oval = (cx, cy, rx, ry = rx, turn = 0, n = 36) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
  return [cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn)];
});
/** Points along a smooth curve through a few guide points. */
export function through(guide, closed = false, per = 10) {
  const p = closed ? [guide.at(-1), ...guide, guide[0], guide[1]] : [guide[0], ...guide, guide.at(-1)], out = [];
  for (let i = 1; i < p.length - 2; i++) for (let k = 0; k < per; k++) {
    const t = k / per, t2 = t * t, t3 = t2 * t;
    out.push([0, 1].map(j => 0.5 * (2 * p[i][j] + (p[i + 1][j] - p[i - 1][j]) * t + (2 * p[i - 1][j] - 5 * p[i][j] + 4 * p[i + 1][j] - p[i + 2][j]) * t2 + (3 * p[i][j] - p[i - 1][j] - 3 * p[i + 1][j] + p[i + 2][j]) * t3)));
  }
  if (!closed) out.push(guide.at(-1));
  return out;
}
export const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
export const box = poly => {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** Specks scattered where `where(x, y)` allows, as one light path. */
export function specks(r, [x0, y0, x1, y1], count, where = () => true) {
  const pts = [];
  for (let i = 0; i < count; i++) { const x = r.between(x0, x1), y = r.between(y0, y1); if (where(x, y)) pts.push([Math.round(x), Math.round(y)]); }
  // Sorted in narrow columns so each step to the next speck is short to write.
  pts.sort((a, b) => Math.floor(a[0] / 40) - Math.floor(b[0] / 40) || a[1] - b[1]);
  let x = 0, y = 0, d = 'M0 0';
  for (const [a, b] of pts) { d += `m${join([a - x, b - y])}h0`; x = a; y = b; }
  return d;
}

export const svg = (W, H, parts) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.flat(9).join('')}</svg>\n`;
