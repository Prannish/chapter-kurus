// The 3D bouquet. Everything is modelled in code: crochet blooms, three wraps and a satin bow.
// vendor/three.min.js is three.js 0.187.0 cut down to the names used here: after using a new THREE.* name, rebuild it
// with esbuild (--bundle --minify --format=esm) from a file that re-exports those names.
// The ribbon knot sits at 0,0,0, the front of the bouquet faces +z, and flowers grow towards +y.
import * as THREE from './vendor/three.min.js?v=6';

const { sin, cos, abs, sqrt, min, max, PI } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const rad = d => d * PI / 180;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const wobble = k => 1 + (rnd() * 2 - 1) * k; // nothing handmade is perfectly even
const halton = (i, base) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };

/* ---------- textures ---------- */
function canvasTexture(size, paint, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) img.data.set(paint(x, y), (y * size + x) * 4);
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function normalTexture(N, h, k) {
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  return canvasTexture(N, (x, y) => {
    const n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * k, (at(x, y + 1) - at(x, y - 1)) * k, 1).normalize();
    return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255];
  });
}
// Smooth noise that repeats every `cells` cells.
function noise(cells) {
  const g = Array.from({ length: cells * cells }, rnd);
  return (x, y) => {
    x *= cells; y *= cells;
    const i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j);
    const at = (p, q) => g[(q % cells) * cells + (p % cells)];
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
}

// One turn of yarn: three plies twisted together, each made of fine fibres running along it.
function yarnTextures() {
  const N = 256, h = new Float32Array(N * N), tone = new Float32Array(N * N), streak = noise(32), patch = noise(5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, ply = (u * 3 + v * 2) % 1, z = sqrt(max(0, 1 - (2 * ply - 1) ** 2));
    const fibre = streak((u * 3 + v * 2) % 1, (v * 0.25 + Math.floor(u * 3 + v * 2) * 0.37) % 1);
    h[y * N + x] = z * 1.0 + fibre * 0.35;
    tone[y * N + x] = lerp(0.74, 1, z ** 0.7) * (0.88 + 0.16 * fibre) * (0.95 + 0.07 * patch(u, v));
  }
  return {
    map: canvasTexture(N, (x, y) => { const v = min(255, 255 * tone[y * N + x]); return [v, v, v, 255]; }, true),
    normalMap: normalTexture(N, h, 5),
  };
}
const fibreTexture = () => canvasTexture(128, () => { const v = 255 * rnd(); return [v, v, v, 255]; });
function creaseTexture() {
  const N = 256, a = noise(4), b = noise(9), c = noise(40), h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    h[y * N + x] = abs(a(u, v) - 0.5) * 9 + abs(b(u, v) - 0.5) * 3 + c(u, v) * 0.35;
  }
  return normalTexture(N, h, 1.3);
}
function kraftTexture() {
  const cloud = noise(7), grain = noise(64);
  return canvasTexture(256, (x, y) => {
    const n = 0.86 + 0.1 * cloud(x / 256, y / 256) + 0.09 * grain(x / 256, y / 256) + 0.05 * rnd() - (rnd() < 0.012 ? 0.14 : 0);
    return [250 * n, 250 * n, 250 * n, 255];
  }, true);
}
const netTexture = () => {
  const dots = Array.from({ length: 256 }, () => [rnd() * 6 - 3, rnd() * 6 - 3, 2.2 + rnd() * 2.6]);
  return canvasTexture(256, (x, y) => {
    const [dx, dy, r] = dots[(y >> 4) * 16 + (x >> 4)];
    const dot = Math.hypot((x % 16) - 8 - dx, (y % 16) - 8 - dy) < r;
    const thread = min((x + y) % 8, (x - y + 256) % 8) < 1.2;
    return [255, 255, 255, dot ? 235 : thread ? 80 : 14];
  }, true);
};

