// 拠点のまわりの見た目（ゲームに似せる）
// - 石畳: ゲームの scripts/ui/hub_paving.gd（建物の外形を広げた角丸の四角と平らな円の重なり。UV は 1 = 1m）
// - 桜ともみじ: ゲームの scripts/game/weather_trees.gd の置き場所と形（幹・枝・葉のカードの群）を簡単にしたもの。秋の色
// - 外の木立: 杉（常緑）
import * as THREE from 'three';

// 建物（ホール・増築の部屋）の外形と、石畳の広げ幅・角の丸み・平らな円
const FOOT_MIN = new THREE.Vector2(-20.0, -30.5);
const FOOT_MAX = new THREE.Vector2(34.6, 14.5);
const MARGIN = 7.0;
const CORNER_R = 8.0;
const FLAT_R = 38.0 - 1.2;
const SEGMENTS = 256;

// 桜ともみじの置き場所（ゲームの SPOTS）
const SAKURA = 0, MOMIJI = 1;
const SPOTS = [
  [SAKURA, -27.0, 22.0], [SAKURA, -32.0, 10.0], [SAKURA, -15.0, 30.0],
  [SAKURA, 27.0, 25.0], [SAKURA, 35.0, 14.0], [SAKURA, 15.0, 31.5],
  [MOMIJI, -31.0, -4.0], [MOMIJI, -28.0, -18.0], [MOMIJI, -12.0, -24.0],
  [MOMIJI, 6.0, -25.0], [MOMIJI, 24.0, -18.0], [MOMIJI, 41.0, -13.0],
];
// 秋の葉の色（sRGB）。もみじは赤〜橙、桜は橙〜黄
const LEAF_COLORS = {
  [SAKURA]: [[0.72, 0.36, 0.16], [0.86, 0.62, 0.18], [0.92, 0.74, 0.2]],
  [MOMIJI]: [[0.78, 0.1, 0.05], [0.9, 0.42, 0.08], [0.86, 0.22, 0.06]],
};
const BARK = { [SAKURA]: 0x4a3a34, [MOMIJI]: 0x5a4a3c };

function makeRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
const rr = (rng, a, b) => a + (b - a) * rng();

// 中心から d の向きに、角丸の四角の縁までの距離
function rayRoundedRect(d, lo, hi, r) {
  const inside = (x, z) => {
    const qx = Math.max(lo.x + r - x, 0, x - (hi.x - r));
    const qz = Math.max(lo.y + r - z, 0, z - (hi.y - r));
    return qx * qx + qz * qz <= r * r;
  };
  let a = 0, b = 200;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (inside(d.x * m, d.y * m)) a = m; else b = m;
  }
  return a;
}

function buildPaving(group, texLoader, groundY) {
  const lo = FOOT_MIN.clone().subScalar(MARGIN), hi = FOOT_MAX.clone().addScalar(MARGIN);
  const pos = [0, 0, 0], uv = [0, 0], idx = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = (Math.PI * 2 * i) / SEGMENTS;
    const d = new THREE.Vector2(Math.cos(a), Math.sin(a));
    const r = Math.min(FLAT_R, rayRoundedRect(d, lo, hi, CORNER_R));
    pos.push(d.x * r, 0, d.y * r);
    uv.push(d.x * r, -d.y * r);
  }
  for (let i = 0; i < SEGMENTS; i++) idx.push(0, 1 + ((i + 1) % SEGMENTS), 1 + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0 });
  const setup = (t, srgb) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  texLoader.load('assets/textures/cobblestone_warm_diff_1k.jpg', (t) => { mat.map = setup(t, true); mat.needsUpdate = true; });
  texLoader.load('assets/textures/cobblestone_warm_nor_gl_1k.jpg', (t) => {
    mat.normalMap = setup(t, false);
    mat.normalScale.set(1.1, 1.1);
    mat.needsUpdate = true;
  });
  const m = new THREE.Mesh(g, mat);
  m.position.y = groundY + 0.025;
  m.receiveShadow = true;
  m.name = 'HubPaving';
  group.add(m);
}

