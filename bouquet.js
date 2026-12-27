// The 3D bouquet. Everything is modelled in code: crochet blooms, three wraps and a satin bow.
// vendor/three.min.js is three.js 0.187.0 cut down to the names used here: after using a new THREE.* name, rebuild it
// with esbuild (--bundle --minify --format=esm) from a file that re-exports those names.
// The ribbon knot sits at 0,0,0, the front of the bouquet faces +z, and flowers grow towards +y.
import * as THREE from './vendor/three.min.js';

const { sin, cos, abs, sqrt, min, max, PI } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const rad = d => d * PI / 180;
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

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

const STITCH = 0.05, TILE = 4 * STITCH; // one texture tile holds 4 x 4 stitches
function yarnTextures() {
  const N = 256, S = 64, h = new Float32Array(N * N);
  // Each stitch is a V made of two fat strands, with fine ply lines twisted along them.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let top = 0;
    for (let oy = -1; oy <= 1; oy++) for (const side of [-1, 1]) {
      const px = (x % S) - S / 2 - side * 15, py = (y % S) - S / 2 + oy * S;
      const a = side * 0.5, lx = px * cos(a) + py * sin(a), ly = -px * sin(a) + py * cos(a);
      const d = (lx / 17) ** 2 + (ly / 41) ** 2;
      if (d < 1) top = max(top, sqrt(1 - d) * (0.9 + 0.1 * sin((ly + lx * 1.5) * 0.75)));
    }
    h[y * N + x] = top;
  }
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  return {
    map: canvasTexture(N, (x, y) => { const v = 255 * (0.5 + 0.5 * smooth(0, 0.75, at(x, y))) * (0.94 + 0.06 * rnd()); return [v, v, v, 255]; }, true),
    normalMap: canvasTexture(N, (x, y) => {
      const n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 7, (at(x, y + 1) - at(x, y - 1)) * 7, 1).normalize();
      return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255];
    }),
  };
}
const kraftTexture = () => canvasTexture(256, (x, y) => {
  const n = 0.93 + 0.07 * rnd() + 0.02 * sin(x * 0.9 + sin(y * 0.05) * 3);
  return [205 * n, 154 * n, 104 * n, 255];
}, true);
const netTexture = () => canvasTexture(256, (x, y) => {
  const line = min((x + y) % 16, (x - y + 256) % 16) < 1.6;
  const cell = Math.floor(x / 13) * 57 + Math.floor(y / 11) * 131;
  const speck = (cell * 7919) % 10 < 5 && (x % 13) > 3 && (y % 11) > 3;
  return [255, 255, 255, speck ? 255 : line ? 150 : 0];
}, true);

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

// A padded petal. angle(u) is its slope from flat (0) to upright (90 degrees) along its length.
function petal(shape, colour, { len, width, angle, cup = 0, thick = 0.028, r0 = 0.05, y0 = 0, turn = 0, wave = 0 }) {
  const rows = 14, spine = [[r0, y0]];
  for (let i = 1; i <= rows; i++) {
    const a = angle((i - 0.5) / rows), [r, y] = spine[i - 1];
    spine.push([r + cos(a) * len / rows, y + sin(a) * len / rows]);
  }
  shape.grid(rows, 14, colour, (u, v) => {
    const [r, y] = spine[Math.round(u * rows)], a = angle(u), w = width(u), t = v * 2 * PI;
    const X = w * cos(t), n = cup * X * X + wave * sin(u * 11 + turn * 3) * (X / 0.15) + thick * min(1, w / 0.05) * sin(t);
    const R = r - sin(a) * n, Y = y + cos(a) * n;
    return [R * sin(turn) + X * cos(turn), Y, R * cos(turn) - X * sin(turn), X / TILE, u * len / TILE, lerp(0.62, 1, smooth(0, 0.55, u))];
  });
}

// A crocheted strip rolled up from the middle outwards, which is how yarn roses are made.
function rolled(shape, colour, { turns, steps, len, tilt, scallop, ruffle = 0, thick = 0.018, spread, lift }) {
  const M = 7;
  shape.grid(turns * steps, M * 2, colour, (p, q) => {
    const phi = p * turns * 2 * PI, t = 1 - abs(1 - 2 * q), side = q < 0.5 ? 1 : -1;
    const L = len(p) * scallop(phi, p), a = tilt(p, t) + ruffle * sin(phi * 8) * t * t * (0.4 + p);
    const mid = tilt(p, t * 0.5), n = side * thick * sqrt(max(0, 1 - t ** 8));
    const r = 0.015 + spread * p + cos(mid) * L * t - sin(a) * n + cos(a) * L * t * 0.12;
    const y = lift * (1 - p) + sin(mid) * L * t + cos(a) * n + ruffle * 0.09 * sin(phi * 8) * t * t;
    return [r * sin(phi), y, r * cos(phi), phi * (0.1 + spread * p) / TILE, t * L / TILE, lerp(0.42, 1, t ** 1.4)];
  });
}

