// Eirlys Nakamba: landscapes in torn, washed paper. The white line on every ridge is the core of the sheet showing.
import { chance, curve, fill, ground, line, mix, noise, oval, run, smooth, specks, svg } from './lib.mjs';

/** Sheets laid from the sky down. Each `ridge(x)` gives the height of the tear. */
function pile(W, H, seed, sky) {
  const r = chance(seed), n = noise(seed), parts = [ground(W, H, sky)];
  let k = 0;
  /** Broad, watery bands across a sheet, following its own ridge as they go down. */
  const wash = (ridge, color, light, dark, deep = H) => {
    const out = ['', ''];
    for (let i = 0; i < 9; i++) {
      const drop = r.between(18, 90) + i * r.between(16, 34); if (drop > deep) break;
      const x0 = r.between(-W * 0.2, W * 0.6), l = r.between(W * 0.3, W * 0.85), thick = r.between(9, 19), up = [], down = [];
      for (let j = 0; j <= 6; j++) { const x = x0 + (l * j) / 6, y = ridge(x) + drop + n(x / 130, i + k * 3) * 14, t = thick * Math.sin((Math.PI * (j + 0.15)) / 6.3) ** 0.6; up.push([x, y - t]); down.unshift([x, y + t]); }
      out[i % 2] += curve([...up, ...down], true);
    }
    return [fill(out[0], light, 0.17), fill(out[1], dark, 0.13)];
  };
  const tear = (ridge, color, { core = 13, rough = 1, light = '#ffffff', dark = '#1b1a22', deep, edge = '#f7f2e8', left = -10, right = W + 10 } = {}) => {
    k++;
    const step = 11, top = [], white = [];
    for (let x = left; x <= right; x += step) {
      const y = ridge(x) + (n(x / 26, k * 7) * 7 + n(x / 9, k * 7 + 3) * 4) * rough;
      top.push([x, y + r.near(0, 1.5)]);
      // The core shows wide where the paper was pulled towards you, and hardly at all where it was pushed away.
      white.push([x + r.near(0, 3), y - Math.max(1.5, core * (0.62 + 0.95 * n(x / 95, k * 5 + 1) + 0.35 * n(x / 14, k * 5)))]);
    }
    const floor = [[right, H + 10], [left, H + 10]], shape = d => run([...d, ...floor], true);
    parts.push(
      `<path d="${shape(white)}" fill="#191522" opacity=".09" transform="translate(-3 -7)"/><path d="${shape(white)}" fill="#191522" opacity=".13" transform="translate(-1 -3)"/>`,
      fill(shape(white), edge), fill(shape(top), color), wash(ridge, color, light, dark, deep),
      line(specks(r, [0, 0, W, H], 330, (x, y) => y > ridge(x) + 12 && y < ridge(x) + 300), dark, 1.7, 0.2),
      line(Array.from({ length: 22 }, () => { const x = r.between(0, W), y = ridge(x) + r.between(16, 220), a = r.between(0, 6.28); return `M${Math.round(x)} ${Math.round(y)}q${Math.round(Math.cos(a) * 9 + r.near(0, 7))} ${Math.round(Math.sin(a) * 9 + r.near(0, 7))} ${Math.round(Math.cos(a) * 20)} ${Math.round(Math.sin(a) * 20)}`; }).join(''), light, 1.2, 0.4),
    );
  };
  /** A loose torn piece: a sun, a tree, a pond. */
  const scrap = (points, color, { core = 6, edge = '#f7f2e8', grain = '#1b1a22' } = {}) => {
    k++;
    const [cx, cy] = points.reduce(([a, b], p) => [a + p[0] / points.length, b + p[1] / points.length], [0, 0]), dense = [];
    points.forEach((p, i) => { const q = points[(i + 1) % points.length], m = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 13)); for (let j = 0; j < m; j++) dense.push([mix(p[0], q[0], j / m) + r.near(0, 2.4), mix(p[1], q[1], j / m) + r.near(0, 2.4)]); });
    const grow = dense.map(([x, y], i) => { const d = Math.hypot(x - cx, y - cy) || 1, g = Math.max(1, core * (0.8 + 1.1 * n(i / 6, k * 3))); return [x + ((x - cx) / d) * g, y + ((y - cy) / d) * g]; });
    parts.push(`<path d="${run(grow, true)}" fill="#191522" opacity=".13" transform="translate(2 4)"/>`, fill(run(grow, true), edge), fill(run(dense, true), color));
    const xs = dense.map(p => p[0]), ys = dense.map(p => p[1]);
    parts.push(line(specks(r, [Math.min(...xs) + 6, Math.min(...ys) + 6, Math.max(...xs) - 6, Math.max(...ys) - 6], 40), grain, 1.6, 0.16));
  };
  const air = (bands, opacity = 0.3) => bands.forEach(([y, h, color]) => parts.push(line(curve(Array.from({ length: 8 }, (_, i) => [(W * i) / 7 + (i ? 10 : -20), y + n(i / 2, y) * 22])), color, h, opacity)));
  return { r, n, parts, tear, scrap, air, done: () => svg(W, H, parts) };
}