// 葉のカードの形（丸い葉の集まり。アルファで抜く）
function makeLeafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rng = makeRng(11);
  g.fillStyle = '#fff';
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2, d = rng() * 18;
    g.beginPath();
    g.ellipse(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 7 + rng() * 5, 4 + rng() * 3, rng() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// a→b の太さの変わる枝（円すい台）
function limb(list, a, b, ra, rb, seg = 6) {
  const len = a.distanceTo(b);
  if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  list.push(g);
}

// 葉の群（球面に小さなカードを並べる）
function cluster(buf, c, r, rng, flat, palette) {
  const n = Math.floor(18 + 16 * r);
  const card = r * 0.7;
  for (let i = 0; i < n; i++) {
    const u = rr(rng, -1, 1), th = rng() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const d = new THREE.Vector3(s * Math.cos(th), u * 0.85 * flat, s * Math.sin(th)).normalize();
    const p = c.clone().addScaledVector(d, r * (0.62 + 0.38 * Math.sqrt(rng())));
    const nrm = d.clone().add(new THREE.Vector3(rr(rng, -0.5, 0.5), rr(rng, -0.4, 0.5), rr(rng, -0.5, 0.5))).normalize();
    const t1 = nrm.clone().cross(Math.abs(nrm.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const t2 = nrm.clone().cross(t1).normalize();
    const spin = rng() * Math.PI * 2;
    const ax = t1.clone().multiplyScalar(Math.cos(spin)).addScaledVector(t2, Math.sin(spin));
    const ay = nrm.clone().cross(ax).normalize();
    const sz = card * rr(rng, 0.8, 1.25) * 0.5;
    const col = palette[Math.floor(rng() * palette.length)];
    const k = 0.8 + 0.25 * rng();
    const shade = d.clone().add(new THREE.Vector3(0, 0.15, 0)).normalize();
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const ci of [0, 1, 2, 0, 2, 3]) {
      const [cx, cy] = corners[ci];
      buf.pos.push(p.x + (ax.x * cx + ay.x * cy) * sz, p.y + (ax.y * cx + ay.y * cy) * sz, p.z + (ax.z * cx + ay.z * cy) * sz);
      buf.nrm.push(shade.x, shade.y, shade.z);
      buf.uv.push(cx * 0.5 + 0.5, cy * 0.5 + 0.5);
      buf.col.push(col[0] * k, col[1] * k, col[2] * k);
    }
  }
}

function buildTree(kind, size, rng, bark, leafBuf) {
  const sakura = kind === SAKURA;
  const palette = LEAF_COLORS[kind].map((c) => {
    const l = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
    return [l.r, l.g, l.b];
  });
  const trunkH = (sakura ? 2.8 : 3.3) * size;
  const trunkR = (sakura ? 0.3 : 0.24) * size;
  const lean = new THREE.Vector3(rr(rng, -0.3, 0.3), 0, rr(rng, -0.3, 0.3)).multiplyScalar(size);
  const top = new THREE.Vector3(lean.x, trunkH, lean.z);
  const mid = new THREE.Vector3(-lean.x * 0.4, trunkH * 0.5, -lean.z * 0.4);
  limb(bark, new THREE.Vector3(0, -0.2, 0), mid, trunkR * 1.6, trunkR * 1.0, 10);
  limb(bark, mid, top, trunkR * 1.0, trunkR * 0.85, 10);
  const flat = sakura ? 1.0 : 0.62;
  const nBr = sakura ? 5 : 4;
  for (let i = 0; i < nBr; i++) {
    const ang = (Math.PI * 2 * i) / nBr + rr(rng, -0.3, 0.3);
    const tilt = THREE.MathUtils.degToRad(sakura ? rr(rng, 40, 58) : rr(rng, 28, 42));
    const length = rr(rng, 2.3, 3.0) * size * (sakura ? 1.1 : 1.0);
    const dir = new THREE.Vector3(Math.cos(ang) * Math.sin(tilt), Math.cos(tilt), Math.sin(ang) * Math.sin(tilt));
    let p = top.clone();
    const mids = [];
    const radii = [0.7, 0.5, 0.34, 0.2];
    for (let s = 0; s < 3; s++) {
      const d = dir.clone().add(new THREE.Vector3(rr(rng, -0.25, 0.25), 0.22 * s, rr(rng, -0.25, 0.25))).normalize();
      const q = p.clone().addScaledVector(d, length / 3);
      limb(bark, p, q, trunkR * radii[s], trunkR * radii[s + 1], 6);
      p = q;
      mids.push([p.clone(), d]);
    }
    for (let j = 0; j < 3; j++) {
      const from = mids[j % 2][0];
      const a2 = ang + (j % 2 === 0 ? 0.7 : -0.7) + rr(rng, -0.3, 0.3);
      const d2 = dir.clone().add(new THREE.Vector3(Math.cos(a2), 0.45, Math.sin(a2)).multiplyScalar(0.7)).normalize();
      const end2 = from.clone().addScaledVector(d2, length * rr(rng, 0.35, 0.5));
      limb(bark, from, end2, trunkR * 0.3, trunkR * 0.1, 5);
      cluster(leafBuf, end2.clone().add(new THREE.Vector3(0, 0.45 * size, 0)), rr(rng, 0.75, 0.95) * size, rng, flat, palette);
    }
    cluster(leafBuf, p.clone().add(new THREE.Vector3(0, 0.4 * size, 0)), rr(rng, 0.9, 1.15) * size, rng, flat, palette);
    cluster(leafBuf, mids[1][0].clone().add(new THREE.Vector3(0, 0.9 * size, 0)), rr(rng, 0.8, 1.0) * size, rng, flat, palette);
  }
  cluster(leafBuf, top.clone().add(new THREE.Vector3(0, 2.6 * size, 0)), 1.2 * size, rng, 1.0, palette);
}

function buildTrees(group, groundY) {
  const leafMat = new THREE.MeshStandardMaterial({
    map: makeLeafTexture(), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9,
  });
  const barkMats = {};
  for (const k of [SAKURA, MOMIJI]) barkMats[k] = new THREE.MeshStandardMaterial({ color: BARK[k], roughness: 1 });
  for (let i = 0; i < SPOTS.length; i++) {
    const [kind, x, z] = SPOTS[i];
    const rng = makeRng(101 + i * 7919);
    const size = rr(rng, 0.95, 1.2);
    const bark = [];
    const leafBuf = { pos: [], nrm: [], uv: [], col: [] };
    buildTree(kind, size, rng, bark, leafBuf);
    const root = new THREE.Group();
    root.position.set(x, groundY, z);
    root.rotation.y = rng() * Math.PI * 2;
    const bg = mergeGeometries(bark);
    const bm = new THREE.Mesh(bg, barkMats[kind]);
    bm.castShadow = true;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(leafBuf.pos, 3));
    lg.setAttribute('normal', new THREE.Float32BufferAttribute(leafBuf.nrm, 3));
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(leafBuf.uv, 2));
    lg.setAttribute('color', new THREE.Float32BufferAttribute(leafBuf.col, 3));
    const lm = new THREE.Mesh(lg, leafMat);
    lm.castShadow = true;
    root.add(bm, lm);
    group.add(root);
  }
}

