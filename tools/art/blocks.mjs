// Seun Brandvold: plants cut in lino and printed by hand. The gouge marks stay in.
import { box, chance, clamp, curve, fill, ground, inside, line, mix, noise, oval, run, smooth, specks, svg, through } from './lib.mjs';

/** One push of the gouge: a sliver that starts sharp, swells and lifts out. */
function sliver(x, y, angle, long, wide, bend = 0) {
  const c = Math.cos(angle), s = Math.sin(angle), at = (u, v) => [u * c - v * s, u * s + v * c].map(Math.round);
  const [ax, ay] = at(long * 0.6, wide + bend), [bx, by] = at(long, 0), [cx, cy] = at(-long * 0.4, -wide * 0.8 + bend);
  return `M${Math.round(x)} ${Math.round(y)}q${ax} ${ay} ${bx} ${by}q${cx} ${cy} ${-bx} ${-by}`;
}
/** Lino never cuts to a perfect line: nudge an outline a little and leave small flats in it. */
const cut = (r, points, by = 3) => run(points.map(([x, y]) => [r.near(x, by), r.near(y, by)]), true);
const salt = (r, W, H, paper, count, where) => [line(specks(r, [0, 0, W, H], count, where), paper, 2.4, 0.75), line(specks(r, [0, 0, W, H], count / 5, where), paper, 4.5, 0.6)];
/** Ridges the gouge left standing in a cleared area. `flow(x, y)` gives their direction. */
function chatter(r, W, H, gap, flow, where, long = [18, 60], wide = [2, 5]) {
  const out = [];
  for (let y = gap / 2; y < H; y += gap) for (let x = gap / 2; x < W; x += gap) {
    const px = r.near(x, gap * 0.9), py = r.near(y, gap * 0.9), p = where(px, py);
    if (r.yes(p)) out.push(sliver(px, py, flow(px, py) + r.near(0, 0.25), r.between(...long), r.between(...wide)));
  }
  return out.join('');
}
/** The block's own edge, slightly out of true, inside a paper margin. */
const block = (r, W, H, m) => {
  const side = (ax, ay, bx, by) => Array.from({ length: 14 }, (_, i) => [mix(ax, bx, i / 14) + r.near(0, 2.5), mix(ay, by, i / 14) + r.near(0, 2.5)]);
  return [...side(m, m + 3, W - m - 2, m), ...side(W - m - 2, m, W - m, H - m - 4), ...side(W - m, H - m - 4, m + 4, H - m), ...side(m + 4, H - m, m, m + 3)];
};
const turned = (points, x, y, angle, scale = 1) => points.map(([a, b]) => [x + (a * Math.cos(angle) - b * Math.sin(angle)) * scale, y + (a * Math.sin(angle) + b * Math.cos(angle)) * scale]);