export const torn = {
  'seven-hills-then-rain'() {
    const W = 1400, H = 700, p = pile(W, H, 'seven', '#d5dee4'), { n, r } = p;
    p.air([[70, 60, '#eef1f0'], [130, 46, '#b9c8d3'], [30, 40, '#aebfcc'], [190, 34, '#f3f0ea']], 0.45);
    const colors = ['#b7c7d3', '#9db3c4', '#839db3', '#6a87a1', '#52708d', '#3b5876', '#263f5b'];
    colors.forEach((c, i) => p.tear(x => 205 + i * 66 + n(x / (330 - i * 14) + i * 9, i) * (62 + i * 6) + n(x / 110, i + 20) * 13 + 40 * Math.sin(x / 330 + i * 2.2), c, { core: 9 + i, dark: '#10233a', deep: 150 }));
    // The rain arrives from the right, as scratches in the finished sheet.
    let rain = ''; for (let i = 0; i < 250; i++) { const x = r.between(620, 1460), y = r.between(-20, 660), l = r.between(24, 84); if (r.yes(smooth(620, 1250, x))) rain += `M${Math.round(x)} ${Math.round(y)}l${Math.round(-l * 0.26)} ${Math.round(l)}`; }
    p.parts.push(line(rain, '#f4f3ee', 1.8, 0.62));
    return p.done();
  },
  'first-light-over-the-quarry'() {
    const W = 900, H = 1200, p = pile(W, H, 'quarry', '#f8dcb4'), { n } = p;
    p.air([[60, 90, '#f3b98f'], [160, 80, '#f7cf9f'], [280, 90, '#fbe7c2'], [400, 80, '#fbe3b0'], [500, 60, '#f6c79a']], 0.5);
    p.scrap(oval(585, 420, 118, 116, 0, 26), '#f3a13f', { core: 8, grain: '#7a3512' });
    p.tear(x => 470 + n(x / 260, 1) * 40 + 26 * Math.sin(x / 190), '#eda58c', { core: 11, dark: '#7b2f33' });
    p.tear(x => 560 + n(x / 210, 2) * 46 - x * 0.05, '#d97f73', { core: 12, dark: '#5d1f2e' });
    // The quarry: ledges cut in steps, not slopes.
    const ledge = (edges, y0) => x => { let y = y0; for (const [at, drop] of edges) y += drop * smooth(at - 9, at + 9, x); return y + n(x / 120, y0) * 9; };
    p.tear(ledge([[120, 66], [270, 74], [430, 92], [640, -50], [790, -76]], 580), '#b65c63', { core: 13, dark: '#43152a' });
    p.tear(ledge([[90, 70], [230, 84], [390, 70], [700, -84], [830, -60]], 712), '#8c4459', { core: 13, dark: '#2f0f24' });
    p.scrap([[402, 916], [470, 896], [600, 892], [690, 912], [660, 942], [520, 952], [420, 942]], '#f6c27e', { core: 4, grain: '#7a3512' });
    p.tear(ledge([[60, 62], [180, 70], [330, 60], [760, -60], [860, -50]], 860), '#5c3350', { core: 14, dark: '#1c0a1c' });
    p.tear(x => 1100 + n(x / 170, 6) * 40 + 0.00028 * (x - 450) ** 2 * -1, '#3a2340', { core: 14, dark: '#120713' });
    return p.done();
  },
  'green-lane-in-march'() {
    const W = 848, H = 1200, p = pile(W, H, 'lane', '#dcebe6'), { n, r } = p;
    p.air([[50, 70, '#c3dde0'], [140, 60, '#f4f3e4'], [230, 60, '#cfe4e2'], [310, 50, '#f7f1d9']], 0.55);
    p.tear(x => 372 + n(x / 230, 1) * 48, '#a9c9b4', { core: 9, dark: '#24493c' });
    p.tear(x => 452 + n(x / 200, 2) * 40 + x * 0.05, '#86b56f', { core: 11, dark: '#1f4a2b' });
    p.tear(x => 560 + n(x / 260, 3) * 44 - x * 0.09, '#b9cf5e', { core: 12, dark: '#4c6420' });
    const tree = (x, y, s, c) => { p.scrap([[x - 5 * s, y], [x - 4 * s, y - 58 * s], [x + 4 * s, y - 58 * s], [x + 6 * s, y]], '#5b4632', { core: 2 }); p.scrap(oval(x, y - 92 * s, 44 * s, 50 * s, 0, 12).map(([a, b]) => [a + r.near(0, 9 * s), b + r.near(0, 9 * s)]), c, { core: 5 }); };
    tree(120, 580, 0.9, '#4f8a4a'); tree(196, 584, 0.62, '#6fa552'); tree(720, 512, 0.7, '#3f7747');
    p.tear(x => 690 + n(x / 240, 4) * 36 + x * 0.06, '#5f9f4d', { core: 13, dark: '#153d22' });
    // The lane is one long scrap that narrows as it climbs.
    const mid = t => 560 - 250 * Math.sin(t * 3.5) * (1 - t * 0.25) - 120 * t, wide = t => mix(165, 9, t ** 0.62), y = t => mix(1230, 604, t ** 0.8), side = s => Array.from({ length: 22 }, (_, i) => { const t = i / 21; return [mid(t) + s * wide(t), y(t)]; });
    p.scrap([...side(-1), ...side(1).reverse()], '#f0e4c4', { core: 7, grain: '#6b5630' });
    // A grass strip down its middle, and hedges on both banks.
    p.scrap([...Array.from({ length: 14 }, (_, i) => { const t = i / 20; return [mid(t) - wide(t) * 0.13, y(t)]; }), ...Array.from({ length: 14 }, (_, i) => { const t = (13 - i) / 20; return [mid(t) + wide(t) * 0.13, y(t)]; })], '#9fbe5a', { core: 2 });
    for (let i = 17; i > 1; i--) for (const s of [-1, 1]) { const t = i / 19, g = mix(62, 11, t ** 0.7), x = mid(t) + s * (wide(t) + g * 0.95); p.scrap(oval(x, y(t) - g * 0.42, g * r.between(0.95, 1.2), g * r.between(0.62, 0.85), 0, 9), r.pick(['#2f6b3f', '#3f7f45', '#5a9148']), { core: mix(6, 2, t) }); }
    for (let i = 0; i < 9; i++) { const t = r.between(0.08, 0.6), s = r.yes(0.5) ? 1 : -1, x = mid(t) + s * wide(t) * 0.97, q = mix(11, 4, t); p.scrap(oval(x, y(t) + r.near(0, 14), q, q, 0, 6), r.pick(['#f2cf3f', '#fbf7e8']), { core: 1.5 }); }
    return p.done();
  },
  'moor-with-the-lights-out'() {
    const W = 1000, H = 1000, p = pile(W, H, 'moor', '#23232b'), { n, r } = p;
    p.air([[60, 80, '#17171d'], [170, 70, '#33333e'], [270, 64, '#1c1c24'], [360, 60, '#3d3b44']], 0.55);
    p.scrap(oval(300, 232, 66, 66, 0, 18), '#c9c2b2', { core: 6, edge: '#efe9db' });
    const dim = { edge: '#a79f92', light: '#c9b9a4', dark: '#000000' };
    p.tear(x => 430 + n(x / 280, 1) * 60 - x * 0.04, '#4a4650', { core: 9, ...dim });
    p.tear(x => 510 + n(x / 230, 2) * 56 + x * 0.05, '#4b3c36', { core: 10, ...dim });
    p.tear(x => 610 + n(x / 300, 3) * 50, '#5e4331', { core: 11, ...dim });
    // One house. Its window is the only warm paper in the picture.
    p.scrap([[660, 640], [660, 548], [712, 506], [768, 548], [768, 642]], '#15141a', { core: 3, edge: '#8c8479' }); p.scrap([[690, 594], [690, 566], [714, 566], [714, 594]], '#f2b83d', { core: 1.5, edge: '#f8e2a4' });
    p.tear(x => 676 + n(x / 210, 4) * 44 - x * 0.03, '#38291f', { core: 12, ...dim });
    p.scrap([[120, 838], [250, 812], [430, 818], [520, 842], [410, 866], [210, 868]], '#8e8a8c', { core: 4, edge: '#cfc8ba' });
    p.tear(x => 846 + n(x / 190, 5) * 40 + 0.00016 * (x - 330) ** 2 * -1 + 26, '#201a18', { core: 13, ...dim });
    let grass = ''; for (let i = 0; i < 210; i++) { const x = r.between(-10, W), y = 1005 - r.between(0, 90) * r.next(), l = r.between(26, 88); grass += `M${Math.round(x)} ${Math.round(y)}q${Math.round(r.between(2, 9))} ${Math.round(-l * 0.6)} ${Math.round(r.between(8, 34))} ${Math.round(-l)}`; }
    p.parts.push(line(grass, '#0f0d0e', 3), line(grass.split('M').filter((_, i) => i % 5 === 1).map(d => 'M' + d).join(''), '#8a6b4c', 1.8, 0.8));
    return p.done();
  },
};