// 位置・法線・UV だけのジオメトリをつなぐ
function mergeGeometries(list) {
  const pos = [], nrm = [], idx = [];
  let base = 0;
  for (const g0 of list) {
    const g = g0;
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    base += p.count;
    g0.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setIndex(idx);
  return out;
}

// 外の木立（杉。常緑）。拠点の平らな所の外の輪に
function buildCedars(group, groundY) {
  const leaf = new THREE.Color().setRGB(0.13, 0.33, 0.15, THREE.SRGBColorSpace);
  const leaf2 = new THREE.Color().setRGB(0.2, 0.42, 0.19, THREE.SRGBColorSpace);
  const bark = new THREE.Color().setRGB(0.46, 0.26, 0.16, THREE.SRGBColorSpace);
  const rng = makeRng(7);
  const cones = [], trunks = [];
  const n = 90;
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = 58 + rng() * (ISLAND_R - 66);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.8 + rng() * 1.0;
    trunks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, groundY + 1.2 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
    for (let k = 0; k < 3; k++) {
      const h = (3.2 + k * 2.3) * s, w = (1.0 - k * 0.24) * s;
      cones.push([new THREE.Matrix4().compose(new THREE.Vector3(x, groundY + h, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6), new THREE.Vector3(w, s, w)), rng() < 0.5 ? leaf : leaf2]);
    }
  }
  const coneMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 4.2, 9), new THREE.MeshStandardMaterial({ roughness: 1 }), cones.length);
  cones.forEach(([m, c], i) => { coneMesh.setMatrixAt(i, m); coneMesh.setColorAt(i, c); });
  coneMesh.castShadow = true;
  const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.32, 2.4, 6),
    new THREE.MeshStandardMaterial({ color: bark, roughness: 1 }), trunks.length);
  trunks.forEach((m, i) => trunkMesh.setMatrixAt(i, m));
  group.add(coneMesh, trunkMesh);
}

