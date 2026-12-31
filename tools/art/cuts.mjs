// Pilar Dhaliwal: painted paper cut with big scissors. Straight-ish snips, small shadows, nothing drawn on top.
import { box, chance, fill, ground, inside, line, mix, oval, run, specks, svg, through } from './lib.mjs';

/** Scissors turn in short straight snips, so a curve comes out as a run of flats. */
function snip(r, points, rough = 3.5) {
  const out = [], n = points.length;
  let skipped = true;
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[(i + n - 1) % n], [bx, by] = points[(i + 1) % n], turn = Math.atan2((x - ax) * (by - y) - (y - ay) * (bx - x), (x - ax) * (bx - x) + (y - ay) * (by - y));
    // Real corners always stay; along a curve some points are passed over.
    skipped = !skipped && n > 14 && Math.abs(turn) < 0.7 && r.yes(0.35);
    if (!skipped) out.push([r.near(x, rough), r.near(y, rough)]);
  });
  return out;
}
/** A table that sheets are laid on, one after another. */
function table(W, H, seed, color) {
  const r = chance(seed), parts = [ground(W, H, color)];
  let clips = 0;
  // Brushed color: broad streaks a shade away from the sheet, plus a little grain.
  const paint = (shape, light, dark, slope = 0) => {
    const [x0, y0, x1, y1] = shape ? box(shape) : [0, 0, W, H], id = `c${++clips}`, gap = 15, d = ['', ''], c = Math.cos(slope), s = Math.sin(slope), R = Math.hypot(x1 - x0, y1 - y0) / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    for (let v = -R; v < R; v += gap) { const u0 = r.between(-R, R * 0.4), l = r.between(R * 0.3, R * 1.2); d[r.yes(0.5) ? 1 : 0] += run([[mx + u0 * c - v * s, my + u0 * s + v * c], [mx + (u0 + l / 2) * c - (v + r.near(0, 6)) * s, my + (u0 + l / 2) * s + v * c], [mx + (u0 + l) * c - v * s, my + (u0 + l) * s + v * c]]); }
    const area = (x1 - x0) * (y1 - y0), marks = [line(d[0], light, 10, 0.15), line(d[1], dark, 9, 0.055), line(specks(r, [x0, y0, x1, y1], Math.min(260, area / 1500)), dark, 2.2, 0.28)];
    return shape ? [`<clipPath id="${id}"><path d="${run(shape, true)}"/></clipPath><g clip-path="url(#${id})">`, marks, '</g>'] : marks;
  };
  parts.push(paint(null, '#ffffff', '#000000', 0.05));
  const sheet = (points, color, { by, plain, lift = 6, slope } = {}) => {
    const s = snip(r, points, by), d = run(s, true), [x0, y0, x1, y1] = box(s), small = plain ?? (x1 - x0) * (y1 - y0) < 5200;
    parts.push(`<path d="${d}" fill="#1b1210" opacity=".2" transform="translate(${lift * 0.7} ${lift})"/>`, fill(d, color), small ? '' : paint(s, '#ffffff', '#000000', slope ?? r.between(-0.5, 0.5)));
    return s;
  };
  return { r, parts, sheet, done: () => svg(W, H, parts) };
}
const rect = (x, y, w, h, k = 5) => { const side = (ax, ay, bx, by) => Array.from({ length: k }, (_, i) => [mix(ax, bx, i / k), mix(ay, by, i / k)]); return [...side(x, y, x + w, y), ...side(x + w, y, x + w, y + h), ...side(x + w, y + h, x, y + h), ...side(x, y + h, x, y)]; };
const turned = (points, x, y, a, s = 1) => points.map(([u, v]) => [x + (u * Math.cos(a) - v * Math.sin(a)) * s, y + (u * Math.sin(a) + v * Math.cos(a)) * s]);
const leaf = (l, w) => through([[0, 0], [l * 0.35, -w], [l, 0], [l * 0.4, w * 0.8]], true, 5);