/* ---------- geometry helpers ---------- */
class Shape {
  pos = []; uv = []; col = []; idx = [];
  // f(i/nu, j/nv) returns [x, y, z, u, v, shade]
  grid(nu, nv, colour, f) {
    const c = new THREE.Color(colour), start = this.pos.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [x, y, z, u = j / nv, v = i / nu, k = 1] = f(i / nu, j / nv);
      this.pos.push(x, y, z); this.uv.push(u, v); const deep = 1.25 - 0.25 * min(1, k); // light bouncing inside wool keeps creases rich, not grey
      this.col.push(c.r ** deep * k, c.g ** deep * k, c.b ** deep * k);
      if (i < nu && j < nv) {
        const a = start + i * (nv + 1) + j, b = a + nv + 1;
        this.idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/* ---------- crochet: every stitch is a real strand of yarn laid on a curved surface ---------- */
// A surface is a function (a, b) => [x, y, z]. A path is a list of [a, b, lift], lift being the height above the surface.
const YARN_R = 0.0205, PITCH = 0.066; // strand radius, and the space one stitch takes
let coarse = false; // fewer corners per strand, for flowers that are small on screen
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = p => { const l = Math.hypot(...p) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };

function strand(shape, colour, surface, path, r = YARN_R, { sides = 5, taper = 0.55, shade = 1 } = {}) {
  if (coarse) { sides = 4; if (path.length > 3) path = path.filter((_, i) => i % 2 === 0 || i === path.length - 1); }
  const e = 0.004, points = [], ups = [];
  for (const [a, b, lift] of path) {
    const p = surface(a, b), n = unit(cross(sub(surface(a, b + e), surface(a, b - e)), sub(surface(a + e, b), surface(a - e, b))));
    points.push([p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift]); ups.push(n);
  }
  const last = path.length - 1, tone = shade * wobble(0.07), start = rnd();
  let run = 0;
  const rings = points.map((p, i) => {
    const t = unit(sub(points[min(last, i + 1)], points[max(0, i - 1)])), b = unit(cross(t, ups[i])), n = cross(b, t);
    if (i) run += Math.hypot(...sub(p, points[i - 1]));
    const end = min(i, last - i) / max(1, last / 2);
    return { p, b, n, v: start + run / 0.13, r: r * lerp(taper, 1, sqrt(min(1, end * 1.6))), k: lerp(0.8, 1, min(1, end * 1.5)) };
  });
  shape.grid(last, sides, colour, (i, j) => {
    const { p, b, n, v, r: w, k } = rings[Math.round(i * last)], a = -j * 2 * PI, c = cos(a) * w * 1.08, d = sin(a) * w;
    // The flanks of a strand sit against its neighbours, so less light gets there.
    return [p[0] + b[0] * c + n[0] * d, p[1] + b[1] * c + n[1] * d, p[2] + b[2] * c + n[2] * d, j, v, tone * k * lerp(0.74, 1, abs(sin(a)))];
  });
}
// Loose fibres standing off the yarn.
function flyaways(shape, colour, count) {
  const n = shape.pos.length / 3;
  for (let i = 0; i < count; i++) {
    const at = Math.floor(rnd() * n) * 3, p = shape.pos.slice(at, at + 3), d = unit([p[0] + rnd() - 0.5, p[1] * 0.5 + rnd() - 0.2, p[2] + rnd() - 0.5]), q = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), L = 0.035 + rnd() * 0.06;
    shape.grid(4, 1, colour, (u, v) => [0, 1, 2].map(k => p[k] + d[k] * L * u + q[k] * (L * 0.7 * u * u + (v - 0.5) * 0.0032)).concat([v, u, 1]));
  }
}

// Petal outlines: half the width at each point along the length.
const round = (W, base = 0.45, peak = 0.62) => u => 0.004 + W * (u < peak ? lerp(base, 1, smooth(0, peak, u)) : sqrt(max(0, 1 - ((u - peak) / (1 - peak)) ** 2)));
const pointed = (W, base = 0.3, peak = 0.45) => u => 0.004 + W * (u < peak ? lerp(base, 1, smooth(0, peak, u)) : max(0, 1 - ((u - peak) / (1 - peak)) ** 1.7));

// angle(u) is the petal's slope from flat (0) to upright (90 degrees) along its length.
// stitches 'rows' stand up from the base in rows; 'leaf' fan out from a middle seam.
function petal(shape, colour, { len, width, angle, cup = 0, r0 = 0.05, y0 = 0, turn = 0, wave = 0, rib = 0, ruffle = 0, stitches = 'leaf', rows = 3, yarn = YARN_R, pitch = PITCH }) {
  const N = 30, spine = [[r0, y0]], off = rad((rnd() - 0.5) * 14), wide = wobble(0.07);
  const sway = (rnd() - 0.5) * 0.14, phase = rnd() * 6, dent = (rnd() - 0.5) * 0.5, shade = wobble(0.04);
  turn += (rnd() - 0.5) * 0.14; len *= wobble(0.07);
  const slope = u => angle(clamp(u)) + off * u, w = u => width(clamp(u)) * wide;
  for (let i = 1; i <= N; i++) {
    const a = slope((i - 0.5) / N), [x, y] = spine[i - 1];
    spine.push([x + cos(a) * len / N, y + sin(a) * len / N]);
  }
  const st = sin(turn), ct = cos(turn);
  // Coordinates are both in length units: X across the petal, S along it.
  const surface = (X, S) => {
    const u = S / len, f = clamp(u) * N, i = min(N - 1, Math.floor(f)), a = slope(u), over = (u - clamp(u)) * len;
    const x = lerp(spine[i][0], spine[i + 1][0], f - i) + cos(a) * over, y = lerp(spine[i][1], spine[i + 1][1], f - i) + sin(a) * over;
    const n = cup * X * X + ruffle * u * u * (sin(X * 17 + phase) + 0.55 * sin(X * 31 + phase * 2)) + wave * sin(u * 8 + phase) * (X / 0.15) + dent * X * u * u * 0.3 - rib * Math.exp(-((X / 0.03) ** 2)) * sin(PI * min(1, u * 1.1));
    const R = x - sin(a) * n, side = X + sway * u * u * len;
    return [R * st + side * ct, y + cos(a) * n, R * ct - side * st];
  };
  const inset = u => max(0.002, w(u) - yarn * 0.8);
  // A thin backing closes the gaps between stitches.
  shape.grid(12, ruffle ? 20 : 6, colour, (u, v) => { const X = inset(u) * (v * 2 - 1); return [...surface(X, u * len), v * 2, u * 3, (ruffle ? 0.72 : 0.55) * shade]; });
  if (stitches === 'rows') {
    let W = 0;
    for (let i = 0; i <= 10; i++) W = max(W, w(i / 10));
    const lanes = max(3, Math.round(2 * W / pitch));
    for (let row = 0; row < rows; row++) for (let i = 0; i < lanes; i++) for (const d of [-1, 1]) {
      const lean = (rnd() - 0.5) * 0.25, high = wobble(0.15);
      strand(shape, colour, surface, [0, 0.25, 0.5, 0.75, 1].map(t => {
        const u = (row + t * 1.12 - 0.06) / rows * 0.97, half = inset(u) / lanes;
        return [((i * 2 + 1 - lanes) + d * lerp(0.12, 0.52, t) + lean * t + (row % 2 ? 0.25 : -0.25)) * half * 0.96, u * len, yarn * (1.0 * sin(PI * t) * high - 0.35)];
      }), yarn * clamp(inset(((row + 0.5) / rows)) / lanes / (pitch * 0.42), 0.6, 1.1), { shade });
    }
  } else {
    const count = max(3, Math.round(len / pitch));
    for (let i = 0; i < count; i++) for (const side of [-1, 1]) for (const d of [0, 1]) {
      const u0 = (i + 0.2 + d * 0.5) / (count + 0.6), u1 = min(0.985, u0 + 0.55 * w(u0) / len + (d ? 0 : 0.22 / count)), high = wobble(0.2);
      strand(shape, colour, surface, [0, 0.3, 0.65, 1].map(t => {
        const u = lerp(u0, u1, t ** 1.3);
        return [side * inset(u) * lerp(0.04, 1, t), u * len, yarn * (0.95 * sin(PI * lerp(0.12, 0.9, t)) * high - 0.3)];
      }), yarn * 0.95, { shade });
    }
  }
  // The finishing chain: two strands that wind around each other along the edge.
  let edge = 0, before = null;
  const outline = t => { const u = 1 - abs(t) ** 1.7; return [Math.sign(t) * w(u), u * len]; };
  for (let i = 0; i <= 40; i++) { const q = outline(i / 20 - 1); if (before) edge += Math.hypot(q[0] - before[0], q[1] - before[1]); before = q; }
  const links = max(4, Math.round(edge / (pitch * 1.25))), steps = links * 4;
  for (const half of [0, PI]) strand(shape, colour, surface, Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps * 2 - 1, [X, S] = outline(t), a = i / 4 * 2 * PI / 1 * 0.5 + half, k = yarn * 0.75 * sin(a);
    return [X * (1 + k / max(0.03, abs(X)) * 0.9), S + (abs(t) < 0.35 ? k * (1 - abs(t) / 0.35) : 0), yarn * 0.75 * cos(a)];
  }), yarn * 1.02, { shade: shade * 1.03, taper: 0.8 });
}
const petals = (s, c, n, o, shift = 0) => { for (let i = 0; i < n; i++) petal(s, c, { ...o, turn: (i + shift) * 2 * PI / n }); };

// A button worked in rounds. from and to are the first and last round, as a share of the way down the dome.
function rounds(shape, colour, { r, h, y0 = 0, down = 0.5, yarn = YARN_R, sign = 1 }) {
  const surface = (phi, q) => { const a = q * PI * down; return [r * sin(a) * sin(phi), y0 + sign * h * cos(a), r * sin(a) * cos(phi)]; };
  const arc = PI * down * (r + h) / 2, n = max(2, Math.round(arc / (yarn * 2.7)));
  shape.grid(10, 20, colour, (u, v) => { const p = surface(v * 2 * PI, max(0.01, u)); return [...p, v * 4, u * 2, 0.5]; });
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) / n, around = max(5, Math.round(2 * PI * r * sin(q * PI * down) / (yarn * 2.9)));
    for (let j = 0; j < around; j++) for (const d of [0, 1]) {
      const at = (j + (i % 2) * 0.5) / around * 2 * PI, step = 2 * PI / around;
      strand(shape, colour, surface, [0, 0.5, 1].map(t => [at + step * (d ? 1 - t * 0.55 : t * 0.55), max(0.02, q + (t - 0.5) * 1.15 / n), sign * yarn * (0.75 * sin(PI * t) + 0.15)]), yarn * 0.95, { shade: wobble(0.06) });
    }
  }
}
// Loops of yarn standing in a ring.
function curls(shape, colour, { r, y, count, size, yarn = YARN_R }) {
  const flat = (a, b) => [b * sin(a), y, b * cos(a)], steps = count * 6;
  strand(shape, colour, flat, Array.from({ length: steps + 1 }, (_, i) => {
    const a = i / 6 * 2 * PI;
    return [i / steps * 2 * PI + 0.02 * sin(a * 0.5), r + size * cos(a) * wobble(0.2), size * sin(a) * wobble(0.2)];
  }), yarn, { taper: 1 });
}