export const blocks = {
  // One flower filling a red block.
  'dahlia-all-elbows'() {
    const W = 1000, H = 1000, r = chance('dahlia'), n = noise('dahlia'), paper = '#f6ecdc', ink = '#c9231f', cx = 520, cy = 480;
    const petals = [];
    // From the outside in, so each ring lies over the last. Every petal is ink with a cut line round it.
    const rings = [[430, 20, 150, 60], [368, 20, 150, 58], [300, 18, 140, 54], [238, 16, 126, 49], [178, 14, 110, 42], [122, 11, 90, 34], [74, 8, 66, 25], [36, 5, 44, 18]];
    rings.forEach(([reach, count, long, wide], k) => {
      for (let i = 0; i < count; i++) {
        const a = ((i + (k % 2) / 2) / count) * Math.PI * 2 + r.near(0, 0.07), R = reach * r.between(0.93, 1.09), w = wide * r.between(0.88, 1.12), bend = r.near(0, 14);
        const shape = through([[-long, -w * 0.45], [-long * 0.35, -w], [-w * 0.3, -w * 0.62 + bend], [0, bend], [-w * 0.3, w * 0.62 + bend], [-long * 0.35, w], [-long, w * 0.45]], true, 3);
        petals.push(`<path d="${cut(r, turned(shape, cx + Math.cos(a) * R, cy + Math.sin(a) * R, a), 2.5)}" fill="${ink}" stroke="${paper}" stroke-width="${k > 5 ? 4 : 6}" stroke-linejoin="round"/>`);
        const lines = k > 5 ? 2 : k > 3 ? 3 : 5;
        let own = '';
        for (let j = 0; j < lines; j++) {
          const v = ((j + 0.5) / lines - 0.5) * w * 1.35, [[px, py]] = turned([[-w * 0.38 - Math.abs(v) * 0.35 - r.between(0, 10), v * 0.8 + bend * 0.7]], cx + Math.cos(a) * R, cy + Math.sin(a) * R, a);
          own += sliver(px, py, a + Math.PI - (v / w) * 0.12, long * r.between(0.34, 0.62), r.between(3, 5.5) * (k > 4 ? 0.7 : 1));
        }
        petals.push(fill(own, paper));
      }
    });
    const edge = block(r, W, H, 42), away = (x, y) => Math.hypot(x - cx, y - cy);
    return svg(W, H, [
      ground(W, H, paper), fill(run(edge, true), ink),
      fill(chatter(r, W, H, 27, (x, y) => Math.atan2(y - cy, x - cx) + 0.5 * n(x / 200, y / 200), (x, y) => (inside(edge, x, y) && x > 60 && x < W - 80 && y > 60 && y < H - 80 && away(x, y) > 420 ? 0.8 : 0), [24, 62], [3, 6]), paper),
      petals, salt(r, W, H, paper, 900, (x, y) => inside(edge, x, y)),
    ]);
  },
  // Big hand-shaped leaves in green, fruit from a second block.
  'fig-second-proof'() {
    const W = 900, H = 1200, r = chance('fig3'), n = noise('fig'), paper = '#f3ecdc', green = '#1f4a36', plum = '#7a4a3a';
    const leaves = [], cuts = [];
    const lobes = [[-2.15, 150], [-1.02, 262], [0, 330], [1.02, 262], [2.15, 150]];
    const leaf = (x, y, angle, s) => {
      const pts = [[-20, 0]];
      lobes.forEach(([a, l], i) => {
        const L = l * r.between(0.92, 1.08), w = 0.17, tip = t => [Math.cos(t) * L, Math.sin(t) * L], at = (t, q) => [Math.cos(t) * L * q, Math.sin(t) * L * q];
        if (i) { const t = (lobes[i - 1][0] + a) / 2, d = i === 1 || i === 4 ? 92 : 128; pts.push([Math.cos(t) * d, Math.sin(t) * d]); }
        pts.push(at(a - w * 1.6, 0.6), at(a - w * 1.35, 0.86), tip(a), at(a + w * 1.35, 0.86), at(a + w * 1.6, 0.6));
      });
      const shape = turned(through(pts, true, 4), x, y, angle, s);
      leaves.push(cut(r, shape, 2.5));
      const put = (u, v, dir, long, wide, bend) => { const [[px, py]] = turned([[u, v]], x, y, angle, s); cuts.push(sliver(px, py, angle + dir, long * s, wide * s, bend)); };
      lobes.forEach(([a, l], i) => {
        put(-6, 0, a, l * 0.9, 9, r.near(0, 6));
        for (let q = 0.4; q < 0.88; q += i === 0 || i === 4 ? 0.19 : 0.12) for (const side of [-1, 1]) {
          const u = Math.cos(a) * l * q, v = Math.sin(a) * l * q;
          put(u, v, a + side * 0.75, l * mix(0.3, 0.13, q), 5, side * 4);
          // Thin cuts between the veins, only on the side that catches the light.
          if (side < 0) for (let h = 1; h < 4; h++) put(u + Math.cos(a) * h * 9, v + Math.sin(a) * h * 9, a + side * 0.78, l * mix(0.21, 0.1, q) * r.between(0.6, 1), 2.4);
        }
      });
    };
    const stems = [through([[470, 1200], [452, 980], [500, 760], [462, 520], [500, 300], [470, 120]], false, 10)];
    const twig = (...p) => stems.push(through(p, false, 6));
    twig([486, 830], [400, 800], [330, 830]); twig([497, 735], [590, 700], [640, 720]); twig([465, 540], [390, 520], [340, 470]); twig([478, 420], [560, 390], [600, 330]); twig([470, 130], [462, 90], [440, 60]);
    leaf(330, 830, 2.35, 0.98); leaf(640, 720, 0.62, 0.95); leaf(340, 470, 3.5, 0.92); leaf(600, 330, -0.55, 0.92); leaf(462, 130, -1.75, 0.5);
    const fig = (x, y, a, s) => turned(through([[0, -78], [16, -52], [50, -8], [52, 34], [24, 62], [-22, 62], [-52, 32], [-48, -10], [-16, -52]], true, 4), x, y, a, s);
    const figs = [fig(430, 676, 0.3, 1.05), fig(556, 592, -0.4, 0.92), fig(520, 896, -0.25, 1.12), fig(424, 372, 0.35, 0.78)];
    const figCuts = figs.map(f => { const [x0, y0, x1, y1] = box(f); return Array.from({ length: 6 }, (_, i) => { const x = mix(x0 + 18, x1 - 18, i / 5); return sliver(mix((x0 + x1) / 2, x, 0.45), y0 + 34, Math.PI / 2 - (x - (x0 + x1) / 2) / 130, (y1 - y0) * r.between(0.42, 0.62), 3.2); }).join(''); }).join('');
    return svg(W, H, [
      ground(W, H, paper),
      fill(chatter(r, W, H, 31, (x, y) => 1.35 + 0.9 * n(x / 260, y / 260), (x, y) => (Math.min(x, W - x, y, H - y) < 22 ? 0 : clamp(0.62 - Math.min(x, W - x, y, H - y) / 330)), [22, 74], [1.5, 4]), green, 0.9),
      stems.map((s, i) => line(run(s), paper, i ? 24 : 34)), stems.map((s, i) => line(run(s), green, i ? 11 : 20)),
      leaves.map(d => `<path d="${d}" fill="${green}" stroke="${paper}" stroke-width="9" stroke-linejoin="round"/>`), fill(cuts.join(''), paper),
      figs.map(f => `<path d="${cut(r, f, 2)}" fill="${plum}" stroke="${paper}" stroke-width="8" stroke-linejoin="round"/>`), fill(figCuts, '#e9c6a8'),
      line(specks(r, [0, 0, W, H], 40), green, 3, 0.7), salt(r, W, H, paper, 1000),
    ]);
  },
  // Seed heads against a yellow evening.
  'fennel-by-the-ditch'() {
    const W = 1000, H = 1000, r = chance('fennel'), n = noise('fennel'), paper = '#f7f2df', sun = '#f2cf4a', green = '#4d7a35', deep = '#2c5230';
    const edge = block(r, W, H, 36), within = (x, y, m = 0) => x > 48 + m && x < W - 48 - m && y > 48 + m && y < H - 48 - m, stems = [], rays = [], seeds = [], cuts = [], fern = [];
    const head = (x, y, lean, s, foot) => {
      const stem = through([[foot, 962], [mix(foot, x, 0.35) + 14, mix(962, y, 0.4)], [x - lean * 20, y + 90 * s], [x, y]], false, 8);
      stems.push([run(stem), 13 * s + 4]);
      for (let i = 0; i < 13; i++) {
        const a = -Math.PI / 2 + lean * 0.35 + ((i - 6) / 6) * 1.22, L = 190 * s * (1 - 0.13 * Math.abs((i - 6) / 6)) * r.between(0.92, 1.06), ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L * 0.82;
        rays.push(run(through([[x, y], [x + Math.cos(a) * L * 0.5 + (i - 6) * 1.5, y + Math.sin(a) * L * 0.34], [ex, ey]], false, 3)));
        for (let k = 0; k < 7; k++) { const b = a + ((k - 3) / 3) * 1.25, l = 46 * s * r.between(0.75, 1.1), sx = ex + Math.cos(b) * l, sy = ey + Math.sin(b) * l; rays.push(run([[ex, ey], [sx, sy]])); seeds.push(sliver(sx - Math.cos(b) * 7, sy - Math.sin(b) * 7, b, 21 * s + 6, 10 * s + 3)); }
      }
      for (let t = 6; t < stem.length - 6; t += 1) { const [px, py] = stem[t], a = Math.atan2(stem[t + 1][1] - py, stem[t + 1][0] - px); cuts.push(sliver(px + 2, py, a, 22, 2)); }
    };
    // Feathery leaves: a rib that keeps dividing.
    const frond = (x, y, a, l, depth) => {
      const bend = r.near(0, 0.25), ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
      if (!within(ex, ey, 8)) return;
      fern.push(run(depth ? [[x, y], [x + Math.cos(a + bend) * l * 0.5, y + Math.sin(a + bend) * l * 0.5], [ex, ey]] : [[x, y], [ex, ey]]));
      if (depth) for (const [q, side] of [[0.35, 1], [0.5, -1], [0.68, 1], [0.82, -1], [1, 0.35]]) frond(mix(x, ex, q), mix(y, ey, q), a + side * r.between(0.45, 0.75), l * r.between(0.42, 0.58), depth - 1);
    };
    head(330, 420, -0.25, 1.12, 420); head(690, 330, 0.3, 1.0, 560); head(828, 610, 0.5, 0.62, 640); head(172, 700, -0.45, 0.55, 380);
    frond(425, 800, -2.5, 150, 3); frond(585, 690, -0.6, 150, 3); frond(505, 905, -1.2, 170, 3); frond(640, 880, -0.35, 130, 3); frond(390, 900, -2.9, 140, 3);
    return svg(W, H, [
      ground(W, H, paper), fill(run(edge, true), sun),
      fill(chatter(r, W, H, 32, (x, y) => 0.15 * n(x / 200, y / 90) + 0.06, (x, y) => (within(x, y, 26) ? mix(0.85, 0.25, y / H) : 0), [34, 100], [2.5, 5.5]), paper, 0.95),
      line(fern.join(''), green, 4.5), stems.map(([d, w]) => line(d, deep, w.toFixed(1))), line(rays.join(''), deep, 4), fill(seeds.join(''), deep), fill(cuts.join(''), sun),
      salt(r, W, H, paper, 700, (x, y) => inside(edge, x, y)),
    ]);
  },
  // Nearly all ink. The flowers are what was cut away.
  'moonflower-black-block'() {
    const W = 850, H = 1250, r = chance('moon'), n = noise('moon'), paper = '#f4eee3', ink = '#17161a', blush = '#e7a9a4', edge = block(r, W, H, 34), parts = [];
    const heart = (x, y, a, s) => {
      const shape = turned(through([[0, 0], [-34, -58], [18, -112], [110, -86], [205, 0], [110, 86], [18, 112], [-34, 58]], true, 4), x, y, a, s), own = [];
      const put = (u, v, dir, l, w, b) => { const [[px, py]] = turned([[u, v]], x, y, a, s); own.push(sliver(px, py, a + dir, l * s, w * s, b)); };
      put(0, 0, 0, 178, 7);
      for (let q = 0; q < 6; q++) for (const side of [-1, 1]) {
        put(8 + q * 27, 0, side * mix(1.35, 0.5, q / 5), mix(92, 34, q / 5), 6, side * 3);
        for (let h = 1; h < 4; h++) put(8 + q * 27 + h * 7, side * 8, side * mix(1.28, 0.5, q / 5), mix(74, 26, q / 5) * (side > 0 ? 1 : 0.55) * r.between(0.7, 1), 3);
      }
      return [`<path d="${cut(r, shape, 2.5)}" fill="${ink}" stroke="${paper}" stroke-width="7" stroke-linejoin="round"/>`, fill(own.join(''), paper)];
    };
    const flower = (x, y, a, R, squash) => {
      const rim = Array.from({ length: 40 }, (_, i) => { const t = (i / 40) * Math.PI * 2, k = 1 - 0.075 * Math.abs(Math.sin(t * 2.5)) ** 0.6 + r.near(0, 0.012); return [Math.cos(t) * R * k, Math.sin(t) * R * k * squash]; });
      const own = [], folds = [];
      for (let i = 0; i < 5; i++) {
        const t = (i / 5) * Math.PI * 2, tip = [Math.cos(t) * R * 0.9, Math.sin(t) * R * 0.9 * squash];
        // Two long cuts make each ray of the star; short ones shade the cloth between rays.
        for (const off of [-0.09, 0.09]) folds.push(run([[Math.cos(t + off * 2.4) * R * 0.2, Math.sin(t + off * 2.4) * R * 0.2 * squash], [tip[0] * 0.98, tip[1] * 0.98]].map(p => turned([p], x, y, a)[0])));
        for (let j = 0; j < 9; j++) { const u = t + 0.2 + (j / 8) * 0.86, q = r.between(0.24, 0.32), [[px, py], [qx, qy]] = turned([[Math.cos(u) * R * q, Math.sin(u) * R * q * squash], [Math.cos(u) * R * (q + r.between(0.18, 0.4)), Math.sin(u) * R * (q + 0.3) * squash]], x, y, a); own.push(sliver(px, py, Math.atan2(qy - py, qx - px), Math.hypot(qx - px, qy - py), 3)); }
        for (let j = 0; j < 7; j++) { const u = t + 0.24 + (j / 6) * 0.78, l = R * r.between(0.1, 0.2), [[px, py], [qx, qy]] = turned([[Math.cos(u) * R * 0.88, Math.sin(u) * R * 0.88 * squash], [Math.cos(u) * (R * 0.88 - l), Math.sin(u) * (R * 0.88 - l) * squash]], x, y, a); own.push(sliver(px, py, Math.atan2(qy - py, qx - px), Math.hypot(qx - px, qy - py), 2.4)); }
      }
      return [`<path d="${cut(r, turned(rim, x, y, a), 2)}" fill="${paper}" stroke="${ink}" stroke-width="12" stroke-linejoin="round"/>`, fill(curve(turned(oval(0, 0, R * 0.42, R * 0.42 * squash, 0, 10), x, y, a), true), blush, 0.75), line(folds.join(''), ink, 3.6), fill(own.join(''), ink), fill(curve(turned(oval(0, 0, R * 0.11, R * 0.11 * squash, 0, 8), x, y, a), true), ink), line(run(turned([[-5, 0], [5, 3]], x, y, a)), paper, 6)];
    };
    const bud = (x, y, a, s) => { const shape = turned(through([[0, -9], [60, -13], [128, -30], [172, 0], [128, 30], [60, 13], [0, 9]], true, 4), x, y, a, s); return [`<path d="${cut(r, shape, 2)}" fill="${paper}"/>`, fill([-10, 0, 10].map(v => { const [[px, py]] = turned([[150, v * 0.6]], x, y, a, s); return sliver(px, py, a + Math.PI + v / 90, 96 * s, 4); }).join(''), ink)]; };
    const vine = through([[300, 1225], [360, 1080], [250, 940], [330, 790], [520, 700], [560, 560], [430, 440], [300, 360], [330, 220], [470, 150], [560, 60]], false, 9);
    const twist = through([[330, 1225], [300, 1090], [290, 930], [300, 800], [500, 730], [585, 560], [440, 420], [275, 370], [350, 205], [450, 165], [590, 80]], false, 9);
    parts.push(line(run(vine), paper, 9), line(run(twist), paper, 6), line(run(vine), ink, 2.5));
    parts.push(heart(330, 220, 2.75, 0.86), heart(545, 600, 0.35, 0.96), heart(262, 930, 2.6, 0.92), heart(345, 1070, 0.45, 1.05), heart(480, 145, 0.2, 0.86), heart(300, 372, 3.6, 0.55));
    parts.push(bud(560, 700, 0.95, 0.95), bud(350, 215, -1.95, 0.6), flower(545, 375, -0.35, 196, 0.93), flower(262, 690, 0.3, 172, 0.86), flower(600, 975, 0.15, 150, 0.8));
    const keep = (x, y) => (x > 62 && x < W - 95 && y > 62 && y < H - 80 ? 1 : 0);
    return svg(W, H, [
      ground(W, H, paper), fill(run(edge, true), ink),
      fill(chatter(r, W, H, 46, (x, y) => Math.atan2(y - 420, x - 545) + Math.PI / 2 + 0.4 * n(x / 200, y / 200), (x, y) => keep(x, y) * mix(0.75, 0.25, smooth(100, 900, Math.hypot(x - 545, y - 420))), [16, 40], [1.4, 3.2]), paper),
      parts, salt(r, W, H, paper, 800, (x, y) => inside(edge, x, y)),
    ]);
  },
};