// 島（草の地面）と浜と海。海は波の法線マップを流すだけ（軽い）
export const ISLAND_R = 120;
const BEACH_W = 9;
let seaNormal = null;

function makeWaveNormals(size = 256) {
  // 継ぎ目のない高さ（いくつかの正弦波と値ノイズ）から法線を作る
  const h = new Float32Array(size * size);
  let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const waves = [];
  for (let i = 0; i < 14; i++) {
    const kx = Math.round((rnd() * 2 - 1) * 9), kz = Math.round((rnd() * 2 - 1) * 9);
    if (kx === 0 && kz === 0) continue;
    waves.push([kx, kz, 1 / Math.hypot(kx, kz), rnd() * Math.PI * 2]);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (const [kx, kz, a, ph] of waves) v += a * Math.sin(((kx * x + kz * y) / size) * Math.PI * 2 + ph);
      h[y * size + x] = v;
    }
  }
  const px = new Uint8Array(size * size * 4);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const k = (y * size + x) * 4;
      px[k] = (n.x * 0.5 + 0.5) * 255; px[k + 1] = (n.y * 0.5 + 0.5) * 255; px[k + 2] = (n.z * 0.5 + 0.5) * 255; px[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function buildIslandAndSea(group, groundY) {
  const grass = new THREE.Mesh(new THREE.CircleGeometry(ISLAND_R, 72),
    new THREE.MeshStandardMaterial({ color: 0x6f9a4a, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = groundY;
  grass.receiveShadow = true;
  group.add(grass);
  // 浜（島の縁から海へ下がる輪）
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R, ISLAND_R + BEACH_W, 1.6, 72, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xe3d3a8, roughness: 1 }));
  beach.position.y = groundY - 0.8;
  group.add(beach);
  // 海
  seaNormal = makeWaveNormals();
  seaNormal.repeat.set(70, 70);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(460, 64),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.12, 0.42, 0.5, THREE.SRGBColorSpace),
      roughness: 0.12, metalness: 0.0, normalMap: seaNormal, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.4,
    }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = groundY - 1.3;
  sea.receiveShadow = false;
  sea.name = 'Sea';
  group.add(sea);
}

// 毎フレーム（波を流す）
export function updateScenery(dt) {
  if (!seaNormal) return;
  seaNormal.offset.x = (seaNormal.offset.x + dt * 0.006) % 1;
  seaNormal.offset.y = (seaNormal.offset.y + dt * 0.0035) % 1;
}

export function buildScenery(group, texLoader, groundY) {
  buildIslandAndSea(group, groundY);
  buildPaving(group, texLoader, groundY);
  buildTrees(group, groundY);
  buildCedars(group, groundY);
}
