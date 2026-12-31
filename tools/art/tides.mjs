// Teodora Vasik: thousands of short brush marks that follow the lines of equal depth.
import { chance, clamp, curve, fill, ground, line, mix, noise, oval, smooth, svg } from './lib.mjs';

/**
 * `depth(x, y)` is a surface. Marks run along its contours and take their color from `paint(depth, x, y)`,
 * which answers a number along the palette. Wide marks go down first, thin ones last.
 */
function tide({ W, H, seed, under, base = [], palette, depth, turn = 0, paint, passes, loose = 0.12 }) {
  const r = chance(seed), parts = [ground(W, H, under), base];
  // A spiral's surface has one step in it, `turn` high. It must not bend the marks that cross it.
  const slope = v => (turn && Math.abs(v) > turn / 2 ? v - Math.sign(v) * turn : v);
  for (const { gap, long, width, color = 0.5, opacity, keep = 1, only = () => true } of passes) {
    const groups = palette.map(() => []);
    for (let y = -gap / 2; y < H + gap; y += gap) for (let x = -long / 2 + r.between(0, long / 2); x < W + long / 2; x += long * r.between(0.55, 0.95)) {
      if (!r.yes(keep)) continue;
      let px = r.near(x, long / 3), py = r.near(y, gap * 0.7);
      if (!only(px, py)) continue;
      const step = long / 2, at = Math.round(clamp(paint(depth(px, py), px, py) + r.near(0, color)) * (palette.length - 1));
      let d = `M${Math.round(px)} ${Math.round(py)}q`, move = [], lean = r.near(0, loose);
      for (let k = 0; k < 2; k++) {
        const e = 3, gx = slope(depth(px + e, py) - depth(px - e, py)), gy = slope(depth(px, py + e) - depth(px, py - e));
        let a = Math.atan2(gx, -gy) + lean;
        if (Math.cos(a) < -0.02) a += Math.PI;
        px += Math.cos(a) * step; py += Math.sin(a) * step;
        move.push([Math.cos(a) * step, Math.sin(a) * step]);
      }
      const n = [move[0][0], move[0][1], move[0][0] + move[1][0], move[0][1] + move[1][1]].map(Math.round);
      d += n.reduce((s, v, i) => s + (i && v >= 0 ? ' ' : '') + v, '');
      groups[at].push(d);
    }
    // Each color goes down in two goes, in mixed order, so no color sits flat on top of the rest.
    const order = [0, 1].flatMap(half => groups.map((g, i) => [i, g.filter((_, k) => k % 2 === half)])).filter(([, g]) => g.length).map(v => [r.next(), v]).sort((a, b) => a[0] - b[0]);
    parts.push(order.map(([, [i, g]]) => line(g.join(''), palette[i], Math.round(width * r.between(0.8, 1.2) * 10) / 10, opacity)));
  }
  return svg(W, H, parts);
}