/* ---------- flowers, shaped after the ones Chapter Kurus makes ---------- */
const GREEN = '#6b9447';
// reach: how far the bloom spreads in its own units. size: how big it is next to the others.
const KINDS = {
  Rose: { reach: 0.52, size: 1 }, Sunflower: { reach: 0.56, size: 1.12 }, Tulip: { reach: 0.3, size: 0.66 },
  Lily: { reach: 0.62, size: 1.12 }, Daisy: { reach: 0.48, size: 0.8 }, Carnation: { reach: 0.47, size: 0.92 },
};
const FLOWERS = {
  Rose(s, c) {
    const lip = (from, to, out) => u => rad(lerp(from, to, smooth(0, 0.4, u)) - (to - out) * smooth(0.55, 1, u)), o = { stitches: 'rows', yarn: 0.0195 };
    // The heart is a strip coiled into a tight spiral.
    const coil = (phi, t) => { const R = 0.028 + phi * 0.0125; return [R * sin(phi), 0.1 + t * 0.29 - phi * 0.004, R * cos(phi)]; };
    const turns = 2.2 * 2 * PI;
    s.grid(4, 60, c, (t, v) => [...coil(v * turns, t), v * 9, t * 2, lerp(0.35, 0.6, t)]);
    for (let phi = 0; phi < turns; phi += 0.05 / (0.04 + phi * 0.0125)) strand(s, c, coil, [0, 0.35, 0.7, 1].map(t => [phi, t, 0.006]), 0.018, { shade: 0.9 });
    strand(s, c, coil, Array.from({ length: 90 }, (_, i) => [i / 89 * turns, 1 + 0.03 * sin(i * 1.6), 0.008 * cos(i * 1.6)]), 0.022);
    petals(s, c, 3, { ...o, len: 0.4, width: round(0.2, 0.55, 0.6), cup: 3, r0: 0.06, y0: 0.02, angle: lip(45, 92, 50) });
    petals(s, c, 4, { ...o, len: 0.45, width: round(0.24, 0.5, 0.6), cup: 2.1, r0: 0.08, angle: lip(28, 80, 8) }, 0.3);
    petals(s, c, 5, { ...o, len: 0.48, width: round(0.26, 0.45, 0.6), cup: 1.5, r0: 0.1, y0: -0.02, angle: lip(8, 56, -28) }, 0.1);
    petals(s, c, 5, { ...o, len: 0.47, width: round(0.27, 0.45, 0.6), cup: 0.9, r0: 0.1, y0: -0.06, angle: lip(-5, 26, -40), wave: 0.02 }, 0.6);
  },
  Sunflower(s, c) {
    const o = { width: round(0.088, 0.6, 0.5), cup: 2.4, r0: 0.22, pitch: 0.062, yarn: 0.0185 };
    petals(s, c, 14, { ...o, len: 0.33, angle: u => rad(4 - 22 * u * u), y0: -0.02, wave: 0.01 });
    petals(s, c, 13, { ...o, len: 0.28, angle: u => rad(38 - 40 * u), y0: 0.02, wave: 0.01 }, 0.5);
    rounds(s, '#5b3524', { r: 0.2, h: 0.12, y0: 0.05, yarn: 0.0175 });
    curls(s, '#4e2c1d', { r: 0.225, y: 0.07, count: 30, size: 0.032, yarn: 0.0175 });
    curls(s, '#583221', { r: 0.18, y: 0.115, count: 24, size: 0.026, yarn: 0.0175 });
  },
  Tulip(s, c) {
    const o = { width: round(0.235, 0.5, 0.45), r0: 0.02, stitches: 'rows', rows: 5 };
    petals(s, c, 3, { ...o, len: 0.76, cup: 1.9, angle: u => rad(lerp(15, 101, smooth(0, 0.42, u))) });
    petals(s, c, 3, { ...o, len: 0.79, cup: 1.5, angle: u => rad(lerp(0, 99, smooth(0, 0.45, u)) - 34 * smooth(0.72, 1, u)) }, 0.5);
  },
  Lily(s, c) {
    // Hers has five petals and yellow loops in the middle.
    petals(s, c, 5, { len: 0.7, width: pointed(0.155, 0.3, 0.46), r0: 0.05, wave: 0.02, rib: 0.03, cup: 1.4, angle: u => rad(48 - 84 * u ** 1.4) });
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * PI / 5 + 0.6, k = 0.12 * wobble(0.2), up = 0.3 * wobble(0.15), plane = (x, y) => [x * sin(a), y, x * cos(a) + 0.0001];
      strand(s, '#efbe2c', plane, [[0.01, 0.06, 0], [k * 0.45, up * 0.6, 0.02], [k, up, 0.03], [k * 1.25, up * 0.86, 0], [k * 0.95, up * 0.55, -0.02], [0.02, 0.07, 0]], 0.0125, { taper: 0.9 });
    }
  },
  Daisy(s, c) {
    petals(s, c, 9, { len: 0.35, r0: 0.12, cup: 1.4, rib: 0.012, width: round(0.112, 0.5, 0.62), angle: u => rad(20 - 34 * u), yarn: 0.019 });
    rounds(s, '#f0b21c', { r: 0.17, h: 0.11, y0: 0.01, yarn: 0.0185 });
  },
  Carnation(s, c) {
    const o = { stitches: 'rows', width: round(0.25, 0.3, 0.72), ruffle: 0.062, pitch: 0.06, yarn: 0.0185 };
    petals(s, c, 6, { ...o, len: 0.42, r0: 0.07, y0: 0, angle: u => rad(24 - 40 * u) });
    petals(s, c, 6, { ...o, len: 0.41, r0: 0.06, y0: 0.02, angle: u => rad(48 - 38 * u) }, 0.5);
    petals(s, c, 5, { ...o, len: 0.41, r0: 0.05, y0: 0.03, angle: u => rad(68 - 32 * u) }, 0.2);
    petals(s, c, 4, { ...o, len: 0.4, r0: 0.03, y0: 0.04, angle: u => rad(84 - 22 * u) }, 0.7);
    petals(s, c, 2, { ...o, len: 0.38, r0: 0.01, y0: 0.05, width: round(0.18, 0.4, 0.7), angle: () => rad(90) }, 0.1);
  },
  Leaves(s) {
    for (const [turn, len] of [[0, 0.62], [2.3, 0.52]]) petal(s, GREEN, { turn, len, r0: 0.05, y0: -0.08, cup: 1.6, rib: 0.035, wave: 0.025, width: pointed(0.125, 0.25, 0.42), angle: u => rad(26 - 62 * u) });
  },
};

