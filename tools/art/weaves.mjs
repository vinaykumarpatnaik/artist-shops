// Hanneke Obuya: weft-faced weaving on a small loom. Each row is one pass of yarn, packed down over the warp.
import { blend, chance, clamp, ground, line, mix, noise, svg } from './lib.mjs';

/**
 * `plan(u, v, i, j)` names the yarn at warp i, row j. A row is a few soft lines, one per color; the over and under of the
 * weave is a dark and a light dashed line on top, stepped by one warp on every other row.
 */
function weave({ W, H, seed, rows, warps, yarns, plan, under, extra = [] }) {
  const r = chance(seed), n = noise(seed), h = H / rows, w = W / warps, parts = [ground(W, H, under)], dark = [], light = [], sag = noise(seed + 'sag');
  const byColor = new Map(), add = (color, d) => byColor.set(color, (byColor.get(color) ?? '') + d);
  // One spare row at each end, because the cloth sags a little and must still reach its edge.
  for (let row = -1; row <= rows; row++) {
    const j = clamp(row, 0, rows - 1), y = (row + 0.5) * h, bow = x => y + sag(x / 420, row / 48) * h * 1.3;
    let from = 0, now = plan(0.5 / warps, (j + 0.5) / rows, 0, j);
    for (let i = 1; i <= warps; i++) {
      const next = i < warps ? plan((i + 0.5) / warps, (j + 0.5) / rows, i, j) : null;
      if (next === now) continue;
      // Hand-dyed wool is never one color: each row leans a little lighter or darker.
      const [a, b] = yarns[now], tone = Math.round(clamp(0.5 + n(row / 9, a.charCodeAt(2)) * 0.6 + r.near(0, 0.35)) * 5) / 5;
      const x0 = from === 0 ? -w : from * w - w * 0.15, x1 = i === warps ? W + w : i * w + w * 0.15, xm = (x0 + x1) / 2;
      add(blend(a, b, tone), `M${Math.round(x0)} ${bow(x0).toFixed(1)}Q${Math.round(xm)} ${(2 * bow(xm) - (bow(x0) + bow(x1)) / 2).toFixed(1)} ${Math.round(x1)} ${bow(x1).toFixed(1)}`);
      from = i; now = next;
    }
    const path = `M${row & 1 ? 0 : -w} ${bow(0).toFixed(1)}Q${W / 2} ${(2 * bow(W / 2) - (bow(0) + bow(W)) / 2).toFixed(1)} ${W + w} ${bow(W).toFixed(1)}`;
    dark.push(path); light.push(path);
  }
  const wide = (h * 1.14).toFixed(1), dash = (a, b, shift) => ` stroke-dasharray="${a.toFixed(1)} ${b.toFixed(1)}" stroke-dashoffset="${shift.toFixed(1)}"`;
  const flat = (d, color, width, opacity, more) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"${more}/>`;
  parts.push([...byColor].map(([color, d]) => flat(d, color, wide, 1, '')));
  // Where the yarn dips under the next warp, then the lit crown where it comes back over.
  parts.push(flat(dark.join(''), '#1d120c', wide, 0.2, dash(w * 0.62, w * 1.38, 0)), flat(dark.join(''), '#1d120c', wide, 0.2, dash(w * 0.24, w * 1.76, -w * 0.2)));
  parts.push(flat(light.join(''), '#fff8ea', (h * 0.4).toFixed(1), 0.24, dash(w * 0.8, w * 1.2, -w * 1.1)));
  // The gap between rows.
  parts.push(line(Array.from({ length: rows - 1 }, (_, j) => `M0 ${((j + 1) * h + sag(0, j / 48) * h * 1.3).toFixed(1)}h${W}`).join(''), '#1d120c', (h * 0.13).toFixed(1), 0.28));
  // Fluff that never quite lies down.
  const fuzz = Array.from({ length: 420 }, () => `M${Math.round(r.between(0, W))} ${Math.round(r.between(0, H))}q${Math.round(r.near(0, 12))} ${Math.round(r.near(0, 9))} ${Math.round(r.near(0, 22))} ${Math.round(r.near(0, 12))}`).join('');
  parts.push(line(fuzz, '#fff8ea', 1.1, 0.3), extra);
  return svg(W, H, parts);
}
/** A line of running stitch laid over the cloth. */
const stitch = (points, color, width, r) => {
  let d = '', shade = '';
  for (let k = 1; k < points.length; k++) {
    const [ax, ay] = points[k - 1], [bx, by] = points[k], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 26));
    for (let i = 0; i < n; i++) {
      const at = t => [mix(ax, bx, t) + r.near(0, 2.5), mix(ay, by, t) + r.near(0, 2.5)].map(Math.round), a = at((i + 0.12) / n), b = at((i + 0.76) / n);
      d += `M${a.join(' ')}L${b.join(' ')}`; shade += `M${a[0] + 2} ${a[1] + 3}L${b[0] + 2} ${b[1] + 3}`;
    }
  }
  return [line(shade, '#1d120c', width, 0.35), line(d, color, width)];
};