function dome(shape, colour, r, h, y0 = 0, bottom = 0.5, x = 0, z = 0) {
  shape.grid(12, 24, colour, (u, v) => {
    const a = u * PI * bottom, b = v * 2 * PI;
    return [x + r * sin(a) * sin(b), y0 + h * cos(a), z + r * sin(a) * cos(b), v * Math.round(2 * PI * r / TILE + 0.5), -u * r * 1.6 / TILE, lerp(1, 0.75, u)];
  });
}

function rod(shape, colour, from, to, r) {
  shape.grid(6, 6, colour, (u, v) => {
    const a = -v * 2 * PI, bend = sin(u * PI) * 0.03;
    return [lerp(from[0], to[0], u) + r * cos(a), lerp(from[1], to[1], u) + bend, lerp(from[2], to[2], u) + r * sin(a)];
  });
}

/* ---------- flowers, each about 1 unit across ---------- */
const GREEN = '#5f8f3e';
const petals = (s, c, n, o, shift = 0) => { for (let i = 0; i < n; i++) petal(s, c, { ...o, turn: (i + shift) * 2 * PI / n }); };
const FLOWERS = {
  Rose(s, c) {
    rolled(s, c, {
      turns: 6, steps: 40, spread: 0.24, lift: 0.2, len: p => lerp(0.22, 0.36, p) * (1 - 0.75 * smooth(0.95, 1, p)),
      tilt: (p, t) => rad(lerp(100, 48, p ** 1.6) - 75 * t * t * (0.25 + 0.75 * p)), scallop: phi => 0.64 + 0.36 * sqrt(abs(sin(phi * 1.29))),
    });
  },
  Sunflower(s, c) {
    const o = { len: 0.33, width: u => 0.082 * sin(PI * min(1, 0.2 + u * 0.8)) ** 0.8 + 0.004, cup: 1.5, r0: 0.2 };
    petals(s, c, 13, { ...o, angle: u => rad(4 - 14 * u), y0: 0 });
    petals(s, c, 13, { ...o, len: 0.28, angle: u => rad(28 - 22 * u), y0: 0.03 }, 0.5);
    dome(s, '#4a2817', 0.25, 0.12, 0.02);
    dome(s, '#6b3d20', 0.13, 0.035, 0.115);
  },
  Tulip(s, c) {
    const o = { width: u => 0.235 * sin(PI * min(1, 0.16 + u * 0.8)) ** 0.75 + 0.006, thick: 0.03, r0: 0.02 };
    petals(s, c, 3, { ...o, len: 0.8, cup: 1.7, angle: u => rad(lerp(15, 100, smooth(0, 0.42, u))) });
    petals(s, c, 3, { ...o, len: 0.84, cup: 1.4, angle: u => rad(lerp(0, 98, smooth(0, 0.45, u)) - 24 * smooth(0.75, 1, u)) }, 0.5);
  },
  Lily(s, c) {
    const o = { width: u => 0.135 * sin(PI * min(1, 0.14 + u * 0.86)) ** 0.8 + 0.004, r0: 0.03, wave: 0.008 };
    petals(s, c, 3, { ...o, len: 0.72, cup: 1.2, angle: u => rad(62 - 105 * u ** 1.5) });
    petals(s, c, 3, { ...o, len: 0.68, cup: 1.2, angle: u => rad(68 - 95 * u ** 1.6), y0: 0.02 }, 0.5);
    for (let i = 0; i < 6; i++) {
      const a = i * PI / 3 + 0.3, tip = [0.15 * sin(a), 0.44, 0.15 * cos(a)];
      rod(s, '#a9bd6a', [0, 0.05, 0], tip, 0.009);
      dome(s, '#5a2a18', 0.026, 0.045, tip[1] + 0.02, 1, tip[0], tip[2]);
    }
  },
  Daisy(s, c) {
    petals(s, c, 9, { len: 0.36, r0: 0.11, cup: 1, thick: 0.045, width: u => 0.004 + 0.125 * (u < 0.62 ? lerp(0.45, 1, smooth(0, 0.62, u)) : sqrt(max(0, 1 - ((u - 0.62) / 0.38) ** 2))), angle: u => rad(16 - 26 * u) });
    dome(s, '#f5b915', 0.18, 0.12, 0.01);
  },
  Carnation(s, c) {
    rolled(s, c, {
      turns: 5, steps: 72, spread: 0.13, lift: 0.14, thick: 0.014, ruffle: 0.6, len: p => lerp(0.24, 0.4, p) * (1 - 0.75 * smooth(0.96, 1, p)),
      tilt: (p, t) => rad(lerp(94, 28, p) - 26 * t * p), scallop: phi => 0.93 + 0.07 * sin(phi * 21),
    });
  },
};