/* ---------- wrapping ---------- */
// Paper cones open wider at the front than the back, so the flowers face you.
const lean = az => rad(33 + 10 * cos(az));
const gather = az => 0.5 * sin(az * 13) + 0.3 * sin(az * 21 + 1) + 0.2 * sin(az * 34 + 2); // pleats where the ribbon pulls tight
// Old newspaper: four columns of made-up stories in brown ink. The print repeats every 1.33 units of paper.
function newsTexture() {
  const N = 1024, W = N / 4, c = document.createElement('canvas'), ctx = c.getContext('2d');
  const words = 'the yarn was soft and every petal took an evening to make by hand while tea grew cold in Kathmandu a rose needs no water when it is made of wool she said and began another row of stitches with a small hook'.split(' ');
  const heads = ['Fresh Petals', 'A Rose Forever', 'Yarn & Bloom', 'Hook News', 'Soft Stories', 'Made by Hand', 'The Daily Knot', 'Spring Again'];
  c.width = c.height = N;
  seed = 12;
  ctx.fillStyle = '#dcc196'; ctx.fillRect(0, 0, N, N);
  ctx.textBaseline = 'top';
  let story = 0;
  for (let col = 0; col < 4; col++) {
    const x = col * W + 12, w = W - 24;
    let y = 8;
    while (y < N - 24) {
      ctx.fillStyle = '#4a3524';
      const size = 34 + Math.floor(rnd() * 3) * 12;
      ctx.font = `bold ${size}px Georgia, serif`;
      if (y + size + 60 < N) { ctx.fillText(heads[story++ % heads.length], x, y, w); y += size + 8; ctx.fillRect(x, y, w, 2); y += 10; }
      ctx.fillStyle = '#6d5239';
      ctx.font = '19px Georgia, serif';
      for (let lines = 6 + Math.floor(rnd() * 8); lines && y < N - 24; lines--, y += 23) {
        let line = '';
        while (ctx.measureText(line).width < w - 40) line += words[Math.floor(rnd() * words.length)] + ' ';
        ctx.fillText(line.trim(), x, y, w);
      }
      y += 14;
    }
    ctx.fillStyle = '#a58660'; ctx.fillRect(col * W, 0, 2, N);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(0.75);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Where a point of a cone lies once the paper is rolled out flat: s from the tip, turned by angle.
const flatten = (s, angle) => [s * sin(angle), s * cos(angle)];
function sheet(shape, colour, { az, half, L, drop = 0.3, flare = 0.12, out = 0, curl = 0.1, from = 0, to = 1 }) {
  shape.grid(from ? 1 : 30, 44, colour, (q, j) => {
    const v = j * 2 - 1, u = lerp(from, to, q), s = u * L * (1 - drop * abs(v));
    const phi = rad(az) + rad(half) * v * lerp(1.25, 1, u), a = lean(phi) + flare * u * u;
    const pleat = gather(phi) * 0.045 * smooth(0, 0.12, u) * (1 - smooth(0.1, 0.75, u));
    // Long shallow folds, and side edges that roll back like bent paper.
    const r = 0.13 + out + s * sin(a) + pleat + 0.03 * u * sin(v * 4.5 + az) + 0.012 * u * sin(v * 11 + az * 2) + curl * u * abs(v) ** 5;
    return [r * sin(phi), s * cos(a) - curl * 0.4 * u * abs(v) ** 5, r * cos(phi), ...flatten(s, (phi - rad(az)) * sin(a)), lerp(0.85, 1, smooth(0, 0.5, u))];
  });
}
function skirt(shape, colour, { drop, r1, from = 0, grow = 0 }) {
  shape.grid(from ? 1 : 22, 144, colour, (q, j) => {
    const u = lerp(from, 1, q), a = j * 2 * PI;
    const r = lerp(0.15, r1, smooth(-0.2, 0.85, u)) * (1 + 0.1 * u * sin(a * 4 + 0.6) + 0.045 * u * sin(a * 7 + 2)) + gather(a) * 0.05 * smooth(0, 0.1, u) * (1 - smooth(0.15, 0.9, u)) + grow;
    return [r * sin(a), -u * drop, r * cos(a), -j * 4, -u * drop * 1.25, lerp(0.85, 1, smooth(0, 0.4, u))];
  });
}

const WRAPS = {
  Cone: {
    disc: { y: 2.34, z: 0.1, R: 0.78, tilt: 52, most: 0.34, rise: 0.2 }, floor: -0.86, view: { y: 1.16, h: 4.9, w: 2.9 }, bow: { y: 0, z: 0.2, size: 0.62 },
    build(add, m) {
      const s = new Shape(), dent = noise(8);
      // One sheet rolled up; its free edge runs diagonally across the front and its corner stands up at the back.
      s.grid(40, 220, '#fff', (u, v) => {
        const phi = rad(-440) + v * rad(480 - 125 * u), away = abs(((phi + rad(20)) / PI % 2 + 3) % 2 - 1);
        const top = 1.95 + 1.75 * max(0, away - 0.25) ** 1.2, y = lerp(-0.85, top, u);
        const pinch = Math.exp(-((y / 0.16) ** 2));
        const r = 0.13 + 0.05 * smooth(0, -0.85, y) + max(0, y) * 0.25 + 0.075 * v - pinch * (0.02 + 0.02 * gather(phi))
          + 0.045 * u * (dent((v * 3) % 1, u * 0.99) - 0.5) + 0.05 * smooth(0.9, 1, u) ** 2 + 0.035 * smooth(0.985, 1, v);
        return [r * sin(phi), y, r * cos(phi), ...(y > 0 ? flatten(y + 0.52, phi * 0.243) : [phi * 0.126, y + 0.52]), lerp(0.85, 1, smooth(0.15, 0.5, u))];
      });
      add(s, m.kraft);
    },
  },
  Layered: {
    disc: { y: 1.6, z: 0.24, R: 1.18, tilt: 42, most: 0.56, rise: 0.16 }, floor: -1.36, view: { y: 0.86, h: 5.1, w: 4.9 }, bow: { y: -0.08, z: 0.27, size: 0.95 },
    build(add, m) {
      const deep = new Shape(), pale = new Shape(); // two tones of the chosen colour
      [[205, 48, 3.2, deep, 0.05, 0], [150, 50, 3.05, pale, 0.08, 0.02], [252, 46, 2.95, pale, 0.12, 0.03], [172, 34, 2.75, pale, -0.03, -0.02], [102, 48, 2.7, deep, 0.2, 0.03], [290, 44, 2.6, deep, 0.2, 0.04],
        [232, 34, 2.5, deep, 0, 0], [62, 44, 2.2, pale, 0.2, 0.05], [318, 46, 2.1, pale, 0.2, 0.06], [18, 42, 1.75, deep, 0.1, 0.07], [345, 40, 1.4, pale, 0.12, 0.09]]
        .forEach(([az, half, L, s, flare, out]) => sheet(s, '#fff', { az, half, L, flare, out, drop: 0.26, curl: 0.2 }));
      skirt(pale, '#fff', { drop: 1.35, r1: 0.5 });
      add(deep, m.tissue); add(pale, m.pale);
    },
  },
  'Gold edge': {
    disc: { y: 1.68, z: 0.2, R: 1.12, tilt: 42, most: 0.56, rise: 0.15 }, floor: -1.46, view: { y: 0.82, h: 5.1, w: 4.4 }, bow: { y: -0.08, z: 0.27, size: 1 },
    build(add, m) {
      const s = new Shape(), gold = new Shape();
      [[180, 40, 3.2, 0.06, 0], [138, 38, 3.12, 0.1, 0.02], [222, 38, 3.12, 0.1, 0.02], [100, 36, 2.8, 0.16, 0.035], [260, 36, 2.8, 0.16, 0.035],
        [64, 36, 2.3, 0.12, 0.05], [296, 36, 2.3, 0.12, 0.05], [30, 36, 1.8, 0.05, 0.065], [330, 36, 1.8, 0.05, 0.075], [0, 40, 1.3, 0.1, 0.095]]
        .forEach(([az, half, L, flare, out]) => {
          const o = { az, half, L, flare, out, drop: 0.3, curl: 0.09 };
          sheet(s, '#ffffff', o);
          for (const side of [-0.006, 0.006]) sheet(gold, '#fff', { ...o, out: out + side, from: 1 - 0.07 / L, to: 1.003 });
        });
      skirt(s, '#ffffff', { drop: 1.45, r1: 0.52 });
      skirt(gold, '#fff', { drop: 1.45, r1: 0.52, from: 0.965, grow: 0.007 });
      add(s, m.paper); add(gold, m.gold);
    },
  },
};

/* ---------- fillers: what goes around the flowers ---------- */
function netShape(cone) {
  return new Shape().grid(14, 200, '#fff', (q, v) => {
    const u = lerp(0.4, 1, q), phi = cone ? lerp(0.45, 1.55, v) * PI : v * 2 * PI, frill = sin(phi * 17), extra = sin(phi * 29);
    if (cone) {
      const y = u * (2.62 - 0.4 * cos(phi) + 0.05 * frill), r = 0.1 + y * 0.25 + 0.05 * u * frill + 0.03 * u * extra + 0.25 * smooth(0.75, 1, u) ** 2;
      return [r * sin(phi), y, r * cos(phi), v * 8, u * 3.2];
    }
    const a = lean(phi) + rad(3) + 0.03 * u * frill + 0.015 * u * extra, L = 2.1 - 0.62 * cos(phi) + 0.06 * frill;
    return [(0.1 + u * L * sin(a)) * sin(phi), u * L * cos(a), (0.1 + u * L * sin(a)) * cos(phi), v * 12, u * 3.2];
  });
}
// Baby's breath: thin stems that fork again and again, each ending in a tiny ruffled blossom.
function babysBreath({ y, z, R, tilt }, cone) {
  const stems = new Shape(), blossoms = new Shape(), t = rad(tilt), add3 = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
  const twig = (from, to, r0, r1) => {
    const d = unit(sub(to, from)), a = unit(cross(d, abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), bow = (rnd() - 0.5) * 0.12 * Math.hypot(...sub(to, from));
    stems.grid(4, 3, '#8a9a62', (u, v) => {
      const r = lerp(r0, r1, u), c = r * cos(-v * 2 * PI), s = r * sin(-v * 2 * PI), k = bow * sin(u * PI);
      return [0, 1, 2].map(i => lerp(from[i], to[i], u) + a[i] * (c + k) + b[i] * s);
    });
  };
  const blossom = (p, r) => {
    const spin = rnd() * 6, petals = 5 + Math.floor(rnd() * 3), ax = unit([rnd() - 0.5, 1, rnd() - 0.2]), side = unit(cross(ax, [0.3, 0.1, 1])), up = cross(side, ax);
    blossoms.grid(5, 12, '#fff', (u, v) => {
      const a = u * PI, b = v * 2 * PI, k = r * (0.78 + 0.3 * abs(sin(b * petals / 2 + spin + u * 5)) * sin(a)), c = k * sin(a) * cos(b), s = k * sin(a) * sin(b), h = k * 0.8 * cos(a);
      return [...[0, 1, 2].map(i => p[i] + side[i] * c + up[i] * s + ax[i] * h), v, u, lerp(0.72, 1, abs(sin(b * petals / 2 + spin + u * 5)))];
    });
  };
  const branch = (from, dir, len, depth) => {
    const tip = add3(from, dir, len);
    twig(from, tip, 0.0028 + depth * 0.0016, 0.002 + depth * 0.0012);
    if (!depth) return blossom(tip, 0.024 + rnd() * 0.024);
    const forks = 3 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < forks; i++) {
      const a = (i + rnd() * 0.6) / forks * 2 * PI, d = unit([dir[0] + 0.62 * cos(a), dir[1] + 0.35 * sin(a) + 0.12, dir[2] + 0.62 * sin(a)]);
      branch(add3(from, dir, len * lerp(0.62, 1, rnd())), d, len * lerp(0.5, 0.85, rnd()), depth - 1);
    }
  };
  // Sprigs fill the space behind and beside the flowers at different heights, with a few low ones in front.
  const COUNT = 34;
  for (let i = cone ? 5 : 0; i < COUNT; i++) { // a cone is closed at the front
    const front = i < 5, a = front ? lerp(1.2, 1.8, i / 4) * PI : lerp(-0.12, 1.12, (i - 5) / (COUNT - 6)) * PI + (rnd() - 0.5) * 0.1;
    const far = R * (front ? 0.8 : lerp(0.66, 0.98, (i * 0.618) % 1)), x = far * cos(a) * (cone ? 0.72 : 1), up = far * sin(a);
    const head = [x, y + up * sin(t) - (front ? 0.1 : 0.14), z - up * cos(t)], root = [x * 0.1, 0.2, 0.03];
    const dir = front ? unit([x * 0.4, 0.6, 0.6]) : unit([x * 0.6, cos(t) + 0.3, sin(t) * 0.3]);
    twig(root, head, 0.009, 0.007);
    branch(head, dir, R * (front ? 0.09 : 0.17) * wobble(0.2), 2);
  }
  return { stems, blossoms };
}

/* ---------- a florist's satin bow ---------- */
function bowShape() {
  const s = new Shape(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  // centre(u) is the middle of the ribbon, across(u) points along its width.
  const ribbon = (rows, centre, across, wide, fold, cut = 0) => s.grid(rows, 16, '#fff', (u, q) => {
    const v = q * 2 - 1, w = wide(u), e = u * (1 - cut * (1 - abs(v))), p = centre(e), a = across(e).normalize();
    const along = centre(min(1, e + 0.01)).sub(centre(max(0, e - 0.01))), out = a.clone().cross(along).normalize();
    p.addScaledVector(a, v * w).addScaledVector(out, fold(e, v));
    return [p.x, p.y, p.z, q, u * 4, abs(v) > 0.86 ? 0.9 : 1];
  });
  const loop = (d, L, rise, deep, z, W) => {
    const e1 = V(d * cos(rise), sin(rise), 0.12).normalize(), a = V(-d * sin(rise) * 0.7, 0.78, 0.62).normalize(), e2 = e1.clone().cross(a).normalize().multiplyScalar(d);
    ribbon(48, u => V(0, 0, z).addScaledVector(e1, L * sin(u * PI) ** 0.85).addScaledVector(e2, deep * sin(u * 2 * PI) * (0.5 + 0.5 * sin(u * PI))),
      u => a.clone().applyAxisAngle(e1, 0.35 * sin(u * 2 * PI)),
      u => 0.045 + (W - 0.045) * smooth(0, 0.36, sin(u * PI) * 0.62),
      (u, v) => { const tight = 1 - smooth(0.15, 0.95, sin(u * PI)); return tight * 0.028 * sin(v * 8 + d) + 0.03 * (1 - v * v) * sin(u * PI) + 0.006 * sin(v * 5 + u * 9); });
  };
  loop(-1, 0.6, 0.62, 0.15, -0.03, 0.13); loop(1, 0.58, 0.7, 0.15, -0.03, 0.13);
  loop(-1, 0.8, 0.1, 0.2, 0.03, 0.175); loop(1, 0.82, 0.04, 0.2, 0.03, 0.175);
  const tail = (x, len, z, W, k) => ribbon(44,
    u => V(x * u ** 0.75 + 0.05 * sin(u * 6 + k), -len * u + 0.02, z + 0.06 + 0.33 * u + 0.05 * sin(u * 7 + k)),
    u => { const t = 0.75 * sin(u * 4.2 + k); return V(cos(t), 0.35 * x, sin(t)); },
    u => 0.04 + (W - 0.04) * smooth(0, 0.35, u),
    (u, v) => 0.022 * sin(v * 8 + k) * (1 - smooth(0, 0.5, u)) + 0.018 * v * v, 0.09);
  tail(-0.42, 1.02, 0, 0.125, 0.4); tail(0.46, 0.92, 0, 0.125, 2.4); tail(-0.16, 0.8, -0.03, 0.11, 3.6); tail(0.2, 1.08, -0.03, 0.11, 1.2);
  // The knot: a short piece of ribbon wrapped over the middle, pulled into creases.
  s.grid(36, 20, '#fff', (u, q) => {
    const a = -u * 2 * PI, v = q * 2 - 1, r = 0.1 * (1 - 0.22 * v * v) + 0.009 * sin(v * 9 + 2 * sin(a));
    return [v * 0.085 * (1 + 0.15 * abs(cos(a))), r * 1.1 * sin(a), 0.06 + r * cos(a), q, u * 2, lerp(1, 0.8, abs(v) ** 4)];
  });
  return s.build();
}
function beltShape() {
  return new Shape().grid(14, 96, '#fff', (u, v) => {
    const a = v * 2 * PI, y = u * 2 - 1;
    const r = 1 + 0.04 * sin(y * 9 + 1.5 * sin(a * 2)) - 0.05 * y * y;
    return [r * sin(a), y * 0.105, r * cos(a), v * 8, u];
  }).build();
}

/* ---------- arranging ---------- */
// Pack circles of different sizes into a tight, slightly uneven bunch, then fit it to the opening.
function arrange(kinds, R, most) {
  const c = kinds.map((k, i) => {
    const a = i * 2.4 + 0.5, d = 0.5 * sqrt(i);
    return { r: KINDS[k].size, x: d * cos(a), y: d * sin(a) };
  });
  for (let step = 0; step < 240; step++) {
    // Large flowers settle low in the middle, small ones look over the top.
    for (const p of c) { p.x *= 0.985; p.y += ((p.r < 0.85 ? 0.9 : -0.25) - p.y) * 0.04; }
    for (const p of c) for (const q of c) {
      if (p === q) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01, push = (p.r + q.r) * 0.75 - d;
      if (push > 0) { p.x -= dx / d * push * 0.25; p.y -= dy / d * push * 0.25; q.x += dx / d * push * 0.25; q.y += dy / d * push * 0.25; }
    }
  }
  const mid = axis => (min(...c.map(p => p[axis] - p.r)) + max(...c.map(p => p[axis] + p.r))) / 2, mx = mid('x'), my = mid('y');
  const k = min(most, R / max(...c.map(p => Math.hypot(p.x - mx, p.y - my) + p.r * 0.8)));
  return c.map(p => ({ x: (p.x - mx) * k, y: (p.y - my) * k, r: p.r * k }));
}

/* ---------- the photo studio ---------- */
// A picture is the average of many exposures, each with the lamps, lens and yarn fuzz moved slightly.
// That gives soft shadows and dark creases, like a real photo. While the bouquet turns, only a few are taken.
const EXPOSURES = 80, SKY = 1.9, STEADY_SKY = 1.15;

export function createBouquet(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.5;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // Softboxes for satin and gold to reflect.
  const room = new THREE.Scene();
  const panel = (c, k, w, h, x, y, z) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p);
  };
  room.background = new THREE.Color('#8d8080');
  panel('#fff', 9, 3.5, 5, -5, 5, 4); panel('#fff', 5, 1.6, 7, 7, 1.5, 3); panel('#ffe3ee', 2.5, 6, 3, 0, 3, -7); panel('#e8c6c6', 1, 14, 14, 0, -6, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.02).texture;

  const side = THREE.DoubleSide, vertexColors = true, shot = { value: 0 }, fuzz = { value: 0 };
  const GRAIN = 'uniform float shot;\nfloat grain() { return fract(sin(dot(gl_FragCoord.xy + shot * 61.7, vec2(12.9898, 78.233))) * 43758.5453); }\n';
  // Thin paper and net let a share of each exposure through.
  const seeThrough = (material, body) => {
    material.onBeforeCompile = p => {
      p.uniforms.shot = shot;
      p.fragmentShader = GRAIN + p.fragmentShader.replace('#include <alphatest_fragment>', `if ((shot < 0.0 ? 0.5 : grain()) > diffuseColor.a) discard;\ndiffuseColor.a = 1.0;`);
    };
    material.customProgramCacheKey = () => 'see-through';
    return material;
  };
  // clone() leaves out shader changes, so carry them over.
  const likeness = m => Object.assign(m.clone(), { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey });
  const crease = creaseTexture(), weak = k => new THREE.Vector2(k, k);
  const yarnMaps = yarnTextures(), fibres = fibreTexture();
  const yarn = new THREE.MeshStandardMaterial({ ...yarnMaps, vertexColors, roughness: 0.82, side, normalScale: weak(0.8) });
  // Wool lets light seep around its edges, so shade it more softly than a hard surface.
  const soft = p => {
    p.fragmentShader = p.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance *', 'reflectedLight.directDiffuse += saturate( ( dot( geometryNormal, directLight.direction ) + 0.3 ) / 1.3 ) * directLight.color *'));
  };
  yarn.onBeforeCompile = soft;
  // Loose fibres: the same flower drawn slightly larger, kept only where a fibre grows.
  const fluff = new THREE.MeshStandardMaterial({ map: yarnMaps.map, vertexColors, roughness: 1, side });
  fluff.onBeforeCompile = p => {
    soft(p);
    Object.assign(p.uniforms, { fuzz, fibres: { value: fibres } });
    p.vertexShader = 'uniform float fuzz;\n' + p.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * fuzz * 0.034;');
    p.fragmentShader = 'uniform float fuzz;\nuniform sampler2D fibres;\n' + p.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\nif (texture2D(fibres, vMapUv * 0.35 + fuzz * 0.02).r < 0.52 + 0.48 * fuzz) discard;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb, 0.7) * 1.08;');
  };
  const mats = {
    kraft: new THREE.MeshStandardMaterial({ map: kraftTexture(), normalMap: crease, normalScale: weak(0.35), vertexColors, roughness: 0.82, side }),
    paper: seeThrough(new THREE.MeshStandardMaterial({ normalMap: crease, normalScale: weak(0.22), vertexColors, roughness: 0.5, opacity: 0.93, side })),
    tissue: seeThrough(new THREE.MeshStandardMaterial({ normalMap: crease, normalScale: weak(0.3), vertexColors, roughness: 0.55, opacity: 0.94, side })),
    gold: new THREE.MeshStandardMaterial({ color: '#d9a441', vertexColors, metalness: 0.75, roughness: 0.32, side }),
    stalks: new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.8, side }),
    petals: new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.9, side }),
    net: seeThrough(new THREE.MeshStandardMaterial({ map: netTexture(), vertexColors, roughness: 0.5, side })),
  };
  mats.pale = likeness(mats.tissue);
  // Printed paper reads the right way round on both faces.
  const news = newsTexture(), printed = m => {
    const copy = likeness(m), before = m.onBeforeCompile;
    copy.map = news;
    copy.roughness = 0.9;
    copy.transparent = false; // see-through sheets draw their back faces as front ones, which would mirror the words
    copy.onBeforeCompile = (p, r) => {
      before.call(copy, p, r);
      p.fragmentShader = p.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vec2(gl_FrontFacing ? vMapUv.x : -vMapUv.x, vMapUv.y));');
    };
    copy.customProgramCacheKey = () => m.customProgramCacheKey() + 'printed';
    return copy;
  };
  // Opacity only reaches the shader unchanged on materials marked transparent; depth is still written.
  for (const m of [mats.paper, mats.tissue, mats.pale, mats.net]) { m.transparent = true; m.depthWrite = true; }

  const mesh = (geometry, material, shadows = true) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = shadows;
    return m;
  };

  function stage() {
    const scene = new THREE.Scene(), pivot = new THREE.Group();
    scene.environment = environment;
    scene.environmentIntensity = 0.52;
    const lamp = (colour, power) => {
      const l = new THREE.DirectionalLight(colour, power);
      l.castShadow = true;
      l.shadow.autoUpdate = false;
      l.shadow.mapSize.set(1024, 1024);
      Object.assign(l.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 1, far: 22 });
      l.shadow.bias = -0.0012;
      l.target.position.y = 0.9;
      scene.add(l, l.target);
      return l;
    };
    const key = lamp('#fff3e4', 2.1), sky = lamp('#fdf3f6', SKY);
    // Seamless backdrop: floor, a curve, then wall.
    const wall = new Shape().grid(40, 2, '#fff', (u, v) => {
      const d = u * 34 - 12, bend = clamp(d / (PI * 1.5)) * PI / 2;
      const z = d < 0 ? -1 - d : -1 - 3 * sin(bend), y = d < 0 ? 0 : 3 * (1 - cos(bend)) + max(0, d - PI * 1.5);
      return [(v - 0.5) * 60, y, z];
    });
    const backdrop = mesh(wall.build(), new THREE.MeshStandardMaterial({ color: '#dcb3b9', roughness: 0.95, side }));
    backdrop.castShadow = false;
    scene.add(backdrop, pivot);
    const satin = new THREE.MeshPhysicalMaterial({ vertexColors, roughness: 0.38, anisotropy: 0.75, anisotropyRotation: PI / 2, sheen: 0.4, sheenRoughness: 0.4, side });
    // Each stage has its own paper, so a small photo never recolours the big one.
    const papers = new Map([mats.kraft, mats.paper, mats.tissue, mats.pale].map(m => [m, likeness(m)]));
    const prints = new Map([...papers.keys()].map(m => [m, printed(m)]));
    const fillers = { net: likeness(mats.net), petals: likeness(mats.petals) };
    return { scene, pivot, key, sky, backdrop, satin, papers, prints, fillers };
  }
  const main = stage(), small = stage();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 80);

  const blooms = new Map();
  function bloom(kind, hex, small) {
    const id = kind + hex + small;
    if (!blooms.has(id)) {
      seed = 1 + kind.length * 97 + kind.charCodeAt(0); // the same flower every time
      coarse = small;
      const s = new Shape();
      FLOWERS[kind](s, hex);
      flyaways(s, kind === 'Leaves' ? GREEN : hex, (kind === 'Leaves' ? 60 : 260) / (small ? 4 : 1));
      if (kind !== 'Leaves') rounds(s, GREEN, { r: { Sunflower: 0.22, Carnation: 0.14 }[kind] || 0.11, h: kind === 'Carnation' ? 0.26 : 0.13, sign: -1 });
      blooms.set(id, s.build());
    }
    return blooms.get(id);
  }
  const knitted = geometry => { const m = mesh(geometry, yarn), f = mesh(geometry, fluff); f.castShadow = false; m.add(f); return m; };
  function stemMesh(curve, r = 0.034) {
    const tube = new THREE.TubeGeometry(curve, 24, r, 10), c = new THREE.Color(GREEN), n = tube.attributes.position.count, uv = tube.attributes.uv;
    tube.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    for (let k = 0; k < n; k++) uv.setXY(k, uv.getY(k), uv.getX(k) * 26);
    const m = knitted(tube);
    m.userData.own = true;
    return m;
  }
  const wraps = Object.fromEntries(Object.entries(WRAPS).map(([name, w]) => {
    const g = new THREE.Group();
    seed = 11;
    w.build((shape, material, shadows) => g.add(mesh(shape.build(), material, shadows)), mats);
    return [name, g];
  }));
  const fillerParts = new Map();
  function fillerGeometry(wrap, filler) {
    const id = wrap === 'Cone' ? 'Cone' + filler : filler === 'Net' ? filler : wrap + filler;
    if (!fillerParts.has(id)) {
      seed = 31;
      const made = filler === 'Net' ? { net: netShape(wrap === 'Cone') } : babysBreath(WRAPS[wrap].disc, wrap === 'Cone');
      fillerParts.set(id, Object.fromEntries(Object.entries(made).map(([name, shape]) => [name, shape.build()])));
    }
    return fillerParts.get(id);
  }
  const bowGeometry = bowShape(), beltGeometry = beltShape();
  const empty = pivot => { pivot.traverse(o => { if (o.userData.own) o.geometry.dispose(); }); pivot.clear(); };

  function fill({ pivot, satin, backdrop, papers, prints, fillers }, { stems, wrap, wrapColour, ribbon, filler, fillerColour }) {
    empty(pivot);
    const { disc, bow, floor, view } = WRAPS[wrap], up = new THREE.Vector3(0, 1, 0), t = rad(disc.tilt);
    const paper = wraps[wrap].clone(); // a clone, because the picture stage may use the same wrap
    const print = wrapColour === 'newspaper', skins = print ? prints : papers;
    for (const part of paper.children) part.material = skins.get(part.material) || part.material;
    const { r: red, g: green, b: blue } = new THREE.Color(print ? '#fff' : wrapColour), dark = 0.21 * red + 0.72 * green + 0.07 * blue < 0.05;
    skins.forEach((m, base) => { m.color.set(print ? '#fff' : wrapColour); m.opacity = dark || print ? 1 : base.opacity; }); // black paper lets no light through
    skins.get(mats.pale).color.lerp(new THREE.Color('#fff'), dark ? 0.06 : 0.6);
    pivot.add(paper);
    if (filler !== 'None') {
      const parts = fillerGeometry(wrap, filler);
      fillers.net.color.set(fillerColour);
      fillers.petals.color.set(fillerColour);
      if (parts.net) pivot.add(mesh(parts.net, fillers.net, false));
      else pivot.add(mesh(parts.stems, mats.stalks), mesh(parts.blossoms, fillers.petals));
    }
    backdrop.position.y = floor;
    satin.color.set(ribbon);
    const b = mesh(bowGeometry, satin), belt = mesh(beltGeometry, satin);
    b.position.set(0, bow.y, bow.z); b.scale.setScalar(bow.size);
    belt.position.y = bow.y; belt.scale.set(bow.z - 0.01, bow.size, bow.z - 0.01);
    pivot.add(b, belt);

    seed = 23;
    const spots = stems.length ? arrange(stems.map(([k]) => k), disc.R, disc.most) : [];
    stems.forEach(([kind, hex], i) => {
      const { x, y, r } = spots[i], far = min(1, Math.hypot(x, y) / disc.R), jx = rnd() - 0.5, jy = rnd() - 0.5, jz = rnd() - 0.5;
      const face = new THREE.Vector3(x * 0.75 + jx * 0.22, cos(t) + y * 0.4 + jy * 0.18, sin(t) + 0.22 - y * 0.15).normalize();
      const head = new THREE.Vector3(x, disc.y + y * sin(t), disc.z - y * cos(t));
      head.addScaledVector(new THREE.Vector3(0, cos(t), sin(t)), disc.rise * (1 - 1.3 * far * far) + jz * 0.1 - 0.06);
      const scale = r / KINDS[kind].reach;
      if (kind === 'Tulip') { face.lerp(up, 0.35).normalize(); head.addScaledVector(face, -0.3 * scale); }
      const m = knitted(bloom(kind, hex, true));
      m.position.copy(head);
      m.quaternion.setFromUnitVectors(up, face);
      m.rotateY(i * 2.4 + jx);
      m.scale.setScalar(scale);
      const leaf = knitted(bloom('Leaves', '', true));
      leaf.position.copy(head).addScaledVector(face, -0.05);
      leaf.quaternion.setFromUnitVectors(up, face);
      leaf.rotateY(Math.atan2(x, -y) + jz * 2);
      leaf.scale.setScalar(max(0.45, r * 1.7));
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x * 0.06, 0, 0), head.clone().addScaledVector(face, -0.7), head.clone().addScaledVector(face, -0.04));
      pivot.add(m, leaf, stemMesh(curve));
    });
    return view;
  }

  /* ---------- exposures ---------- */
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheetOfFilm = new THREE.PlaneGeometry(2, 2);
  const filmVertex = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const adder = new THREE.ShaderMaterial({
    uniforms: { film: { value: null }, weight: { value: 1 } }, vertexShader: filmVertex, fragmentShader: 'uniform sampler2D film; uniform float weight; varying vec2 at; void main() { gl_FragColor = vec4(min(texture2D(film, at).rgb, vec3(6.0)) * weight, 1.0); }',
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
  });
  const print = new THREE.ShaderMaterial({
    uniforms: { film: { value: null }, count: { value: 1 } }, vertexShader: filmVertex, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D film; uniform float count; varying vec2 at;
      void main() {
        vec2 d = at - 0.5;
        gl_FragColor = vec4(texture2D(film, at).rgb / count * (1.0 - 0.45 * dot(d, d)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const quad = new THREE.Mesh(sheetOfFilm, adder), quadScene = new THREE.Scene();
  quad.frustumCulled = false;
  quadScene.add(quad);
  const film = () => ({
    one: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }),
    sum: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), count: 0, shots: 0,
  });
  const mainFilm = film(), smallFilm = film();

  const hemi = new THREE.Vector3(), tip = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.1, 0.86, 0.5).normalize());
  // steady: lamps, grain and fibres stay put, so nothing flickers while the bouquet turns.
  function expose(set, f, w, h, aimCamera, weight = 1, steady = false, refresh = true) {
    if (f.one.width !== w || f.one.height !== h) { f.one.setSize(w, h); f.sum.setSize(w, h); f.count = 0; }
    if (!f.count) f.shots = 0;
    const first = !f.count, i = ++f.shots, H = b => halton(i, b);
    f.count += weight;
    const a = H(3) * 2 * PI, d = steady ? 0 : sqrt(H(2)) * 1.9;
    set.key.position.set(-5 + d * cos(a), 8 + d * sin(a) * 0.6, 6.5 + d * sin(a));
    const y = H(5), ring = sqrt(1 - y * y), b = H(7) * 2 * PI;
    if (steady) hemi.set(0.5, 0.75, 0.6).normalize(); else hemi.set(ring * cos(b), y, ring * sin(b)).applyQuaternion(tip);
    set.sky.position.copy(hemi).multiplyScalar(11).add(set.sky.target.position);
    set.sky.intensity = steady ? STEADY_SKY : SKY;
    shot.value = steady ? -1 : i % 64;
    fuzz.value = H(11);
    fluff.visible = !steady; // loose fibres are too fine to see in motion
    aimCamera();
    set.key.shadow.needsUpdate = set.sky.shadow.needsUpdate = refresh;
    camera.setViewOffset(w, h, H(13) - 0.5, H(17) - 0.5, w, h);
    renderer.setRenderTarget(f.one);
    renderer.render(set.scene, camera);
    camera.clearViewOffset();
    quad.material = adder;
    adder.uniforms.film.value = f.one.texture;
    adder.uniforms.weight.value = weight;
    renderer.setRenderTarget(f.sum);
    if (first) renderer.clear();
    renderer.autoClear = false;
    renderer.render(quadScene, flat);
    renderer.autoClear = true;
    renderer.setRenderTarget(null);
  }
  function develop(f) {
    quad.material = print;
    print.uniforms.film.value = f.sum.texture;
    print.uniforms.count.value = f.count;
    renderer.render(quadScene, flat);
  }

  function aim(view, aspect, tilt) {
    // Fit the height, or the width when the box is narrow.
    const d = max(view.h, view.w / aspect) / 2 / Math.tan(rad(camera.fov / 2));
    camera.aspect = aspect;
    camera.position.set(0, view.y + d * sin(tilt), d * cos(tilt));
    camera.lookAt(0, view.y, 0);
    camera.updateProjectionMatrix();
  }

  /* drawing only when something changes, to spare phone batteries */
  const TILT = [0.03, 1];
  let view = WRAPS.Cone.view, turn = 0, turnTo = 0, tilt = 0.2, tiltTo = 0.2, frame = 0, last = 0, pace = 4;
  const jobs = [];
  function fit() {
    const ratio = min(devicePixelRatio, 2), w = Math.floor(canvas.clientWidth * ratio), h = Math.floor(canvas.clientHeight * ratio);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { renderer.setSize(w, h, false); mainFilm.count = 0; }
    return w && h;
  }
  function step(now) {
    frame = 0;
    const moving = abs(turnTo - turn) + abs(tiltTo - tilt) > 0.002;
    // Take fewer exposures per frame on slow devices, more on fast ones.
    if (now - last < 200) pace = clamp(pace + (now - last > 30 ? -1 : now - last < 19 ? 0.25 : 0), 1, 8);
    last = now;
    if (moving) { turn += (turnTo - turn) * 0.16; tilt += (tiltTo - tilt) * 0.16; mainFilm.count = 0; } else { turn = turnTo; tilt = tiltTo; }
    if (fit() && mainFilm.count < EXPOSURES) {
      main.pivot.rotation.y = turn;
      const w = canvas.width, h = canvas.height;
      const shots = Math.floor(pace), look = () => aim(view, w / h, tilt);
      // A new picture starts with a steady shot that counts for ten, and the finer ones melt into it.
      if (!mainFilm.count) { const n = min(3, shots); for (let k = 0; k < n; k++) expose(main, mainFilm, w, h, look, 10 / n, true, !k); }
      else for (let k = 0; k < shots; k++) expose(main, mainFilm, w, h, look);
      develop(mainFilm);
    } else if (jobs.length) picture(jobs[0]);
    if (moving || mainFilm.count < EXPOSURES && canvas.clientWidth || jobs.length) frame = requestAnimationFrame(step);
  }
  const go = () => { if (!frame) frame = requestAnimationFrame(step); };
  const redraw = () => { mainFilm.count = 0; go(); };
  new ResizeObserver(go).observe(canvas);
  canvas.addEventListener('webglcontextrestored', redraw);

  // Small photos for the choice buttons, taken one after another with the same lamps.
  function picture(job) {
    const { width: w, height: h } = job.target;
    if (!job.ready) { job.view = job.prepare(); job.ready = true; smallFilm.count = 0; }
    for (let k = 0; k < Math.floor(pace) * 2; k++) expose(small, smallFilm, w, h, job.view);
    if (smallFilm.count < 56) return;
    jobs.shift();
    const taken = mainFilm.count;
    renderer.setSize(w, h, false);
    develop(smallFilm);
    job.target.getContext('2d').drawImage(canvas, 0, 0);
    fit();
    if (mainFilm.sum.width === canvas.width && mainFilm.sum.height === canvas.height) { mainFilm.count = taken; develop(mainFilm); }
  }
  function queue(target, prepare) {
    const old = jobs.findIndex(j => j.target === target);
    if (old >= 0) jobs.splice(old, 1);
    jobs.push({ target, prepare });
    go();
  }

  let held = null;
  canvas.addEventListener('pointerdown', e => { held = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!held) return;
    turnTo += (e.clientX - held[0]) * 0.011;
    tiltTo = clamp(tiltTo + (e.clientY - held[1]) * 0.006, ...TILT);
    held = [e.clientX, e.clientY];
    go();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { held = null; });
  canvas.addEventListener('keydown', e => {
    const by = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key];
    if (!by) return;
    e.preventDefault();
    turnTo += by[0]; tiltTo = clamp(tiltTo + by[1], ...TILT);
    go();
  });

  return {
    show(design) { view = fill(main, design); redraw(); },
    pictureFlower(target, kind, hex) {
      queue(target, () => {
        const { pivot, backdrop } = small, tulip = kind === 'Tulip', up = new THREE.Vector3(0, 1, 0);
        empty(pivot);
        backdrop.position.y = -1.7;
        const face = new THREE.Vector3(0.12, tulip ? 0.95 : 0.55, tulip ? 0.3 : 0.83).normalize(), m = knitted(bloom(kind, hex, false)), leaf = knitted(bloom('Leaves', '', false));
        m.quaternion.setFromUnitVectors(up, face);
        m.scale.setScalar(0.5 / KINDS[kind].reach * (tulip ? 0.66 : 1));
        const base = new THREE.Vector3(-0.1, -1.7, -0.15);
        const curve = new THREE.QuadraticBezierCurve3(base, face.clone().multiplyScalar(-0.6), face.clone().multiplyScalar(-0.04));
        leaf.position.copy(curve.getPoint(0.62));
        leaf.rotation.set(0.5, 0.9, 0);
        leaf.scale.setScalar(0.8);
        pivot.position.set(0, 0, 0);
        pivot.add(m, leaf, stemMesh(curve, 0.032));
        return () => {
          camera.aspect = target.width / target.height;
          camera.position.set(0, 0.35, 3.7); camera.lookAt(0, tulip ? 0.2 : -0.13, 0); camera.updateProjectionMatrix();
        };
      });
    },
    // close: look at the flowers only, to show what is around them.
    pictureWrap(target, design, close) {
      queue(target, () => {
        const v = fill(small, design), { disc } = WRAPS[design.wrap];
        return () => aim(close ? { y: disc.y + 0.12, h: 2.7, w: 2.9 } : v, target.width / target.height, 0.2);
      });
    },
  };
}