export const tides = {
  // A wide bay seen from high up, an hour before the water turns.
  'slack-water-before-six'() {
    const W = 1200, H = 800, n = noise('slack'), spine = x => 430 + 130 * Math.sin(x / 210 + 0.5) - x * 0.12;
    const depth = (x, y) => (y - spine(x)) / 400 + 0.22 * n(x / 260, y / 170, 2);
    return tide({
      W, H, seed: 'slack', under: '#9fbccb', depth,
      palette: ['#f3e3cf', '#efd2b8', '#e9e6dc', '#d3dfe0', '#b4cdd6', '#8fb3c4', '#6b97ae', '#4b7a97', '#335f7e', '#234a68'],
      paint: d => (Math.abs(d + 0.02) < 0.13 ? 0.02 + Math.abs(d) : 0.27 + smooth(0.08, 1.05, Math.abs(d)) * 0.72 + 0.05 * Math.sin(d * 26)),
      passes: [
        { gap: 22, long: 88, width: 23, color: 0.09, opacity: 0.85 },
        { gap: 21, long: 68, width: 7, color: 0.15 },
        { gap: 31, long: 54, width: 2.6, color: 0.24, opacity: 0.9 },
      ],
    });
  },
  // Dark water turning round one of the pier's legs.
  'the-pull-under-the-pier'() {
    const W = 800, H = 1200, n = noise('pull'), cx = 500, cy = 700, turn = (Math.PI * 2) / 9;
    const depth = (x, y) => {
      const dx = x - cx, dy = (y - cy) * 0.72, d = Math.hypot(dx, dy);
      return d / 300 + Math.atan2(dy, dx) / 9 + 0.2 * n(x / 210, y / 210, 2);
    };
    const foam = d => { const f = ((d / turn) % 1 + 1) % 1; return smooth(0.78, 0.97, f) * (1 - smooth(0.97, 1, f)); };
    return tide({
      W, H, seed: 'pull', under: '#0e1a26', depth, turn, loose: 0.2,
      palette: ['#070d15', '#0b1722', '#102434', '#16344a', '#1f4a64', '#2f6680', '#5f93a5', '#a3c1c6', '#e2e6dc'],
      paint: (d, x, y) => clamp(0.08 + 0.36 * smooth(60, 640, Math.hypot(x - cx, y - cy)) * (0.75 + 0.5 * n(x / 90, y / 90)) + foam(d) * mix(0.8, 0.3, smooth(120, 760, Math.hypot(x - cx, y - cy)))),
      passes: [
        { gap: 22, long: 88, width: 23, color: 0.08, opacity: 0.9 },
        { gap: 20, long: 62, width: 7, color: 0.13 },
        { gap: 22, long: 88, width: 2.4, color: 0.2, opacity: 0.9 },
      ],
    });
  },
  // A hand-sized study: wet sand, two pools.
  'pink-sand-two-pools'() {
    const W = 1080, H = 780, n = noise('pools');
    const pool = (x, y, cx, cy, rx, ry) => Math.hypot((x - cx) / rx, (y - cy) / ry);
    // The big pool drains off the right edge through a runnel that widens as it goes.
    const middle = x => 400 - 150 * smooth(560, 860, x) + 46 * Math.sin((x - 560) / 88);
    const runnel = (x, y) => (x > 540 ? Math.abs(y - middle(x)) / mix(20, 62, smooth(560, 1080, x)) : 9);
    const near = (x, y) => Math.min(pool(x, y, 350 + 0.5 * (y - 480), 480, 300, 128), pool(x, y, 800, 610, 120, 38), runnel(x, y)) + 0.26 * n(x / 130, y / 80, 2);
    return tide({
      W, H, seed: 'pools', under: '#ecc9b8', depth: near,
      base: fill(curve(oval(370, 480, 250, 95, 0.1, 14), true), '#5f93a5') + fill(curve(oval(800, 610, 95, 27, 0, 10), true), '#77a5b3'),
      palette: ['#4f8296', '#77a5b3', '#a5c6cb', '#cfe0dd', '#f7efe3', '#f4dccb', '#eec6b3', '#e3ab9b', '#d29488'],
      paint: d => (d < 1 ? mix(0.02, 0.4, d ** 2) : d < 1.12 ? 0.5 : 0.62 + 0.36 * smooth(1.1, 3, d) + 0.07 * Math.sin(d * 13)),
      passes: [
        { gap: 22, long: 88, width: 23, color: 0.07, opacity: 0.85 },
        { gap: 20, long: 62, width: 7, color: 0.11 },
        { gap: 28, long: 50, width: 2.6, color: 0.2, opacity: 0.85 },
      ],
    });
  },
  // Two currents that meet and will not mix, painted hot.
  'red-tide-line'() {
    const W = 1000, H = 1000, n = noise('redline');
    const depth = (x, y) => Math.hypot(x + 160, y - 1120) / 420 + 0.17 * n(x / 230, y / 230, 2);
    const cut = d => smooth(0.09, 0.0, Math.abs(d - 2.05));
    return tide({
      W, H, seed: 'redline', under: '#b3231d', depth, loose: 0.16,
      palette: ['#3a0b12', '#651019', '#8f161c', '#b8221f', '#d6352a', '#e6523a', '#f07a55', '#f6b995', '#fbeedd'],
      paint: (d, x, y) => clamp(0.12 + 0.52 * smooth(0.3, 2, d) - 0.42 * smooth(2.1, 2.5, d) + 0.1 * Math.sin(d * 17) + cut(d) * 0.75 + 0.08 * n(x / 60, y / 60)),
      passes: [
        { gap: 22, long: 88, width: 23, color: 0.08, opacity: 0.9 },
        { gap: 21, long: 68, width: 7.5, color: 0.13 },
        { gap: 31, long: 54, width: 2.6, color: 0.22, opacity: 0.9 },
      ],
    });
  },
};