const leaves = s => petals(s, GREEN, 3, { len: 0.62, r0: 0.04, y0: -0.1, cup: 1.4, thick: 0.02, width: u => 0.12 * sin(PI * min(1, 0.1 + u * 0.9)) + 0.004, angle: u => rad(22 - 40 * u) });

/* ---------- wrapping ---------- */
// Paper cones open wider at the front than the back, so the flowers face you.
const lean = az => rad(33 + 10 * cos(az));
function sheet(shape, colour, { az, half, L, drop = 0.3, flare = 0.12, out = 0, from = 0, to = 1 }) {
  shape.grid(from ? 1 : 18, 28, colour, (q, j) => {
    const v = j * 2 - 1, u = lerp(from, to, q), s = u * L * (1 - drop * abs(v));
    const phi = rad(az) + rad(half) * v * lerp(1.25, 1, u), a = lean(phi) + flare * u * u;
    const r = 0.13 + out + s * sin(a) + 0.018 * u * sin(v * 7 + az);
    return [r * sin(phi), s * cos(a), r * cos(phi), v, u, lerp(0.72, 1, smooth(0, 0.6, u))];
  });
}
function skirt(shape, colour, { drop, r1, folds, from = 0, grow = 0 }) {
  shape.grid(from ? 1 : 14, 72, colour, (q, j) => {
    const u = lerp(from, 1, q), a = j * 2 * PI, r = lerp(0.15, r1, smooth(-0.15, 0.75, u)) * (1 + 0.09 * u * sin(a * folds)) + grow;
    return [r * sin(a), -u * drop, r * cos(a), j * 4, u, lerp(0.72, 1, smooth(0, 0.4, u))];
  });
}