export const cuts = {
  'three-pears-one-opinion'() {
    const W = 1000, H = 1000, t = table(W, H, 'pears', '#f2a7a0'), { r, sheet } = t;
    sheet(rect(-30, 690, 1060, 340, 7), '#3c5a8c', { by: 8, slope: 0.02 });
    // A striped cloth that hangs off the table.
    sheet([[120, 742], [905, 716], [950, 1030], [70, 1030]], '#f6ead6', { by: 7, slope: 0.02 });
    for (let i = 0; i < 6; i++) { const a = mix(165, 850, i / 5); sheet([[a, 742 - i * 4], [a + 46, 740 - i * 4], [a + 46 + (i - 2.5) * 12, 1030], [a + (i - 2.5) * 12 - 6, 1030]], '#e0603f', { lift: 3, plain: true }); }
    const pear = through([[0, -262], [52, -236], [70, -160], [98, -70], [158, 30], [160, 130], [96, 208], [0, 222], [-98, 206], [-160, 126], [-152, 28], [-96, -70], [-68, -160], [-50, -236]], true, 4);
    const put = (x, y, a, s, color, side, cheek) => {
      const at = p => turned(p, x, y, a, s);
      sheet(at([[-7, -330], [12, -336], [10, -240], [-8, -240]]), '#5a3524', { by: 2 });
      sheet(at(pear), color, { slope: 1.3 + a });
      sheet(at(through([[70 * side, -90], [120 * side, 0], [138 * side, 90], [92 * side, 176], [66 * side, 100], [74 * side, 0]], true, 4)), cheek, { lift: 2, by: 3 });
      for (let i = 0; i < 7; i++) sheet(at(oval(r.near(-30 * side, 62), r.between(-40, 150), 6, 6, 0, 6)), cheek, { lift: 1, by: 1.5 });
    };
    put(262, 610, -0.1, 0.98, '#e9b93c', 1, '#d98a2b'); put(748, 596, 0.12, 1.06, '#8fa63f', 1, '#66802f');
    // The one with the opinion leans away from the other two.
    put(508, 700, -0.42, 0.88, '#d9d26a', -1, '#b3a93f');
    sheet(turned(leaf(170, 50), 258, 292, -0.35), '#2f6b4b'); sheet(turned(leaf(190, 54), 792, 262, 0.25), '#2f6b4b'); sheet(turned(leaf(130, 40), 402, 442, -2.5), '#3f8159');
    sheet(oval(844, 846, 30, 26, 0.4, 9), '#e9b93c'); sheet(oval(158, 880, 25, 22, 0, 9), '#8fa63f');
    return t.done();
  },
  'whale-for-a-small-room'() {
    const W = 1200, H = 840, t = table(W, H, 'whale', '#a9d3e0'), { r, sheet } = t;
    sheet(oval(1010, 150, 82, 82, 0, 22), '#f7dc86');
    const wave = (y, amp, long, shift) => [...Array.from({ length: 41 }, (_, i) => [i * 32 - 40, y - amp * Math.abs(Math.sin((i * 32 + shift) / long))]), [1260, 900], [-40, 900]];
    sheet(wave(330, 34, 74, 10), '#7db8d0', { slope: 0.02 }); sheet(wave(430, 40, 88, 90), '#5a9cc0', { slope: 0.02 });
    // A very small boat, for scale.
    sheet([[176, 246], [176, 128], [252, 238]], '#f8f1e4'); sheet([[164, 246], [164, 158], [118, 240]], '#ef8f6b'); sheet([[100, 252], [270, 250], [240, 300], [130, 302]], '#d9573f');
    const body = through([[196, 560], [214, 430], [330, 340], [520, 308], [720, 340], [880, 430], [980, 470], [1040, 420], [1024, 330], [1090, 352], [1120, 392], [1168, 356], [1186, 396], [1140, 470], [1088, 530], [1000, 600], [860, 680], [640, 722], [400, 716], [250, 660]], true, 5);
    const shape = sheet(body, '#2b5c96', { slope: 0.12, lift: 9 });
    const belly = through([[206, 590], [330, 612], [520, 618], [700, 640], [856, 640], [820, 690], [640, 722], [400, 716], [256, 664]], true, 4); sheet(belly, '#f3efe3', { lift: 3, slope: 0.05 });
    for (let i = 0; i < 7; i++) sheet([[292 + i * 66, 628 + i * 3], [304 + i * 66, 628 + i * 3], [318 + i * 66, 702 - i * i * 0.4], [310 + i * 66, 704 - i * i * 0.4]], '#9fc3d6', { lift: 1, by: 2 });
    for (let i = 0; i < 40; i++) { const x = r.between(330, 960), y = r.between(330, 560), s = r.between(6, 16); if ([[0, -s], [s, 0], [0, s], [-s, 0]].every(([a, b]) => inside(shape, x + a * 2.5, y + b * 2.5))) sheet(oval(x, y, s, s * 0.9, 0, 8), r.pick(['#5f97c4', '#8cbcd8', '#4278b0']), { lift: 1.5, by: 2 }); }
    sheet(through([[560, 640], [600, 742], [690, 800], [716, 756], [672, 640]], true, 4), '#1f4675', { slope: 1 });
    sheet(oval(310, 536, 27, 27, 0, 12), '#f8f1e4', { lift: 2 }); sheet(oval(304, 540, 14, 14, 0, 9), '#14233a', { lift: 1, by: 1.5 });
    sheet(through([[228, 600], [290, 618], [352, 604], [350, 614], [290, 632], [232, 614]], true, 3), '#14233a', { lift: 1, by: 1.5 });
    // The spout: five strips curling off the scissors.
    [[-1, 150], [-0.5, 190], [0, 205], [0.5, 180], [1, 140]].forEach(([k, h]) => sheet(through([[446 + k * 6, 314], [446 + k * 34, 314 - h * 0.72], [446 + k * 84, 314 - h], [446 + k * 118, 314 - h * 0.74], [446 + k * 96, 314 - h * 0.8], [446 + k * 52, 314 - h * 0.62], [456 + k * 8, 316]], true, 4), k % 1 ? '#f8f1e4' : '#dcedf0', { lift: 3, by: 2 }));
    sheet(wave(760, 38, 82, 40), '#3f83ad', { slope: 0.02 });
    [[90, 640, -0.2], [1090, 690, 0.15]].forEach(([x, y, a]) => { sheet(turned(through([[-50, 0], [0, -24], [50, 0], [84, -24], [80, 24], [50, 4], [0, 26]], true, 3), x, y, a), '#f2a25c', { lift: 3 }); sheet(oval(x - 28, y - 1, 5, 5, 0, 6), '#14233a', { lift: 0, by: 1 }); });
    return t.done();
  },
  'tomato-season'() {
    const W = 1000, H = 1000, t = table(W, H, 'tomato', '#f7c9bd'), { r, sheet } = t, cx = 520, cy = 530;
    sheet(through([[90, 900], [60, 470], [180, 150], [560, 60], [900, 180], [960, 560], [880, 900], [500, 960]], true, 5), '#fbf3e4', { by: 6 });
    const lobed = (R, k, soft) => Array.from({ length: 56 }, (_, i) => { const a = (i / 56) * Math.PI * 2; const q = 1 - soft * Math.abs(Math.sin(a * 3 + 0.4)) ** 3 + 0.02 * Math.sin(a * 2 + k); return [cx + Math.cos(a) * R * q * 1.04, cy + Math.sin(a) * R * q * 0.97]; });
    sheet(lobed(384, 0, 0.075), '#c4231c', { lift: 10, slope: 0.7 }); sheet(lobed(342, 1, 0.07), '#e23b2a', { lift: 4, slope: 0.2 });
    // Six chambers, each cut separately, each with its own seeds.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.92, s = r.between(0.92, 1.08), chamber = through([[96, -14], [150, -78], [236, -100], [290, -46], [296, 28], [246, 92], [152, 76], [98, 16]], true, 4);
      sheet(turned(chamber, cx, cy, a, s), '#a3161a', { lift: 2, by: 5 }); sheet(turned(chamber.map(([x, y]) => [198 + (x - 198) * 0.8, y * 0.78]), cx, cy, a, s), '#f0683f', { lift: 2, by: 5, slope: a });
      for (let k = 0; k < 8; k++) { const [u, v] = [r.between(140, 262), r.near(0, 62)], [[x, y]] = turned([[u, v]], cx, cy, a, s); sheet(turned(through([[-15, 0], [2, -9], [15, 0], [2, 9]], true, 2), x, y, a + r.near(0, 0.7)), k % 4 ? '#f9e2a0' : '#fbf3e4', { lift: 1.5, by: 1.5 }); }
    }
    sheet(oval(cx, cy, 62, 56, 0.3, 14), '#f5a07c', { lift: 2 }); sheet(oval(cx + 4, cy, 26, 22, 0, 9), '#fbf3e4', { lift: 1 });
    [[150, 176, 0.5, 210], [214, 118, 1.25, 150], [120, 268, -0.35, 130]].forEach(([x, y, a, l]) => { sheet(turned(leaf(l, l * 0.34), x, y, a), '#2f7146'); sheet(turned([[10, -2], [l * 0.86, -2], [l * 0.86, 2], [10, 3]], x, y, a), '#7fae5e', { lift: 1, by: 1 }); });
    [[866, 846, 54], [936, 746, 40]].forEach(([x, y, s]) => { sheet(oval(x, y, s, s, 0, 13), '#e23b2a'); for (let k = 0; k < 5; k++) sheet(turned(leaf(s * 0.8, s * 0.16), x, y - s * 0.3, k * 1.256 + 0.4), '#2f7146', { lift: 1.5, by: 1.5 }); });
    return t.done();
  },
  'heron-in-borrowed-boots'() {
    const W = 600, H = 1200, t = table(W, H, 'heron', '#dfeadb'), { r, sheet } = t;
    sheet(oval(446, 210, 96, 96, 0, 20), '#f0b7a4');
    // Reeds behind.
    [[60, 420, -0.06], [118, 520, 0.05], [520, 470, 0.04], [566, 380, -0.03], [470, 640, 0.07]].forEach(([x, y, a], i) => { sheet(turned([[-7, 0], [7, 0], [10, 1000 - y + 60], [-10, 1000 - y + 60]], x, y, a), i % 2 ? '#5f8f5a' : '#3d7351', { by: 3 }); if (i !== 4) sheet(turned(through([[-17, 0], [0, -26], [17, 0], [17, 96], [0, 118], [-17, 96]], true, 3), x, y - 20, a), '#7a4a2c'); });
    [[90, 980, -1.9, 330], [540, 980, -1.25, 360], [40, 1000, -1.35, 300], [480, 1010, -1.75, 260]].forEach(([x, y, a, l]) => sheet(turned(leaf(l, 24), x, y, a), r.pick(['#3d7351', '#76a765'])));
    // Legs, then the boots that belong to somebody else.
    sheet([[272, 690], [290, 690], [286, 930], [266, 930]], '#d99a3a', { by: 2 }); sheet([[334, 684], [352, 682], [372, 926], [352, 930]], '#d99a3a', { by: 2 });
    [[226, 896], [326, 890]].forEach(([x, y]) => { sheet([[x, y], [x + 92, y - 4], [x + 90, y + 120], [x + 146, y + 146], [x + 152, y + 186], [x - 2, y + 188]], '#f2c230', { by: 3, slope: 1.4 }); sheet([[x - 5, y - 4], [x + 97, y - 8], [x + 96, y + 22], [x - 4, y + 26]], '#d9a21c', { by: 2 }); sheet([[x - 6, y + 182], [x + 156, y + 178], [x + 156, y + 200], [x - 6, y + 202]], '#8a5a1c', { by: 2 }); });
    // Tail, body, neck, head.
    sheet(through([[430, 560], [540, 640], [566, 720], [500, 716], [420, 680]], true, 4), '#35506b');
    sheet(through([[178, 560], [210, 470], [300, 440], [400, 480], [478, 580], [500, 676], [400, 716], [290, 712], [206, 660]], true, 5), '#7f9fb8', { lift: 9, slope: 0.6 });
    sheet(through([[232, 560], [196, 470], [236, 390], [286, 330], [276, 258], [226, 232], [250, 180], [318, 196], [346, 276], [330, 366], [284, 436], [300, 520], [290, 590]], true, 5), '#f6f1e4', { slope: 1.4 });
    sheet(through([[200, 236], [222, 176], [288, 158], [330, 190], [322, 238], [270, 256]], true, 4), '#f6f1e4', { lift: 3 });
    sheet(through([[232, 172], [290, 150], [340, 180], [430, 226], [420, 236], [330, 214], [280, 184]], true, 4), '#22303f', { lift: 3, by: 2 });
    sheet([[216, 196], [212, 238], [120, 262], [34, 286], [36, 276], [120, 232]], '#e58a34', { by: 3 }); sheet(oval(248, 206, 13, 13, 0, 9), '#f2c230', { lift: 1, by: 1.5 }); sheet(oval(246, 207, 6, 6, 0, 7), '#22303f', { lift: 0, by: 1 });
    [0, 1, 2, 3].forEach(i => sheet(turned(leaf(250 - i * 26, 36), 262 + i * 14, 520 + i * 38, 0.52 + i * 0.03), ['#5b7f9c', '#35506b', '#5b7f9c', '#22303f'][i], { lift: 4 }));
    [0, 1, 2].forEach(i => sheet(turned(leaf(110, 8), 236 + i * 22, 560 + i * 8, 1.35 + i * 0.12), '#f6f1e4', { lift: 2, by: 2 }));
    // Water, and one frog who has noticed.
    const wave = (y, shift) => [...Array.from({ length: 22 }, (_, i) => [i * 30 - 15, y - 15 * Math.sin((i * 30 + shift) / 34)]), [640, 1240], [-20, 1240]];
    sheet(wave(1066, 0), '#7fb8b5', { slope: 0.02 });
    sheet(through([[430, 1120], [440, 1074], [476, 1066], [496, 1050], [516, 1066], [548, 1076], [558, 1120]], true, 4), '#4f8f3f'); [[478, 1066], [516, 1066]].forEach(([x, y]) => { sheet(oval(x, y, 11, 11, 0, 8), '#f6f1e4', { lift: 1, by: 1 }); sheet(oval(x - 3, y, 5, 5, 0, 6), '#22303f', { lift: 0, by: 0.8 }); });
    sheet(wave(1130, 60), '#4f9596', { slope: 0.02 });
    return t.done();
  },
};
