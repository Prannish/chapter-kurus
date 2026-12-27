// The 3D bouquet. Everything is modelled in code: crochet blooms, three wraps and a satin bow.
// vendor/three.min.js is three.js 0.187.0 cut down to the names used here: after using a new THREE.* name, rebuild it
// with esbuild (--bundle --minify --format=esm) from a file that re-exports those names.
// The ribbon knot sits at 0,0,0, the front of the bouquet faces +z, and flowers grow towards +y.
import * as THREE from './vendor/three.min.js?v=2';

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

const STITCH = 0.038, PER = 6, TILE = PER * STITCH; // one texture tile holds 6 x 6 stitches
function yarnTextures() {
  const N = 384, S = N / PER, h = new Float32Array(N * N), tone = new Float32Array(N * N);
  const even = Array.from({ length: PER * PER }, () => [wobble(0.14), rnd() * 5 - 2.5, rnd() * 0.24 - 0.12, wobble(0.06)]);
  // Each stitch is a V of two fat strands, and every strand shows the twist of its plies.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let top = 0, shade = 1;
    for (let oy = -1; oy <= 1; oy++) {
      const row = Math.floor(y / S) - oy, [size, dx, da, c] = even[((row + PER) % PER) * PER + Math.floor(x / S)];
      for (const side of [-1, 1]) {
        const px = (x % S) - S / 2 - side * 15 - dx, py = (y % S) - S / 2 + oy * S;
        const a = side * 0.52 + da, lx = px * cos(a) + py * sin(a), ly = -px * sin(a) + py * cos(a);
        const d = (lx / (17 * size)) ** 2 + (ly / 43) ** 2;
        if (d >= 1) continue;
        const z = sqrt(1 - d) * (0.84 + 0.16 * abs(sin((ly + lx * 1.3) * 0.36)));
        if (z > top) { top = z; shade = c; }
      }
    }
    h[y * N + x] = top; tone[y * N + x] = shade;
  }
  return {
    map: canvasTexture(N, (x, y) => { const v = min(255, 244 * tone[y * N + x] * (0.42 + 0.58 * smooth(0, 0.8, h[y * N + x])) * (0.93 + 0.07 * rnd())); return [v, v, v, 255]; }, true),
    normalMap: normalTexture(N, h, 6),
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
      this.pos.push(x, y, z); this.uv.push(u, v); this.col.push(c.r * k, c.g * k, c.b * k);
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

// Petal outlines: half the width at each point along the length.
const round = (W, base = 0.45, peak = 0.62) => u => 0.004 + W * (u < peak ? lerp(base, 1, smooth(0, peak, u)) : sqrt(max(0, 1 - ((u - peak) / (1 - peak)) ** 2)));
const pointed = (W, base = 0.3, peak = 0.45) => u => 0.004 + W * (u < peak ? lerp(base, 1, smooth(0, peak, u)) : max(0, 1 - ((u - peak) / (1 - peak)) ** 1.7));

// A padded petal. angle(u) is its slope from flat (0) to upright (90 degrees) along its length.
function petal(shape, colour, { len, width, angle, cup = 0, thick = 0.024, r0 = 0.05, y0 = 0, turn = 0, wave = 0, rib = 0 }) {
  const rows = 24, spine = [[r0, y0]], off = rad((rnd() - 0.5) * 12), size = wobble(0.07), wide = wobble(0.07);
  const sway = (rnd() - 0.5) * 0.12, phase = rnd() * 6, tone = wobble(0.05);
  turn += (rnd() - 0.5) * 0.12; len *= size;
  const slope = u => angle(u) + off * u;
  for (let i = 1; i <= rows; i++) {
    const a = slope((i - 0.5) / rows), [r, y] = spine[i - 1];
    spine.push([r + cos(a) * len / rows, y + sin(a) * len / rows]);
  }
  shape.grid(rows, 20, colour, (u, v) => {
    const [r, y] = spine[Math.round(u * rows)], a = slope(u), t = v * 2 * PI, w = width(u) * wide * (1 + 0.025 * sin(u * len / STITCH * 2 * PI));
    const X = w * cos(t), edge = abs(cos(t));
    const n = cup * X * X + wave * sin(u * 9 + phase) * (X / 0.15)
      + thick * min(1, w / 0.05) * sin(t) * (0.8 + 0.7 * edge ** 3) - rib * Math.exp(-((X / 0.022) ** 2)) * sin(PI * min(1, u * 1.1));
    const R = r - sin(a) * n, Y = y + cos(a) * n, side = X + sway * u * u * len;
    return [R * sin(turn) + side * cos(turn), Y, R * cos(turn) - side * sin(turn), X / TILE, u * len / TILE, tone * lerp(0.7, 1, smooth(0, 0.5, u))];
  });
}
const petals = (s, c, n, o, shift = 0) => { for (let i = 0; i < n; i++) petal(s, c, { ...o, turn: (i + shift) * 2 * PI / n }); };

// A crocheted strip rolled up from the middle outwards.
function rolled(shape, colour, { turns, steps, len, tilt, scallop, ruffle = 0, thick = 0.016, spread, lift }) {
  const M = 8;
  shape.grid(turns * steps, M * 2, colour, (p, q) => {
    const phi = p * turns * 2 * PI, t = 1 - abs(1 - 2 * q), side = q < 0.5 ? 1 : -1;
    const frill = sin(phi * 7.3) + 0.5 * sin(phi * 11.9 + 2);
    const L = len(p) * scallop(phi, p), a = tilt(p, t) + ruffle * frill * t * t * (0.4 + p);
    const mid = tilt(p, t * 0.5), n = side * thick * sqrt(max(0, 1 - t ** 8));
    const r = 0.015 + spread * p + cos(mid) * L * t - sin(a) * n + cos(a) * L * t * 0.12;
    const y = lift * (1 - p) + sin(mid) * L * t + cos(a) * n + ruffle * 0.08 * frill * t * t;
    return [r * sin(phi), y, r * cos(phi), phi * (0.12 + spread * p) / TILE, t * L / TILE, lerp(0.6, 1, t ** 1.2)];
  });
}

// A crocheted button worked in rounds; bumps stand for the bobbles of a flower centre.
function dome(shape, colour, r, h, y0 = 0, { bottom = 0.5, x = 0, z = 0, bumps = 0 } = {}) {
  shape.grid(bumps ? 30 : 12, bumps ? 60 : 24, colour, (u, v) => {
    const a = u * PI * bottom, b = v * 2 * PI, k = 1 + bumps * sin(u * 5 * 2 * PI);
    return [x + r * k * sin(a) * sin(b), y0 + h * k * cos(a), z + r * k * sin(a) * cos(b), v * Math.max(1, Math.round(2 * PI * r / TILE)), -u * r * 1.6 / TILE, lerp(1, 0.8, u) * (1 + bumps * 3 * sin(u * 5 * 2 * PI))];
  });
}
function rod(shape, colour, from, to, r) {
  shape.grid(8, 8, colour, (u, v) => {
    const a = -v * 2 * PI, bend = sin(u * PI) * 0.03;
    return [lerp(from[0], to[0], u) + r * cos(a), lerp(from[1], to[1], u) + bend, lerp(from[2], to[2], u) + r * sin(a)];
  });
}

/* ---------- flowers ---------- */
const GREEN = '#5c8a40';
// reach: how far the bloom spreads in its own units. size: how big it is next to the others.
const KINDS = {
  Rose: { reach: 0.5, size: 1 }, Sunflower: { reach: 0.56, size: 1.12 }, Tulip: { reach: 0.3, size: 0.66 },
  Lily: { reach: 0.62, size: 1.12 }, Daisy: { reach: 0.48, size: 0.8 }, Carnation: { reach: 0.47, size: 0.92 },
};
const FLOWERS = {
  Rose(s, c) {
    rolled(s, c, { turns: 2.5, steps: 40, spread: 0.06, lift: 0.08, len: p => lerp(0.3, 0.34, p), tilt: (p, t) => rad(lerp(98, 88, p) - 22 * t * p), scallop: phi => 0.9 + 0.1 * abs(sin(phi * 0.8)) });
    const lip = (from, to, out) => u => rad(lerp(from, to, smooth(0, 0.4, u)) - (to - out) * smooth(0.55, 1, u));
    petals(s, c, 3, { len: 0.4, width: round(0.2, 0.5, 0.6), cup: 3, r0: 0.05, y0: 0.02, angle: lip(45, 92, 40) });
    petals(s, c, 4, { len: 0.46, width: round(0.24, 0.45, 0.62), cup: 2.1, r0: 0.07, angle: lip(28, 80, 0) }, 0.3);
    petals(s, c, 5, { len: 0.48, width: round(0.26, 0.42, 0.62), cup: 1.5, r0: 0.09, y0: -0.02, angle: lip(8, 58, -35) }, 0.1);
    petals(s, c, 5, { len: 0.46, width: round(0.26, 0.42, 0.62), cup: 0.9, r0: 0.1, y0: -0.05, angle: lip(-5, 28, -45) }, 0.6);
  },
  Sunflower(s, c) {
    const o = { width: pointed(0.082, 0.55, 0.45), cup: 2, r0: 0.2, rib: 0.014 };
    petals(s, c, 14, { ...o, len: 0.37, angle: u => rad(2 + 10 * u - 26 * u * u), y0: -0.02 });
    petals(s, c, 14, { ...o, len: 0.33, angle: u => rad(30 - 34 * u), y0: 0.02 }, 0.5);
    dome(s, '#5a3320', 0.255, 0.13, 0.01, { bumps: 0.03 });
    dome(s, '#3d2114', 0.12, 0.045, 0.11, { bumps: 0.03 });
  },
  Tulip(s, c) {
    const o = { width: round(0.235, 0.5, 0.45), thick: 0.026, r0: 0.02, rib: 0.012 };
    petals(s, c, 3, { ...o, len: 0.78, cup: 1.9, angle: u => rad(lerp(15, 101, smooth(0, 0.42, u))) });
    petals(s, c, 3, { ...o, len: 0.8, cup: 1.5, angle: u => rad(lerp(0, 99, smooth(0, 0.45, u)) - 30 * smooth(0.72, 1, u)) }, 0.5);
  },
  Lily(s, c) {
    const o = { width: pointed(0.14, 0.32, 0.5), r0: 0.03, wave: 0.014, rib: 0.026, cup: 1.5 };
    petals(s, c, 3, { ...o, len: 0.76, angle: u => rad(58 - 100 * u ** 1.5) });
    petals(s, c, 3, { ...o, len: 0.72, angle: u => rad(66 - 92 * u ** 1.6), y0: 0.02 }, 0.5);
    for (let i = 0; i < 6; i++) {
      const a = i * PI / 3 + 0.3, k = 0.13 * wobble(0.25), tip = [k * sin(a), 0.42 * wobble(0.1), k * cos(a)];
      rod(s, '#c5cf83', [0, 0.05, 0], tip, 0.011);
      dome(s, '#7a3b1c', 0.024, 0.045, tip[1] + 0.02, { bottom: 1, x: tip[0], z: tip[2] });
    }
  },
  Daisy(s, c) {
    petals(s, c, 10, { len: 0.36, r0: 0.11, cup: 1.4, thick: 0.032, rib: 0.012, width: round(0.108, 0.5, 0.66), angle: u => rad(20 - 34 * u) });
    dome(s, '#f2b21a', 0.17, 0.12, 0.01, { bumps: 0.035 });
  },
  Carnation(s, c) {
    rolled(s, c, {
      turns: 5, steps: 84, spread: 0.13, lift: 0.14, ruffle: 0.45, len: p => lerp(0.24, 0.4, p) * (1 - 0.75 * smooth(0.96, 1, p)),
      tilt: (p, t) => rad(lerp(94, 24, p) - 26 * t * p), scallop: phi => 0.93 + 0.07 * sin(phi * 21),
    });
  },
  Leaves(s) {
    for (const [turn, len] of [[0, 0.62], [2.3, 0.52]]) petal(s, GREEN, { turn, len, r0: 0.05, y0: -0.08, cup: 1.6, thick: 0.018, rib: 0.03, wave: 0.02, width: pointed(0.13, 0.25, 0.42), angle: u => rad(26 - 62 * u) });
  },
};

/* ---------- wrapping ---------- */
// Paper cones open wider at the front than the back, so the flowers face you.
const lean = az => rad(33 + 10 * cos(az));
const gather = az => 0.5 * sin(az * 13) + 0.3 * sin(az * 21 + 1) + 0.2 * sin(az * 34 + 2); // pleats where the ribbon pulls tight
function sheet(shape, colour, { az, half, L, drop = 0.3, flare = 0.12, out = 0, curl = 0.1, from = 0, to = 1 }) {
  shape.grid(from ? 1 : 30, 44, colour, (q, j) => {
    const v = j * 2 - 1, u = lerp(from, to, q), s = u * L * (1 - drop * abs(v));
    const phi = rad(az) + rad(half) * v * lerp(1.25, 1, u), a = lean(phi) + flare * u * u;
    const pleat = gather(phi) * 0.045 * smooth(0, 0.12, u) * (1 - smooth(0.1, 0.75, u));
    // Long shallow folds, and side edges that roll back like bent paper.
    const r = 0.13 + out + s * sin(a) + pleat + 0.03 * u * sin(v * 4.5 + az) + 0.012 * u * sin(v * 11 + az * 2) + curl * u * abs(v) ** 5;
    return [r * sin(phi), s * cos(a) - curl * 0.4 * u * abs(v) ** 5, r * cos(phi), v * half / 30, u * L * 0.7, lerp(0.85, 1, smooth(0, 0.5, u))];
  });
}
function skirt(shape, colour, { drop, r1, from = 0, grow = 0 }) {
  shape.grid(from ? 1 : 22, 144, colour, (q, j) => {
    const u = lerp(from, 1, q), a = j * 2 * PI;
    const r = lerp(0.15, r1, smooth(-0.2, 0.85, u)) * (1 + 0.1 * u * sin(a * 4 + 0.6) + 0.045 * u * sin(a * 7 + 2)) + gather(a) * 0.05 * smooth(0, 0.1, u) * (1 - smooth(0.15, 0.9, u)) + grow;
    return [r * sin(a), -u * drop, r * cos(a), j * 4, u, lerp(0.85, 1, smooth(0, 0.4, u))];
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
        return [r * sin(phi), y, r * cos(phi), v * 4, u * 2, lerp(0.85, 1, smooth(0.15, 0.5, u))];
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
      const s = new Shape(), gold = new Shape(), net = new Shape();
      [[180, 40, 3.2, 0.06, 0], [138, 38, 3.12, 0.1, 0.02], [222, 38, 3.12, 0.1, 0.02], [100, 36, 2.8, 0.16, 0.035], [260, 36, 2.8, 0.16, 0.035],
        [64, 36, 2.3, 0.12, 0.05], [296, 36, 2.3, 0.12, 0.05], [30, 36, 1.8, 0.05, 0.065], [330, 36, 1.8, 0.05, 0.075], [0, 40, 1.3, 0.1, 0.095]]
        .forEach(([az, half, L, flare, out]) => {
          const o = { az, half, L, flare, out, drop: 0.3, curl: 0.09 };
          sheet(s, '#ffffff', o);
          for (const side of [-0.006, 0.006]) sheet(gold, '#fff', { ...o, out: out + side, from: 1 - 0.07 / L, to: 1.003 });
        });
      skirt(s, '#ffffff', { drop: 1.45, r1: 0.52 });
      skirt(gold, '#fff', { drop: 1.45, r1: 0.52, from: 0.965, grow: 0.007 });
      net.grid(14, 200, '#fff', (q, v) => {
        const u = lerp(0.4, 1, q), phi = v * 2 * PI, a = lean(phi) + rad(0.5) + 0.045 * u * sin(phi * 17) + 0.025 * u * sin(phi * 29), L = 2.1 - 0.62 * cos(phi) + 0.06 * sin(phi * 17);
        return [(0.1 + u * L * sin(a)) * sin(phi), u * L * cos(a), (0.1 + u * L * sin(a)) * cos(phi), v * 12, u * 3.2];
      });
      add(s, m.paper); add(gold, m.gold); add(net, m.net, false);
    },
  },
};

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
const EXPOSURES = 80;

export function createBouquet(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.35;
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
      p.fragmentShader = GRAIN + p.fragmentShader.replace('#include <alphatest_fragment>', `if (grain() > diffuseColor.a) discard;\ndiffuseColor.a = 1.0;`);
    };
    material.customProgramCacheKey = () => 'see-through';
    return material;
  };
  // clone() leaves out shader changes, so carry them over.
  const likeness = m => Object.assign(m.clone(), { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey });
  const crease = creaseTexture(), weak = k => new THREE.Vector2(k, k);
  const yarnMaps = yarnTextures(), fibres = fibreTexture();
  const yarn = new THREE.MeshStandardMaterial({ ...yarnMaps, vertexColors, roughness: 1, side, normalScale: weak(0.9) });
  // Loose fibres: the same flower drawn slightly larger, kept only where a fibre grows.
  const fluff = new THREE.MeshStandardMaterial({ map: yarnMaps.map, vertexColors, roughness: 1, side });
  fluff.onBeforeCompile = p => {
    Object.assign(p.uniforms, { fuzz, fibres: { value: fibres } });
    p.vertexShader = 'uniform float fuzz;\n' + p.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * fuzz * 0.03;');
    p.fragmentShader = 'uniform float fuzz;\nuniform sampler2D fibres;\n' + p.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\nif (texture2D(fibres, vMapUv * 1.3 + fuzz * 0.03).r < 0.6 + 0.4 * fuzz) discard;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb, 0.7) * 1.08;');
  };
  const mats = {
    kraft: new THREE.MeshStandardMaterial({ map: kraftTexture(), normalMap: crease, normalScale: weak(0.35), vertexColors, roughness: 0.82, side }),
    paper: seeThrough(new THREE.MeshStandardMaterial({ normalMap: crease, normalScale: weak(0.22), vertexColors, roughness: 0.5, opacity: 0.93, side })),
    tissue: seeThrough(new THREE.MeshStandardMaterial({ normalMap: crease, normalScale: weak(0.3), vertexColors, roughness: 0.55, opacity: 0.94, side })),
    gold: new THREE.MeshStandardMaterial({ color: '#d9a441', vertexColors, metalness: 0.75, roughness: 0.32, side }),
    net: seeThrough(new THREE.MeshStandardMaterial({ map: netTexture(), vertexColors, roughness: 0.5, emissive: '#fff', emissiveIntensity: 0.12, side })),
  };
  mats.pale = likeness(mats.tissue);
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
      l.shadow.mapSize.set(1024, 1024);
      Object.assign(l.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 1, far: 22 });
      l.shadow.bias = -0.0012;
      l.target.position.y = 0.9;
      scene.add(l, l.target);
      return l;
    };
    const key = lamp('#fff3e4', 2.1), sky = lamp('#fdf3f6', 1.9);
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
    return { scene, pivot, key, sky, backdrop, satin, papers };
  }
  const main = stage(), small = stage();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 80);

  const blooms = new Map();
  function bloom(kind, hex) {
    const id = kind + hex;
    if (!blooms.has(id)) {
      seed = 1 + kind.length * 97 + kind.charCodeAt(0); // the same flower every time
      const s = new Shape();
      FLOWERS[kind](s, hex);
      if (kind !== 'Leaves') dome(s, GREEN, kind === 'Sunflower' ? 0.2 : 0.1, -0.13, 0.0);
      blooms.set(id, s.build());
    }
    return blooms.get(id);
  }
  const knitted = geometry => { const m = mesh(geometry, yarn), f = mesh(geometry, fluff); f.castShadow = false; m.add(f); return m; };
  function stemMesh(curve, r = 0.034) {
    const tube = new THREE.TubeGeometry(curve, 24, r, 10), c = new THREE.Color(GREEN), n = tube.attributes.position.count, uv = tube.attributes.uv;
    tube.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    for (let k = 0; k < n; k++) uv.setXY(k, uv.getY(k), uv.getX(k) * 9);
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
  const bowGeometry = bowShape(), beltGeometry = beltShape();
  const empty = pivot => { pivot.traverse(o => { if (o.userData.own) o.geometry.dispose(); }); pivot.clear(); };

  function fill({ pivot, satin, backdrop, papers }, { stems, wrap, wrapColour, ribbon }) {
    empty(pivot);
    const { disc, bow, floor, view } = WRAPS[wrap], up = new THREE.Vector3(0, 1, 0), t = rad(disc.tilt);
    const paper = wraps[wrap].clone(); // a clone, because the picture stage may use the same wrap
    for (const part of paper.children) part.material = papers.get(part.material) || part.material;
    const { r: red, g: green, b: blue } = new THREE.Color(wrapColour), dark = 0.21 * red + 0.72 * green + 0.07 * blue < 0.05;
    papers.forEach((m, base) => { m.color.set(wrapColour); m.opacity = dark ? 1 : base.opacity; }); // black paper lets no light through
    papers.get(mats.pale).color.lerp(new THREE.Color('#fff'), dark ? 0.06 : 0.6);
    pivot.add(paper);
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
      const m = knitted(bloom(kind, hex));
      m.position.copy(head);
      m.quaternion.setFromUnitVectors(up, face);
      m.rotateY(i * 2.4 + jx);
      m.scale.setScalar(scale);
      const leaf = knitted(bloom('Leaves', ''));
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
    uniforms: { film: { value: null } }, vertexShader: filmVertex, fragmentShader: 'uniform sampler2D film; varying vec2 at; void main() { gl_FragColor = vec4(min(texture2D(film, at).rgb, vec3(6.0)), 1.0); }',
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
    one: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }),
    sum: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), count: 0,
  });
  const mainFilm = film(), smallFilm = film();

  const hemi = new THREE.Vector3(), tip = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.1, 0.86, 0.5).normalize());
  function expose(set, f, w, h, aimCamera) {
    if (f.one.width !== w || f.one.height !== h) { f.one.setSize(w, h); f.sum.setSize(w, h); f.count = 0; }
    const i = ++f.count, H = b => halton(i, b);
    const a = H(3) * 2 * PI, d = sqrt(H(2)) * 1.9;
    set.key.position.set(-5 + d * cos(a), 8 + d * sin(a) * 0.6, 6.5 + d * sin(a));
    const y = H(5), ring = sqrt(1 - y * y), b = H(7) * 2 * PI;
    hemi.set(ring * cos(b), y, ring * sin(b)).applyQuaternion(tip);
    set.sky.position.copy(hemi).multiplyScalar(11).add(set.sky.target.position);
    shot.value = i % 64;
    fuzz.value = H(11);
    aimCamera();
    camera.setViewOffset(w, h, H(13) - 0.5, H(17) - 0.5, w, h);
    renderer.setRenderTarget(f.one);
    renderer.render(set.scene, camera);
    camera.clearViewOffset();
    quad.material = adder;
    adder.uniforms.film.value = f.one.texture;
    renderer.setRenderTarget(f.sum);
    if (i === 1) renderer.clear();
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
      for (let k = 0; k < Math.floor(pace); k++) expose(main, mainFilm, w, h, () => aim(view, w / h, tilt));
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
    renderer.setSize(w, h, false);
    develop(smallFilm);
    job.target.getContext('2d').drawImage(canvas, 0, 0);
    fit();
    if (mainFilm.sum.width === canvas.width && mainFilm.sum.height === canvas.height) { mainFilm.count = EXPOSURES; develop(mainFilm); }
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
        const face = new THREE.Vector3(0.12, tulip ? 0.95 : 0.55, tulip ? 0.3 : 0.83).normalize(), m = knitted(bloom(kind, hex)), leaf = knitted(bloom('Leaves', ''));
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
    pictureWrap(target, design) {
      queue(target, () => { const v = fill(small, design); return () => aim(v, target.width / target.height, 0.2); });
    },
  };
}