const WRAPS = {
  Kraft: {
    disc: { y: 2.5, z: 0.08, R: 0.7, tilt: 52, most: 0.36, rise: 0.2 }, view: { y: 1.22, h: 4.75, w: 2.6 }, bow: { y: 0, z: 0.2, size: 0.62 },
    build(add, m) {
      const s = new Shape();
      // One sheet rolled up; its free edge runs diagonally across the front and its corner stands up at the back.
      s.grid(24, 140, '#fff', (u, v) => {
        const phi = rad(-440) + v * rad(480 - 125 * u), away = abs(((phi + rad(20)) / PI % 2 + 3) % 2 - 1);
        const top = 1.95 + 1.75 * max(0, away - 0.25) ** 1.2, y = lerp(-0.85, top, u);
        const r = 0.13 + 0.05 * smooth(0, -0.85, y) + max(0, y) * 0.25 + 0.075 * v;
        return [r * sin(phi), y, r * cos(phi), v * 4, u * 3, lerp(0.8, 1, smooth(0.15, 0.5, u))];
      });
      add(s, m.kraft);
    },
  },
  Blush: {
    disc: { y: 1.72, z: 0.24, R: 1.12, tilt: 42, most: 0.5, rise: 0.12 }, view: { y: 0.82, h: 5, w: 4.8 }, bow: { y: -0.1, z: 0.3, size: 0.95 },
    build(add, m) {
      const s = new Shape(), pink = '#f7c3cd', pale = '#fbe6e6';
      [[205, 48, 3.15, pink, 0.05, 0], [150, 50, 3.0, pale, 0.1, 0.03], [250, 46, 2.95, pale, 0.12, 0.05], [100, 48, 2.7, pink, 0.25, 0.05], [290, 44, 2.55, pink, 0.28, 0.07],
        [62, 44, 2.15, pale, 0.25, 0.06], [318, 46, 2.05, pale, 0.25, 0.07], [18, 42, 1.75, pink, 0.1, 0.08], [345, 40, 1.45, pale, 0.12, 0.11]]
        .forEach(([az, half, L, c, flare, out]) => sheet(s, c, { az, half, L, flare, out, drop: 0.26 }));
      skirt(s, pale, { drop: 1.35, r1: 0.5, folds: 5 });
      add(s, m.paper);
    },
  },
  'White and gold': {
    disc: { y: 1.72, z: 0.24, R: 1.03, tilt: 42, most: 0.5, rise: 0.1 }, view: { y: 0.8, h: 5, w: 4.2 }, bow: { y: -0.1, z: 0.3, size: 1.05 },
    build(add, m) {
      const s = new Shape(), gold = new Shape(), net = new Shape();
      [[180, 40, 3.2, 0.06, 0], [138, 38, 3.12, 0.1, 0.03], [222, 38, 3.12, 0.1, 0.03], [100, 36, 2.8, 0.16, 0.06], [260, 36, 2.8, 0.16, 0.06],
        [64, 36, 2.3, 0.12, 0.07], [296, 36, 2.3, 0.12, 0.07], [30, 36, 1.8, 0.05, 0.09], [330, 36, 1.8, 0.05, 0.1], [0, 40, 1.3, 0.1, 0.13]]
        .forEach(([az, half, L, flare, out]) => {
          const o = { az, half, L, flare, out, drop: 0.3 };
          sheet(s, '#ffffff', o);
          for (const side of [-0.006, 0.006]) sheet(gold, '#fff', { ...o, out: out + side, from: 1 - 0.075 / L, to: 1.004 });
        });
      skirt(s, '#ffffff', { drop: 1.45, r1: 0.52, folds: 4 });
      skirt(gold, '#fff', { drop: 1.45, r1: 0.52, folds: 4, from: 0.965, grow: 0.007 });
      net.grid(10, 120, '#fff', (q, v) => {
        const u = lerp(0.45, 1, q);
        const phi = v * 2 * PI, a = lean(phi) - rad(1) + 0.05 * u * sin(phi * 19), L = 2.1 - 0.62 * cos(phi) + 0.05 * sin(phi * 19);
        return [(0.1 + u * L * sin(a)) * sin(phi), u * L * cos(a), (0.1 + u * L * sin(a)) * cos(phi), v * 16, u * 6];
      });
      add(s, m.paper); add(gold, m.gold); add(net, m.net, false);
    },
  },
};

function bowShape() {
  const s = new Shape();
  const strip = (path, wide, notch = 0) => s.grid(30, 6, '#fff', (u, q) => {
    const v = q * 2 - 1, [x, y, z] = path(u), w = wide(u);
    return [x, y + v * w * 0.98, z + abs(v) * w * 0.12, q, u, 1 - 0.25 * (1 - smooth(0, 0.25, min(u, notch ? 1 : 1 - u)))];
  });
  for (const d of [-1, 1]) {
    strip(u => [d * 0.72 * sin(u * PI) ** 0.75, 0.13 * sin(u * PI) - 0.03 * u, 0.02 + 0.17 * sin(u * 2 * PI)], u => 0.045 + 0.13 * sin(u * PI) ** 0.8);
    // Tails hang down, so their width runs sideways instead.
    s.grid(24, 8, '#fff', (u, q) => {
      const v = q * 2 - 1, w = 0.05 + 0.075 * smooth(0, 0.4, u), end = u * (1 - 0.1 * (1 - abs(v)));
      return [d * (0.42 * end ** 0.8 + 0.03) + v * w, -0.92 * end + d * v * w * 0.4, 0.03 + 0.12 * sin(u * 3) + 0.02 * sin(u * 9 + d), q, u, lerp(0.7, 1, smooth(0, 0.3, u))];
    });
  }
  dome(s, '#fff', 0.085, 0.095, 0, 1, 0, 0.09);
  return s.build();
}