export const weaves = {
  // The view from the train window, flattened into cloth.
  'four-fields-and-a-ditch'() {
    const W = 900, H = 1200, rows = 112, warps = 60, r = chance('fields');
    const ditch = j => 34 + Math.round(9 * Math.sin(j / 17 + 0.6) + 3 * Math.sin(j / 6.5)) - Math.round(j / 9);
    const plan = (u, v, i, j) => {
      const d = i - ditch(j);
      if (d >= 0 && d < 4) return d === 0 || d === 3 ? 'reed' : 'water';
      if (d < 0) {
        if (j < 50 + ((i >> 2) % 3)) return (j >> 1) % 6 === 0 ? 'cream' : 'ochre';
        return (i + ((j >> 2) % 2) * 3) % 7 === 0 ? 'moss' : 'rust';
      }
      if (j < 27 - ((i >> 3) % 2) * 2) return 'cream';
      if (j < 74 + ((i >> 2) % 2) * 3) return (i >> 1) % 6 === 0 ? 'reed' : 'moss';
      return ((j - 74) >> 2) % 4 === 0 ? 'rust' : 'brown';
    };
    return weave({
      W, H, seed: 'fields', under: '#6b5233', rows, warps, plan,
      yarns: { cream: ['#e9dcc0', '#f4ebd6'], ochre: ['#cf9a3a', '#e0b356'], moss: ['#65743c', '#82904f'], rust: ['#a04a27', '#ba6034'], brown: ['#5a3b29', '#714c34'], reed: ['#3f4d2f', '#526140'], water: ['#5f8896', '#83a9b2'] },
      extra: [stitch([[88, 640], [130, 720], [112, 830], [170, 940], [160, 1080]], '#f1e4c8', 5, r), stitch([[640, 90], [700, 120], [790, 112], [850, 150]], '#a04a27', 5, r)],
    });
  },
  // Clouds for above a cot.
  'nap-side-of-the-sky'() {
    const W = 1000, H = 1000, rows = 96, warps = 64;
    const clouds = [[0.3, 0.33, 0.19], [0.74, 0.55, 0.17], [0.33, 0.8, 0.15]];
    const plan = (u, v, i, j) => {
      for (const [cx, cy, s] of clouds) {
        const puffs = [[-0.72, 0, 0.42], [-0.22, -0.28, 0.6], [0.38, -0.12, 0.5], [0.86, 0.05, 0.34]], dy = (v - cy) / s;
        if (dy < 0.36 && puffs.some(([px, py, q]) => Math.hypot((u - cx) / s - px, dy - py) < q)) return dy > 0.16 ? 'shade' : 'cloud';
        // Three short threads of rain under each cloud, all different.
        if (dy >= 0.5 && dy < 0.98 && [-0.55, 0.02, 0.6].some((px, k) => Math.abs((u - cx) / s - px) < 0.055 && dy < 0.98 - ((k * 7 + Math.round(cx * 10)) % 3) * 0.13)) return 'sun';
      }
      const m = Math.hypot(u - 0.79, v - 0.19);
      if (m < 0.095 && Math.hypot(u - 0.745, v - 0.17) > 0.08) return 'sun';
      const band = v + 0.018 * Math.sin(u * 7 + v * 5);
      return band < 0.24 ? 'high' : band < 0.27 ? 'mid' : band < 0.3 ? 'high' : band < 0.6 ? 'mid' : band < 0.63 ? 'low' : band < 0.66 ? 'mid' : 'low';
    };
    return weave({ W, H, seed: 'nap', under: '#6f9bc0', rows, warps, plan, yarns: { cloud: ['#f3efe4', '#fffaf0'], shade: ['#d5dfe4', '#e4eaea'], sun: ['#edc45c', '#f4d47e'], high: ['#5f8fbd', '#719fca'], mid: ['#82adcf', '#94bbd8'], low: ['#a6c8de', '#b7d4e5'] } });
  },
  // A long red runner whose halves will not keep step.
  'ember-runner'() {
    const W = 490, H = 1400, rows = 140, warps = 40;
    // Four coals, each cut down the middle with one half slipped.
    const coals = [
      { at: 18, slip: 5, half: ['orange', 'red'], back: ['deep', 'char'] }, { at: 53, slip: -6, half: ['deep', 'gold'], back: ['red', 'red'] },
      { at: 88, slip: 7, half: ['red', 'orange'], back: ['char', 'deep'] }, { at: 122, slip: -4, half: ['orange', 'char'], back: ['red', 'red'] },
    ];
    const plan = (u, v, i, j) => {
      const k = Math.min(3, Math.floor(j / 35)), side = i < 20 ? 0 : 1, c = coals[k], y = j - c.at - side * c.slip, x = (i - 19.5) * 1.2, d = Math.hypot(x, y);
      if (j % 35 === 0 && j) return 'ash';
      if (d < 5.4 && k !== 1) return side ? 'gold' : 'char';
      if (d < 13.6) return c.half[side];
      if (d < 15.2) return side ? 'ash' : c.back[1 - side];
      return c.back[side];
    };
    return weave({ W, H, seed: 'ember', under: '#6a1a18', rows, warps, plan, yarns: { red: ['#c12a20', '#d63c2b'], orange: ['#e0672b', '#ee8140'], deep: ['#7f1519', '#981d1e'], char: ['#251a1b', '#372628'], gold: ['#eeb250', '#f6c874'], ash: ['#e8d9c4', '#f4e8d6'] } });
  },
  // Checks in three undyed grays, and one yellow square.
  'gray-with-one-mistake'() {
    const W = 1000, H = 1000, rows = 66, warps = 44;
    const plan = (u, v, i, j) => {
      const a = Math.floor(i / 5.5), b = Math.floor(j / 8.25);
      if (a === 5 && b === 2) return 'yellow';
      return (i % 11 === 0 && a % 2 === 0) || j % 33 === 16 ? 'white' : (a + b) % 2 ? ((a * 3 + b) % 5 === 0 ? 'mid' : 'pale') : (a + b * 2) % 7 === 0 ? 'slate' : 'gray';
    };
    return weave({ W, H, seed: 'mistake', under: '#c9c6c0', rows, warps, plan, yarns: { white: ['#f1eee8', '#fbf9f4'], pale: ['#d9d6cf', '#e6e3dc'], mid: ['#bdbbb6', '#cac8c2'], gray: ['#96969a', '#a8a8ab'], slate: ['#6b6d74', '#7c7e85'], yellow: ['#edbd2f', '#f5cd55'] } });
  },
};
