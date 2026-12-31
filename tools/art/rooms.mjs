// Joaquim Threlfall: rooms at night in pen. Every tone is hatching; the lamps are the paper left alone.
import { box, chance, curve, fill, ground, inside, line, mix, noise, oval, run, smooth, specks, svg, through } from './lib.mjs';

/**
 * `things` lie back to front. Each has an outline `at`, a `tone(x, y)` from 0 (bare paper) to 1 (solid ink) and the slope
 * of its hatching. Lines are cut wherever something nearer covers them, so nothing has to be erased.
 */
function pen({ W, H, seed, paper, ink, washes = [], things, gap = 11, width = 2.1, extra = [] }) {
  const r = chance(seed), wob = noise(seed + 'hand'), hatch = [], edges = [], heavy = [];
  const shapes = things.map(t => ({ angle: 0.8, tone: () => 0, edge: 1, ...t, b: box(t.at) }));
  const covered = (i, x, y) => { for (let k = i + 1; k < shapes.length; k++) { const s = shapes[k]; if (!s.open && x > s.b[0] && x < s.b[2] && y > s.b[1] && y < s.b[3] && inside(s.at, x, y)) return true; } return false; };
  const shake = (x, y, by = 2.4) => [x + wob(x / 50, y / 50) * by, y + wob(y / 50 + 40, x / 50) * by];
  shapes.forEach((s, i) => {
    if (!s.open) [[s.angle, 0.13, 1], [s.angle + 0.5, 0.42, 1], [s.angle - 0.65, 0.7, 1.1]].forEach(([angle, from, wide]) => {
      const g = (s.gap ?? gap) * wide, c = Math.cos(angle), q = Math.sin(angle), corners = [[s.b[0], s.b[1]], [s.b[2], s.b[1]], [s.b[0], s.b[3]], [s.b[2], s.b[3]]];
      const us = corners.map(([x, y]) => x * c + y * q), vs = corners.map(([x, y]) => -x * q + y * c), step = 7;
      for (let v = Math.min(...vs) + g / 2; v < Math.max(...vs); v += g * r.between(0.82, 1.18)) {
        let start = null, last = null;
        const stop = () => {
          if (start && Math.hypot(last[0] - start[0], last[1] - start[1]) > 8) {
            const mid = [(start[0] + last[0]) / 2, (start[1] + last[1]) / 2], far = Math.hypot(last[0] - start[0], last[1] - start[1]) > 150;
            hatch.push(run((far ? [start, mid, last] : [start, last]).map(p => shake(...p))));
          }
          start = null;
        };
        const bias = r.near(0, 0.1);
        for (let u = Math.min(...us); u <= Math.max(...us); u += step) {
          const x = u * c - v * q, y = u * q + v * c;
          const on = x > 0 && x < W && y > 0 && y < H && s.tone(x, y) + bias + 0.1 * wob(x / 30, y / 30) > from && inside(s.at, x, y) && !covered(i, x, y);
          if (on) { start ??= [x, y]; last = [x, y]; } else stop();
        }
        stop();
      }
    });
    if (!s.edge) return;
    const pts = s.open ? s.at : [...s.at, s.at[0]], out = s.edge > 1 ? heavy : edges;
    let piece = [];
    const flush = () => { if (piece.length > 1) out.push(run(piece)); piece = []; };
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 16));
      for (let j = k === 1 ? 0 : 1; j <= n; j++) {
        const x = mix(ax, bx, j / n), y = mix(ay, by, j / n);
        if (covered(i, x, y)) flush(); else piece.push(shake(x, y, 3.4));
      }
    }
    flush();
  });
  return svg(W, H, [
    ground(W, H, paper), washes,
    line(specks(r, [0, 0, W, H], 260), ink, 2, 0.13),
    line(hatch.join(''), ink, width), line(edges.join(''), ink, width * 1.5), line(heavy.join(''), ink, width * 2.6),
    // A second, looser pass over the outlines, the way a pen goes back over a line it liked.
    line(edges.filter(() => r.yes(0.45)).join(''), ink, width * 0.8, 0.7, ` transform="translate(${r.between(2, 4).toFixed(1)} ${r.between(-3, -1).toFixed(1)})"`),
    extra,
  ]);
}
const quad = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const arc = (cx, cy, rx, ry, from, to, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const a = mix(from, to, i / n); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });

export const rooms = {
  // A pendant lamp, a round table, one chair pushed back.
  'kitchen-twenty-past-two'() {
    const W = 900, H = 1200, lx = 470, ly = 415;
    const dark = (lo, hi, reach = 520) => (x, y) => mix(lo, hi, smooth(90, reach, Math.hypot(x - lx, (y - ly - 190) * 0.85)));
    const chair = (x, y, s, f) => [
      { at: quad(x, y, 12 * s, 330 * s), tone: () => 0.75 }, { at: quad(x + f * 128 * s, y, 12 * s, 330 * s), tone: () => 0.75 },
      ...[24, 66, 108].map(t => ({ at: quad(Math.min(x, x + f * 128 * s) + 4, y + t * s, 128 * s, 15 * s), tone: () => 0.3 })),
      { at: [[x + 6, y + 172 * s], [x + f * 134 * s, y + 172 * s], [x + f * 112 * s, y + 206 * s], [x - f * 22 * s, y + 206 * s]], tone: () => 0.2 },
      { at: quad(x - f * 20 * s, y + 206 * s, 11 * s, 158 * s), tone: () => 0.8 }, { at: quad(x + f * 104 * s, y + 206 * s, 11 * s, 158 * s), tone: () => 0.8 },
    ];
    return pen({
      W, H, seed: 'kitchen', paper: '#f4efe4', ink: '#1c1b1f', gap: 12,
      washes: [fill(curve([[330, 430], [610, 430], [790, 700], [700, 860], [240, 860], [150, 700]], true), '#f3d988', 0.42), fill(curve(oval(470, 740, 230, 60, 0, 10), true), '#f0cd6a', 0.4)],
      things: [
        { at: quad(0, 0, W, 860), tone: dark(0, 0.86), angle: 1.15, edge: 0 },
        { at: [[0, 860], [W, 860], [W, H], [0, H]], tone: dark(0.1, 0.8, 560), angle: 0.06, edge: 1 },
        ...[[-160, 130], [120, 290], [330, 420], [560, 540], [800, 660], [1090, 810]].map(([b, t]) => ({ at: [[t, 860], [b, H]], open: true })),
        // The window, with the moon in it.
        { at: quad(76, 170, 224, 330), tone: () => 0.05, edge: 2 }, { at: quad(94, 188, 88, 140), tone: () => 0.95, angle: 0.3 }, { at: quad(194, 188, 88, 140), tone: () => 0.95, angle: 0.3 },
        { at: quad(94, 342, 88, 140), tone: () => 0.95, angle: 0.3 }, { at: quad(194, 342, 88, 140), tone: () => 0.95, angle: 0.3 }, { at: oval(238, 248, 25) }, { at: quad(60, 500, 256, 18), tone: () => 0.35 },
        { at: [[116, 500], [160, 500], [153, 448], [123, 448]], tone: () => 0.4 }, { at: through([[136, 448], [100, 400], [112, 350], [134, 410], [158, 338], [166, 402], [142, 448]], true, 5), tone: () => 0.6 },
        // The shelf.
        { at: quad(640, 330, 210, 14), tone: () => 0.5 }, { at: quad(664, 262, 38, 68), tone: () => 0.45 }, { at: quad(712, 282, 46, 48), tone: () => 0.15 }, { at: oval(790, 300, 28, 30), tone: () => 0.6 },
        // The table, its cloth and what is left on it.
        { at: [[452, 800], [488, 800], [500, 1050], [440, 1050]], tone: () => 0.7 }, { at: [[330, 1078], [440, 1022], [500, 1022], [610, 1078], [596, 1090], [470, 1050], [344, 1090]], tone: () => 0.7 },
        { at: [...arc(470, 748, 246, 66, Math.PI, 0), ...through([[716, 748], [722, 836], [676, 812], [640, 868], [580, 838], [520, 890], [452, 850], [390, 886], [330, 838], [276, 864], [240, 806], [222, 832], [224, 748]], false, 5)], tone: (x, y) => 0.16 + (y - 780) / 260 + 0.25 * Math.sin(x / 17) },
        { at: oval(470, 748, 246, 66), tone: (x, y) => (y > 790 ? 0.16 : 0) },
        { at: oval(560, 762, 52, 14), tone: () => 0.16 }, { at: [[532, 724], [588, 724], [580, 764], [540, 764]], tone: x => (x > 562 ? 0.55 : 0) }, { at: oval(560, 724, 28, 8), tone: () => 0.8 }, { at: through([[587, 732], [608, 734], [604, 752], [583, 754]], false, 5), open: true },
        { at: [[370, 744], [436, 726], [462, 756], [392, 776]] }, { at: [[388, 748], [430, 737]], open: true }, { at: [[394, 758], [440, 746]], open: true },
        ...chair(716, 700, 1.12, 1), ...chair(196, 742, 1.02, -1),
        // The lamp.
        { at: [[lx, 0], [lx, 300]], open: true }, { at: [[lx - 14, 296], [lx + 14, 296], [lx + 20, 330], [lx - 20, 330]], tone: () => 0.9 },
        { at: [[lx - 34, 330], [lx + 34, 330], [lx + 118, 420], [lx - 118, 420]], tone: (x, y) => 0.35 + (x - lx) / 260, angle: 1.35, edge: 2 }, { at: oval(lx, 420, 118, 17) }, { at: oval(lx, 428, 24, 20) },
      ],
    });
  },
  // An armchair, a reading lamp and a book left open.
  'the-lamp-stays-on'() {
    const W = 900, H = 1245, lx = 640, ly = 380, away = (x, y) => smooth(60, 560, Math.hypot(x - lx, (y - ly - 130) * 0.8));
    return pen({
      W, H, seed: 'lampon', paper: '#f5efe2', ink: '#211f22', gap: 15, width: 2.8,
      washes: [fill(curve([[545, 400], [735, 400], [880, 700], [840, 960], [330, 960], [330, 640]], true), '#f0c95f', 0.5), fill(curve(oval(lx, 345, 104, 74, 0, 9), true), '#eab93f', 0.6)],
      things: [
        { at: quad(0, 0, W, 930), tone: (x, y) => mix(0, 0.92, away(x, y)), angle: 1.2, edge: 0 },
        { at: quad(0, 930, W, 315), tone: (x, y) => mix(0.14, 0.75, away(x, y)), angle: 0.03 },
        { at: quad(120, 170, 200, 250), tone: () => 0.05, edge: 2 }, { at: quad(148, 198, 144, 194), tone: (x, y) => (y > 320 + 26 * Math.sin(x / 30) ? 0.85 : 0.2), angle: 0.1 },
        { at: through([[60, 1080], [300, 1026], [620, 1024], [850, 1078], [800, 1170], [460, 1196], [110, 1166]], true, 6), tone: (x, y) => 0.22 + 0.3 * Math.sin(Math.hypot(x - 450, (y - 1108) * 3.2) / 24), angle: 0 },
        // The chair: back, wings, seat, arms, feet.
        { at: quad(210, 1010, 30, 90), tone: () => 0.9 }, { at: quad(560, 1010, 30, 90), tone: () => 0.9 },
        { at: through([[200, 900], [186, 600], [230, 470], [400, 436], [556, 478], [604, 600], [592, 900]], true, 7), tone: (x, y) => 0.5 - (x - 200) / 900 + (y - 700) / 1100, angle: 0.95, edge: 2 },
        ...[[320, 590], [400, 570], [480, 592], [360, 670], [442, 672]].map(([x, y]) => ({ at: oval(x, y, 8, 8, 0, 8), tone: () => 0.9 })),
        { at: through([[232, 800], [400, 776], [566, 800], [580, 880], [400, 900], [220, 880]], true, 6), tone: (x, y) => 0.12 + (x < 330 ? 0.25 : 0), angle: 0.4 },
        { at: quad(214, 876, 372, 146), tone: x => 0.62 - (x - 200) / 900, angle: 1.4, edge: 2 },
        { at: through([[140, 1016], [130, 800], [150, 716], [208, 706], [250, 750], [252, 1016]], true, 7), tone: x => 0.75 - (x - 140) / 260, angle: 1.35, edge: 2 },
        { at: through([[540, 1016], [542, 750], [590, 706], [646, 718], [664, 800], [656, 1016]], true, 7), tone: x => 0.12 + (x - 540) / 420, angle: 1.35, edge: 2 },
        // The blanket over the arm, and the book.
        { at: [[528, 726], [600, 700], [668, 724], [680, 900], [656, 912], [632, 896], [604, 914], [574, 898], [540, 908]], tone: (x, y) => (Math.floor((y - 700) / 34) % 2 ? 0.55 : 0), angle: 0.1 },
        { at: [[330, 826], [402, 812], [414, 846], [338, 862]] }, { at: [[402, 812], [478, 822], [482, 858], [414, 846]] }, ...[[344, 834], [346, 843], [414, 826], [418, 835]].map(([x, y]) => ({ at: [[x, y], [x + 50, y + (x > 400 ? 7 : -9)]], open: true })),
        // The lamp.
        { at: quad(lx - 6 + 110, 424, 12, 640), tone: () => 0.9 }, { at: oval(lx + 110, 1066, 62, 14), tone: () => 0.85 },
        { at: through([[lx + 110, 430], [lx + 108, 250], [lx + 60, 214], [lx + 2, 268]], false, 6), open: true, edge: 2 },
        { at: [[lx - 48, 270], [lx + 48, 270], [lx + 104, 408], [lx - 104, 408]], tone: (x, y) => (x > lx + 50 ? 0.3 : 0.04), angle: 1.3, edge: 2 }, { at: oval(lx, 408, 104, 15) },
      ],
    });
  },
  // Four flights seen from the side, one bulb.
  'stairwell-with-no-one-on-it'() {
    const W = 600, H = 1500, bx = 178, by = 812, away = (x, y) => smooth(70, 640, Math.hypot(x - bx, y - by));
    // One flight: a sawtooth slab, a handrail with thin uprights, and a post at each end.
    const flight = (x0, y0, x1, y1, steps = 9) => {
      const top = [[x0, y0]], w = (x1 - x0) / steps, h = (y1 - y0) / steps, low = Math.sign(w);
      for (let i = 0; i < steps; i++) top.push([x0 + w * i, y0 + h * (i + 1)], [x0 + w * (i + 1), y0 + h * (i + 1)]);
      return [
        { at: [...top, [x1 - low * 30, y1 + 36], [x0, y0 + 60]], tone: (x, y) => mix(0.2, 0.98, away(x, y)), angle: 1.5, gap: 9, edge: 2 },
        ...Array.from({ length: steps - 1 }, (_, i) => ({ at: [[x0 + w * (i + 1.5), y0 + h * (i + 2)], [x0 + w * (i + 1.5), y0 + h * (i + 1.5) - 78]], open: true })),
        { at: [[x0 + w * 0.5, y0 + h * 0.5 - 78], [x1 - w * 0.2, y1 - 82]], open: true, edge: 2 },
        ...[[x0 + w * 0.5, y0 + h], [x1 - w * 0.2, y1]].map(([x, y]) => ({ at: [[x - 6, y - 102], [x + 6, y - 102], [x + 6, y], [x - 6, y]], tone: () => 0.9 })),
      ];
    };
    const landing = (x, y, w) => ({ at: quad(x, y, w, 34), tone: (a, b) => mix(0.3, 0.95, away(a, b)), angle: 0.2, gap: 9, edge: 2 });
    return pen({
      W, H, seed: 'stairs', paper: '#efece6', ink: '#17181d', gap: 11.5,
      washes: [fill(curve([[60, 640], [250, 660], [420, 800], [290, 930], [70, 1040], [-20, 820]], true), '#f0d79a', 0.35)],
      things: [
        { at: quad(-20, -20, W + 40, H), tone: (x, y) => mix(-0.05, 0.92, away(x, y)), angle: 1.05, edge: 0 },
        // The skylight, with rain on it.
        { at: [[60, -10], [300, -10], [270, 96], [90, 96]], tone: () => 0.3, angle: 1.2, edge: 2 }, { at: [[180, -10], [180, 96]], open: true },
        // Far flights first, near flights over them.
        ...flight(504, 822, 96, 1114), ...flight(504, 238, 96, 530),
        landing(-10, 1114, 108), landing(-10, 530, 108), landing(502, 822, 110), landing(502, 238, 110),
        ...flight(96, 530, 504, 822), ...flight(96, 1114, 520, 1424),
        { at: quad(-20, 1424, W + 40, 90), tone: () => 0.62, angle: 0.08, edge: 2 },
        // Boots and an umbrella, left at the bottom.
        { at: through([[42, 1258], [58, 1262], [84, 1400], [70, 1404], [44, 1392]], true, 4), tone: () => 0.85, angle: 1.4 }, { at: through([[50, 1260], [40, 1236], [22, 1238], [24, 1256]], false, 5), open: true, edge: 2 }, { at: [[76, 1402], [82, 1424]], open: true, edge: 2 },
        ...[118, 172].map(x => ({ at: through([[x, 1340], [x + 32, 1338], [x + 32, 1388], [x + 62, 1404], [x + 60, 1426], [x, 1426]], true, 5), tone: a => 0.35 + (a - x) / 90, angle: 1.3, edge: 2 })),
        { at: [[bx, 648], [bx, by - 34]], open: true }, { at: quad(bx - 9, by - 40, 18, 24), tone: () => 0.95 }, { at: oval(bx, by + 6, 22, 26), edge: 2 },
        ...Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2 + 0.2, far = i % 2 ? 62 : 76; return { at: [[bx + Math.cos(a) * 44, by + 6 + Math.sin(a) * 44], [bx + Math.cos(a) * far, by + 6 + Math.sin(a) * far]], open: true }; }),
      ],
    });
  },
  // White ink on blue paper, so the pen draws light and not shadow.
  'bath-blue-paper'() {
    const W = 1200, H = 849, wx = 850, wy = 220, light = (x, y) => 1 - smooth(60, 760, Math.hypot(x - wx, y - wy));
    const tiles = [];
    for (let y = 470; y < 640; y += 56) for (let x = (y / 56) % 2 < 1 ? -40 : 10; x < W; x += 100) tiles.push({ at: quad(x, y, 100, 56), tone: (a, b) => light(a, b) * 0.6 - 0.04, angle: 0.5 + (x % 3) / 5 });
    const leaf = (x, y, a, l) => ({ at: through([[x, y], [x + Math.cos(a - 0.35) * l * 0.55, y + Math.sin(a - 0.35) * l * 0.55], [x + Math.cos(a) * l, y + Math.sin(a) * l], [x + Math.cos(a + 0.35) * l * 0.55, y + Math.sin(a + 0.35) * l * 0.55]], true, 4), tone: () => 0.62, angle: a });
    return pen({
      W, H, seed: 'bath', paper: '#23477a', ink: '#eef2f0', gap: 12, width: 2,
      washes: [fill(run([[0, 646], [380, 640], [810, 650], [1200, 641], [1200, 849], [0, 849]], true), '#1a3763', 0.55), fill(curve(oval(500, 752, 330, 30, 0, 12), true), '#122a4f', 0.6), fill(curve(oval(880, 250, 270, 240, 0.2, 12), true), '#4a76a8', 0.38)],
      things: [
        { at: quad(-10, -10, W + 20, 480), tone: (x, y) => light(x, y) * 0.44, angle: 1.2, edge: 0 }, ...tiles,
        { at: quad(-10, 640, W + 20, 230), tone: (x, y) => (1 - smooth(40, 420, Math.hypot(x - 880, (y - 720) * 2.4))) * 0.42, angle: 0.02 },
        // The window: a bright moon, a few stars, a hill.
        { at: quad(716, 66, 280, 340), tone: () => 0.5, angle: 1.5, edge: 2 }, { at: quad(738, 88, 112, 296), tone: () => 0 }, { at: quad(862, 88, 112, 296), tone: () => 0 }, { at: oval(918, 168, 34), tone: () => 1 },
        ...[[764, 130], [806, 188], [782, 250], [884, 262], [946, 240], [828, 112]].map(([x, y]) => ({ at: oval(x, y, 3.5, 3.5, 0, 6), tone: () => 1 })),
        { at: [[738, 330], [790, 306], [850, 322], [850, 384], [738, 384]], tone: () => 0.35, angle: 0.3 }, { at: [[862, 324], [920, 340], [974, 316], [974, 384], [862, 384]], tone: () => 0.35, angle: 0.3 },
        { at: quad(700, 406, 312, 18), tone: () => 0.75, angle: 0 },
        // The bath.
        { at: through([[250, 688], [226, 742], [262, 750], [292, 700]], true, 5), tone: () => 0.5 }, { at: through([[700, 700], [716, 750], [756, 742], [742, 688]], true, 5), tone: () => 0.5 },
        { at: through([[168, 480], [186, 610], [256, 706], [420, 728], [590, 728], [738, 704], [806, 600], [826, 480]], true, 7), tone: (x, y) => 0.1 + 0.62 * smooth(300, 840, x) - 0.5 * smooth(560, 720, y), angle: 1.25, edge: 2 },
        { at: oval(497, 480, 350, 48), tone: () => 0.95, angle: 0.05, edge: 2 }, { at: oval(497, 484, 318, 34), tone: () => 0 }, { at: oval(497, 496, 290, 21), tone: (x, y) => 0.24 + 0.25 * Math.sin(x / 26 + y / 5), angle: 0 },
        // The tap and the plant.
        { at: [[214, 470], [214, 340], [232, 340], [232, 470]], tone: () => 0.7 }, { at: through([[222, 344], [226, 300], [276, 292], [292, 330], [292, 356]], false, 6), open: true, edge: 2 }, { at: quad(196, 380, 54, 12), tone: () => 0.9 },
        { at: [[1010, 700], [1130, 700], [1114, 800], [1026, 800]], tone: x => 0.8 - (x - 1010) / 200, angle: 1.4, edge: 2 },
        ...[[-2.4, 250], [-2.0, 330], [-1.72, 270], [-1.45, 350], [-1.1, 290], [-0.75, 220], [-2.75, 180]].map(([a, l]) => leaf(1070, 702, a, l)),
        // The stool, a towel and a candle.
        { at: quad(46, 640, 110, 16), tone: () => 0.6 }, { at: quad(58, 656, 10, 120), tone: () => 0.7 }, { at: quad(134, 656, 10, 120), tone: () => 0.7 }, { at: quad(86, 596, 26, 44), tone: () => 0.5 }, { at: through([[99, 594], [90, 574], [99, 550], [108, 574]], true, 4), tone: () => 1 },
        // Steam.
        ...[[400, 440, 1], [470, 430, -1], [560, 436, 1]].map(([x, y, f]) => ({ at: through([[x, y], [x + 22 * f, y - 60], [x - 16 * f, y - 120], [x + 14 * f, y - 190], [x - 6 * f, y - 240]], false, 7), open: true })),
      ],
    });
  },
};