/* ---------- arranging ---------- */
// Rings of flowers that fill a disc: returns spots [x, y] and the bloom radius that just touches.
function arrange(n, R, most) {
  const rings = n < 2 ? [n] : n < 6 ? [n] : n < 10 ? [1, n - 1] : [3, n - 3];
  const outer = rings.at(-1), k = sin(PI / max(2, outer)) * 1.08;
  let r = n < 2 ? most : min(most, R * k / (1 + k));
  if (rings.length > 1) r = min(r, R / (rings[0] === 1 ? 2.85 : 4));
  const ringR = n < 2 ? [0] : rings.length === 1 ? [r / k] : [rings[0] === 1 ? 0 : r * 1.08, max(r / k, r * (rings[0] === 1 ? 1.85 : 2.9))];
  const spots = rings.flatMap((count, i) => Array.from({ length: count }, (_, j) => {
    const a = j * 2 * PI / count + (i || count === 3 ? PI / 2 : 0) + (count === 2 ? -PI / 2 : 0);
    return [ringR[i] * cos(a), ringR[i] * sin(a)];
  }));
  return { spots, r };
}

/* ---------- the stage ---------- */
export function createBouquet(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // A small softbox studio, so satin and gold have something to reflect.
  const studio = new THREE.Scene();
  const panel = (c, k, w, h, x, y, z) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); studio.add(p);
  };
  studio.background = new THREE.Color('#a89a98');
  panel('#fff', 7, 5, 5, -5, 5, 4); panel('#fff', 3, 3, 7, 7, 1, 3); panel('#ffe3ee', 2.5, 6, 3, 0, 3, -7); panel('#f3dfe0', 1.6, 14, 14, 0, -6, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, 0.03).texture;

  const side = THREE.DoubleSide, vertexColors = true;
  const yarn = new THREE.MeshPhysicalMaterial({ ...yarnTextures(), vertexColors, roughness: 0.95, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff'), side, normalScale: new THREE.Vector2(0.9, 0.9) });
  const mats = {
    kraft: new THREE.MeshStandardMaterial({ map: kraftTexture(), vertexColors, roughness: 0.85, side }),
    paper: new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.6, side }),
    gold: new THREE.MeshStandardMaterial({ color: '#dcaa48', vertexColors, metalness: 0.6, roughness: 0.38, side }),
    net: new THREE.MeshStandardMaterial({ map: netTexture(), vertexColors, alphaTest: 0.35, roughness: 0.5, emissive: '#fff', emissiveIntensity: 0.35, side }),
  };
  const satin = new THREE.MeshPhysicalMaterial({ vertexColors, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4, side });

  function stage() {
    const scene = new THREE.Scene();
    scene.environment = environment;
    scene.environmentIntensity = 0.75;
    const key = new THREE.DirectionalLight('#fffaf5', 2.3);
    key.position.set(-3, 6.5, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.6, bottom: -3.2, near: 1, far: 16 });
    key.shadow.bias = -0.003; // no normalBias: it goes the wrong way on the inside of thin paper
    const pivot = new THREE.Group();
    // Light bounced up from the table, so the outside of the paper does not go grey.
    const bounce = new THREE.DirectionalLight('#fff1ee', 0.45);
    bounce.position.set(1, -3, 5);
    scene.add(key, bounce, pivot);
    return { scene, pivot };
  }
  const main = stage(), small = stage();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);

  const blooms = new Map();
  function bloom(kind, hex) {
    const id = kind + hex;
    if (!blooms.has(id)) {
      const s = new Shape();
      (FLOWERS[kind] || leaves)(s, hex);
      if (FLOWERS[kind]) dome(s, GREEN, kind === 'Sunflower' ? 0.2 : 0.09, -0.12, 0.01);
      blooms.set(id, s.build());
    }
    return blooms.get(id);
  }
  const mesh = (geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const wraps = Object.fromEntries(Object.entries(WRAPS).map(([name, w]) => {
    const g = new THREE.Group();
    w.build((shape, material, shadows = true) => {
      const m = mesh(shape.build(), material);
      m.castShadow = m.receiveShadow = shadows;
      g.add(m);
    }, mats);
    return [name, g];
  }));
  const bowGeometry = bowShape(), band = new THREE.CylinderGeometry(1, 1, 0.16, 40, 1, true);
  band.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(band.attributes.position.count * 3).fill(1), 3));

  function fill(pivot, { stems, wrap, ribbon }) {
    pivot.traverse(o => { if (o.userData.own) o.geometry.dispose(); });
    pivot.clear();
    const w = WRAPS[wrap], { disc, bow } = w;
    pivot.add(wraps[wrap].clone()); // a clone, because the picture stage may use the same wrap
    satin.color.set(ribbon);
    const b = mesh(bowGeometry, satin), belt = mesh(band, satin);
    b.position.set(0, bow.y, bow.z); b.scale.setScalar(bow.size);
    belt.scale.set(bow.z - 0.015, bow.size, bow.z - 0.015);
    pivot.add(b, belt);

    const { spots, r } = arrange(stems.length, disc.R, disc.most), t = rad(disc.tilt), up = new THREE.Vector3(0, 1, 0);
    stems.forEach(([kind, hex], i) => {
      const [x, y] = spots[i], far = min(1, Math.hypot(x, y) / disc.R);
      const head = new THREE.Vector3(x, disc.y + y * sin(t), disc.z - y * cos(t));
      const face = new THREE.Vector3(x * 0.55, cos(t) + y * 0.25, sin(t) + 0.28).normalize();
      head.addScaledVector(face, disc.rise * (1 - far * far) - 0.1);
      // Tulips are tall and closed, so stand them up more and sink them a little.
      if (kind === 'Tulip') { face.lerp(up, 0.45).normalize(); head.y -= r * 0.5; }
      const m = mesh(bloom(kind, hex), yarn);
      m.position.copy(head);
      m.quaternion.setFromUnitVectors(up, face);
      m.rotateY(i * 2.4);
      m.scale.setScalar(r * (kind === 'Tulip' ? 2.1 : 2.5));
      const leaf = mesh(bloom('Leaves', ''), yarn);
      leaf.position.copy(m.position); leaf.quaternion.copy(m.quaternion); leaf.scale.setScalar(r * 2);
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x * 0.06, 0, 0), head.clone().addScaledVector(face, -0.7), head);
      const tube = new THREE.TubeGeometry(curve, 16, 0.035, 8);
      const c = new THREE.Color(GREEN), n = tube.attributes.position.count;
      tube.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
      for (let k = 0; k < n; k++) tube.attributes.uv.setXY(k, tube.attributes.uv.getY(k), tube.attributes.uv.getX(k) * 9);
      const stem = mesh(tube, yarn);
      stem.userData.own = true;
      pivot.add(m, leaf, stem);
    });
    return w.view;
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
  let view = WRAPS.Kraft.view, turn = 0, turnTo = 0, tilt = 0.2, tiltTo = 0.2, frame = 0;
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(min(devicePixelRatio, 2));
    const ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) renderer.setSize(w, h, false);
    main.pivot.rotation.y = turn;
    aim(view, w / h, tilt);
    renderer.render(main.scene, camera);
  }
  function step() {
    frame = 0;
    turn += (turnTo - turn) * 0.14;
    tilt += (tiltTo - tilt) * 0.14;
    if (abs(turnTo - turn) + abs(tiltTo - tilt) < 0.002) { turn = turnTo; tilt = tiltTo; } else frame = requestAnimationFrame(step);
    draw();
  }
  const go = () => { if (!frame) frame = requestAnimationFrame(step); };
  new ResizeObserver(go).observe(canvas);
  canvas.addEventListener('webglcontextrestored', go);

  let held = null;
  canvas.addEventListener('pointerdown', e => { held = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!held) return;
    turnTo += (e.clientX - held[0]) * 0.011;
    tiltTo = min(1.1, max(-0.25, tiltTo + (e.clientY - held[1]) * 0.006));
    held = [e.clientX, e.clientY];
    go();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { held = null; });
  canvas.addEventListener('keydown', e => {
    const by = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key];
    if (!by) return;
    e.preventDefault();
    turnTo += by[0]; tiltTo = min(1.1, max(-0.25, tiltTo + by[1]));
    go();
  });

  // Small pictures for the choice buttons, taken with the same camera and lights.
  function snap(target, paint) {
    renderer.setPixelRatio(1);
    renderer.setSize(target.width, target.height, false);
    paint();
    renderer.render(small.scene, camera);
    const ctx = target.getContext('2d');
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(canvas, 0, 0);
  }
  return {
    show(design) { view = fill(main.pivot, design); go(); },
    pictureFlower(target, kind, hex) {
      snap(target, () => {
        small.pivot.clear();
        const m = mesh(bloom(kind, hex), yarn);
        const tulip = kind === 'Tulip';
        m.rotation.x = rad(tulip ? 12 : 58);
        m.position.y = tulip ? -0.4 : 0;
        small.pivot.add(m);
        camera.aspect = 1;
        camera.position.set(0, 0, 2.7); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
      });
      draw();
    },
    pictureWrap(target, design) {
      snap(target, () => aim(fill(small.pivot, design), target.width / target.height, 0.2));
      small.pivot.clear();
      draw();
    },
  };
}
