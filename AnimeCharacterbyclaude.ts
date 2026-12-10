// @ts-nocheck
/**
 * AnimeCharacter.ts: nhân vật anime 3D 100% procedural cho Three.js (r128 trở lên).
 * Không GLB, không thư viện ngoài. Truyền THREE vào hàm nên dùng được với mọi bản Three.js.
 *
 *   import * as THREE from 'three';
 *   import { createAnimeCharacter } from './AnimeCharacter';
 *   const hero = createAnimeCharacter(THREE, { H: 2.95, hairStyle: 'spiky', runSpeed: 14 });
 *   scene.add(hero.root);                  // chân chạm y = 0, mặt nhìn về +Z, cao đúng H
 *   hero.update(dt, { speed, grounded, vy, dash });   // gọi mỗi frame
 *   hero.play('cast', { onRelease: () => spawnProjectile() });   // 'cast' | 'slash' | 'hit'
 *   hero.hold('charge'); hero.hold(null);  // 'charge' | 'channel' (giữ chiêu)
 *   hero.die(); hero.revive();
 *   hero.pivots.shR, hero.anchors.handR    // gắn VFX / vũ khí
 *   hero.onEvent = (name) => {}            // 'footstep' | 'land' | 'release' | 'hit'
 */
const CACHE = { grad: null, body: null, cape: null, line: null, face: new Map() };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mulberry = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hex = (n) => '#' + ((n >>> 0) & 0xffffff).toString(16).padStart(6, '0');
const shade = (n, f) => `rgb(${clamp(((n >> 16) & 255) * f, 0, 255) | 0},${clamp(((n >> 8) & 255) * f, 0, 255) | 0},${clamp((n & 255) * f, 0, 255) | 0})`;

/* ================= KHUÔN MẶT (Canvas 2D, nền trong suốt) ================= */
function eye(c, cx, cy, s, ex, eyeC) {
  const w = 60, h = ex === 'hurt' ? 56 : ex === 'focus' ? 58 : ex === 'smile' ? 50 : 66;
  c.strokeStyle = '#2a1a1c';
  if (ex === 'blink') {
    c.lineWidth = 9; c.beginPath(); c.moveTo(cx - w, cy + 2); c.quadraticCurveTo(cx, cy + 34, cx + w, cy + 2); c.stroke();
    c.lineWidth = 6; c.beginPath(); c.moveTo(cx + s * w, cy + 2); c.lineTo(cx + s * (w + 18), cy - 8); c.stroke(); return;
  }
  c.save(); c.beginPath(); c.ellipse(cx, cy, w, h, 0, 0, 7); c.clip();
  c.fillStyle = '#f7f9ff'; c.fillRect(cx - w, cy - h, 2 * w, 2 * h);
  const iy = cy + 5, ih = h * 0.98, iw = w * 0.8, g = c.createLinearGradient(0, iy - ih, 0, iy + ih);
  g.addColorStop(0, shade(eyeC, 0.42)); g.addColorStop(0.55, shade(eyeC, 0.95)); g.addColorStop(1, shade(eyeC, 1.45));
  c.fillStyle = g; c.beginPath(); c.ellipse(cx, iy, iw, ih, 0, 0, 7); c.fill();
  c.lineWidth = 5; c.strokeStyle = shade(eyeC, 0.3); c.stroke();
  c.fillStyle = '#12121c'; c.beginPath(); c.ellipse(cx, iy + 2, iw * 0.38, ih * 0.5, 0, 0, 7); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.ellipse(cx - iw * 0.32, iy - ih * 0.36, iw * 0.24, ih * 0.2, -0.3, 0, 7); c.fill();
  c.globalAlpha = 0.9; c.beginPath(); c.ellipse(cx + iw * 0.36, iy + ih * 0.45, iw * 0.11, ih * 0.1, 0, 0, 7); c.fill(); c.globalAlpha = 1;
  c.restore();
  c.strokeStyle = '#2a1a1c'; c.lineWidth = 12; c.beginPath(); c.ellipse(cx, cy, w, h, 0, Math.PI * 1.04, Math.PI * 1.96); c.stroke();
  c.lineWidth = 8; c.beginPath(); c.moveTo(cx + s * w * 0.92, cy - h * 0.25); c.quadraticCurveTo(cx + s * (w + 14), cy - h * 0.45, cx + s * (w + 24), cy - h * 0.62); c.stroke();
  c.lineWidth = 3.5; c.globalAlpha = 0.6; c.beginPath(); c.ellipse(cx, cy, w * 0.96, h * 0.96, 0, 0.15, Math.PI - 0.15); c.stroke(); c.globalAlpha = 1;
}

/** Vẽ một biểu cảm lên canvas (neutral | smile | blink | hurt | focus | talk). Dùng được cả để làm chân dung UI. */
export function drawFaceCanvas(cv, ex = 'neutral', cfg = {}) {
  const res = cfg.res || 512, eyeC = cfg.eye ?? 0x4a9fe0, browC = cfg.brow ?? 0x3a2418;
  cv.width = cv.height = res;
  const c = cv.getContext('2d'); c.clearRect(0, 0, res, res); c.scale(res / 512, res / 512);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const EX = 112, EY = 238, hurt = ex === 'hurt', focus = ex === 'focus', smile = ex === 'smile';
  if (cfg.blush !== false) { c.fillStyle = 'rgba(255,120,120,0.30)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(256 + s * 150, 332, 36, 17, 0, 0, 7); c.fill(); } }
  for (const s of [-1, 1]) eye(c, 256 + s * EX, EY, s, ex, eyeC);
  c.strokeStyle = hex(browC); c.lineWidth = 10;
  for (const s of [-1, 1]) {
    const cx = 256 + s * EX, by = EY - 94, ix = cx - s * 54, ox = cx + s * 62;
    const iy = by + (focus ? 20 : hurt ? -14 : smile ? -6 : 2), oy = by + (focus ? -6 : hurt ? 14 : smile ? -4 : 6), my = by + (focus ? 4 : hurt ? -6 : -10);
    c.beginPath(); c.moveTo(ix, iy); c.quadraticCurveTo(cx, my, ox, oy); c.stroke();
  }
  c.strokeStyle = 'rgba(160,100,90,0.75)'; c.lineWidth = 4; c.beginPath(); c.moveTo(251, 306); c.quadraticCurveTo(256, 313, 262, 306); c.stroke();
  c.strokeStyle = '#8a4a4a'; c.fillStyle = '#b4414e'; c.lineWidth = 5;
  if (smile) { c.beginPath(); c.moveTo(226, 364); c.quadraticCurveTo(256, 410, 286, 364); c.quadraticCurveTo(256, 372, 226, 364); c.fill(); c.stroke(); }
  else if (ex === 'talk') { c.beginPath(); c.ellipse(256, 374, 15, 13, 0, 0, 7); c.fill(); c.stroke(); }
  else if (hurt) { c.beginPath(); c.moveTo(238, 380); c.quadraticCurveTo(256, 366, 274, 380); c.stroke(); }
  else if (focus) { c.beginPath(); c.moveTo(240, 372); c.lineTo(272, 372); c.stroke(); }
  else { c.beginPath(); c.moveTo(238, 370); c.quadraticCurveTo(256, 380, 274, 370); c.stroke(); }
}

/* ================= NHÂN VẬT ================= */
export function createAnimeCharacter(THREE, opts = {}) {
  const T = THREE;
  const o = Object.assign({
    H: 2.95, seed: 7, outline: true, faceRes: 512, runSpeed: 12, jumpSpeed: 9, makeCanvas: null,
    skin: 0xf3cfb3, eye: 0x4a9fe0, brow: 0x3a2418, hair: 0x4a2f22, hairTip: 0x8c5a3a, hairStyle: 'spiky',
    main: 0x2f55b5, sleeve: 0x22336e, trim: 0xf2d04a, pants: 0x24243a, boots: 0x6a4428, leather: 0x7b4f2c,
    glove: 0x3a2a22, belt: 0x3a2a22, gold: 0xe6b84a, cape: null,
  }, opts);
  const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), V2 = (x, y) => new T.Vector2(x, y), C = (n) => new T.Color(n);
  const rnd = mulberry(o.seed), OUT = 0.0055;
  const cl = { skin: C(o.skin), main: C(o.main), sleeve: C(o.sleeve), trim: C(o.trim), pants: C(o.pants), boots: C(o.boots), leather: C(o.leather), glove: C(o.glove), belt: C(o.belt), gold: C(o.gold), dark: C(0x2a1f24) };

  /* ---- vật liệu dùng chung (toon 3 bậc + viền) ---- */
  const gradient = () => CACHE.grad || (CACHE.grad = (() => {
    const g = [0.62, 0.86, 1], d = new Uint8Array(g.length * 4);
    g.forEach((v, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.round(v * 255); d[i * 4 + 3] = 255; });
    const t = new T.DataTexture(d, g.length, 1, T.RGBAFormat);
    t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
  })());
  const toon = (dbl) => { const k = dbl ? 'cape' : 'body'; return CACHE[k] || (CACHE[k] = new T.MeshToonMaterial({ vertexColors: true, gradientMap: gradient(), side: dbl ? T.DoubleSide : T.FrontSide })); };
  const lineMat = () => CACHE.line || (CACHE.line = new T.MeshBasicMaterial({ color: 0x2a1a1c, side: T.BackSide }));

  /* ---- hình học ---- */
  const ell = (rx, ry, rz, w = 16, h = 12) => new T.SphereGeometry(1, w, h).scale(rx, ry, rz);
  const lathe = (arr, seg = 22, ps, pl) => new T.LatheGeometry(arr.map(([r, y]) => V2(r, y)), seg, ps, pl);
  // thân dạng ống thon: khớp trên ở y = 0, kéo xuống -len. r0 trên, r1 dưới, bulge = độ phình giữa (bắp chân/đùi)
  const tube = (len, r0, r1, bulge = 0, seg = 12, flat = false) => {
    const p = [];
    for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; p.push(V2(Math.sin(a) * r1, -len - Math.cos(a) * r1)); }
    for (let i = 1; i < 8; i++) { const t = 1 - i / 8; p.push(V2(lerp(r0, r1, t) + bulge * Math.sin(t * Math.PI), -len * t)); }
    if (flat) p.push(V2(r0, 0), V2(1e-4, 0)); else for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; p.push(V2(Math.cos(a) * r0, Math.sin(a) * r0)); }
    return new T.LatheGeometry(p, seg);
  };
  // một "part": clone + đặt vị trí/xoay/scale + tô màu đỉnh (color = Color | hàm (x,y,z) | null giữ màu sẵn)
  const P = (geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
    const g = geo.clone();
    g.applyMatrix4(new T.Matrix4().compose(V3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V3(sx, sy, sz)));
    if (color) {
      const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i)) : color; a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; }
      g.setAttribute('color', new T.BufferAttribute(a, 3));
    }
    return g.index ? g.toNonIndexed() : g;
  };
  const merge = (list) => {
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const A = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3) };
    let off = 0;
    for (const g of list) { for (const k in A) A[k].set(g.attributes[k].array, off * 3); off += g.attributes.position.count; }
    const m = new T.BufferGeometry(); for (const k in A) m.setAttribute(k, new T.BufferAttribute(A[k], 3)); return m;
  };
  // vỏ viền (inverted hull): đẩy đỉnh theo pháp tuyến đã làm mượt (gộp đỉnh trùng vị trí), KHÔNG scale cả mesh
  const hull = (g, th) => {
    const h = g.clone(), p = h.attributes.position, nn = h.attributes.normal, M = new Map();
    const key = (i) => Math.round(p.getX(i) * 4000) + ',' + Math.round(p.getY(i) * 4000) + ',' + Math.round(p.getZ(i) * 4000);
    for (let i = 0; i < p.count; i++) { const k = key(i); let a = M.get(k); if (!a) M.set(k, a = [0, 0, 0]); a[0] += nn.getX(i); a[1] += nn.getY(i); a[2] += nn.getZ(i); }
    for (let i = 0; i < p.count; i++) { const a = M.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; p.setXYZ(i, p.getX(i) + a[0] / l * th, p.getY(i) + a[1] / l * th, p.getZ(i) + a[2] / l * th); }
    h.deleteAttribute('normal'); h.deleteAttribute('color'); return h;
  };

  /* ---- bộ xương: đơn vị H = 1, chân y = 0, mặt +Z, tay/chân "trái" của nhân vật nằm ở +X ---- */
  const root = new T.Group(); root.name = 'AnimeCharacter'; root.scale.setScalar(o.H);
  const J = {}, meshes = [], outlines = [];
  const mk = (n, parent, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.name = n; g.position.set(x, y, z); parent.add(g); J[n] = g; return g; };
  const hips = mk('hips', root, 0, 0.50, 0), spine = mk('spine', hips, 0, 0.02, 0), chest = mk('chest', spine, 0, 0.10, 0), neck = mk('neck', chest, 0, 0.19, 0), head = mk('head', neck, 0, 0.04, 0);
  const shL = mk('shL', chest, 0.128, 0.165, 0), shR = mk('shR', chest, -0.128, 0.165, 0);
  const elL = mk('elL', shL, 0, -0.16, 0), elR = mk('elR', shR, 0, -0.16, 0), wrL = mk('wrL', elL, 0, -0.14, 0), wrR = mk('wrR', elR, 0, -0.14, 0);
  const hpL = mk('hpL', hips, 0.056, -0.03, 0), hpR = mk('hpR', hips, -0.056, -0.03, 0);
  const knL = mk('knL', hpL, 0, -0.225, 0), knR = mk('knR', hpR, 0, -0.225, 0), anL = mk('anL', knL, 0, -0.2, 0), anR = mk('anR', knR, 0, -0.2, 0);
  const addMesh = (parent, list, mat) => {
    const g = merge(list), m = new T.Mesh(g, mat || toon()); m.castShadow = true; parent.add(m); meshes.push(m);
    if (!mat) { const l = new T.Mesh(hull(g, OUT), lineMat()); l.name = 'outline'; l.visible = !!o.outline; m.add(l); outlines.push(l); }
    return m;
  };

  /* ---- thân ---- */
  addMesh(hips, [
    P(ell(0.096, 0.066, 0.074), cl.pants, 0, -0.012, 0),
    P(new T.TorusGeometry(0.089, 0.0105, 8, 24), cl.belt, 0, 0.04, 0, Math.PI / 2, 0, 0, 1, 0.8, 1),
    P(ell(0.016, 0.016, 0.008), cl.gold, 0, 0.04, 0.071),
  ]);
  const prof = [[1e-4, -0.14], [0.074, -0.135], [0.08, -0.1], [0.088, -0.04], [0.1, 0.03], [0.108, 0.09], [0.104, 0.14], [0.088, 0.17], [0.052, 0.192], [0.032, 0.205], [1e-4, 0.212]];
  const strip = (phi) => lathe(prof.filter((q) => q[1] >= -0.06 && q[1] <= 0.17).map(([r, y]) => [r + 0.0025, y]), 6, phi, 0.22);
  addMesh(chest, [
    P(lathe(prof, 36), cl.main, 0, 0, 0, 0, 0, 0, 1, 1, 0.66),
    P(strip(0.23), cl.trim, 0, 0, 0, 0, 0, 0, 1, 1, 0.66), P(strip(-0.45), cl.trim, 0, 0, 0, 0, 0, 0, 1, 1, 0.66),
    P(new T.TorusGeometry(0.046, 0.013, 8, 22), cl.trim, 0, 0.186, 0.002, Math.PI / 2, 0, 0, 1, 0.85, 1),
  ]);
  addMesh(neck, [P(tube(0.07, 0.031, 0.03), cl.skin, 0, 0.032, 0)]);

  /* ---- tay ---- */
  for (const [sh, el, wr, s] of [[shL, elL, wrL, 1], [shR, elR, wrR, -1]]) {
    addMesh(sh, [P(tube(0.16, 0.039, 0.0325, 0.002), cl.sleeve), P(ell(0.04, 0.013, 0.05), cl.main, s * 0.007, 0.038, 0, 0, 0, s * -0.32)]);
    addMesh(el, [P(tube(0.095, 0.0325, 0.03), cl.sleeve), P(tube(0.062, 0.0335, 0.0265), cl.leather, 0, -0.082)]);
    addMesh(wr, [P(ell(0.03, 0.036, 0.028), cl.glove, 0, -0.03, 0.003), P(ell(0.011, 0.02, 0.011), cl.glove, -s * 0.012, -0.028, 0.026, 0.5, 0, 0)]);
  }
  /* ---- chân ---- */
  for (const [hp, kn, an, s] of [[hpL, knL, anL, 1], [hpR, knR, anR, -1]]) {
    addMesh(hp, [P(tube(0.225, 0.061, 0.045, 0.003), cl.pants)]);
    addMesh(kn, [P(tube(0.1, 0.045, 0.042), cl.pants), P(tube(0.115, 0.0455, 0.0305, 0.003, 14, true), cl.boots, 0, -0.088), P(new T.TorusGeometry(0.0455, 0.0065, 8, 16), cl.trim, 0, -0.09, 0, Math.PI / 2, 0, 0)]);
    addMesh(an, [P(ell(0.041, 0.034, 0.088), cl.boots, 0, -0.012, 0.032), P(ell(0.043, 0.011, 0.092), cl.dark, 0, -0.035, 0.033)]);
  }

  /* ---- đầu: hộp sọ, mặt, tóc ---- */
  const hw = 0.06, hh = 0.0775, hd = 0.064, hy = 0.0725;
  const deformHead = (g, kk = 1, norm = true) => {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), low = clamp(-y, 0, 1);
      const ax = hw * (1 - 0.46 * Math.pow(low, 1.4)) * kk, ay = hh * kk, az = hd * (1 - 0.16 * low * low) * kk;
      p.setXYZ(i, x * ax, y * ay, z * az);
      if (n && norm) { const nx = x / ax, ny = y / ay, nz = z / az, l = Math.hypot(nx, ny, nz) || 1; n.setXYZ(i, nx / l, ny / l, nz / l); }
    }
    return g;
  };
  const cap = new T.SphereGeometry(1, 30, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
  { const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const ymin = lerp(-0.22, 0.52, sstep(0, 0.55, z)); if (y < ymin) { y = ymin; const r = Math.sqrt(Math.max(0, 1 - y * y)), l = Math.hypot(x, z) || 1; x = x / l * r; z = z / l * r; } p.setXYZ(i, x, y, z); } }
  const cA = C(o.hair), cB = C(o.hairTip);
  addMesh(head, [
    P(deformHead(new T.SphereGeometry(1, 30, 22)), cl.skin, 0, hy, 0),
    P(ell(0.011, 0.02, 0.01), cl.skin, hw * 0.98, hy - 0.004, -0.004), P(ell(0.011, 0.02, 0.01), cl.skin, -hw * 0.98, hy - 0.004, -0.004),
    P(deformHead(cap, 1.07), cA, 0, hy, 0),
  ]);
  const faceTex = (ex) => {
    if (typeof document === 'undefined' && !o.makeCanvas) return null;
    const key = [o.eye, o.brow, o.faceRes].join('|'); let set = CACHE.face.get(key); if (!set) CACHE.face.set(key, set = {});
    if (!set[ex]) {
      const cv = o.makeCanvas ? o.makeCanvas() : document.createElement('canvas');
      drawFaceCanvas(cv, ex, { res: o.faceRes, eye: o.eye, brow: o.brow });
      const t = new T.CanvasTexture(cv); if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; else if (T.sRGBEncoding) t.encoding = T.sRGBEncoding; set[ex] = t;
    }
    return set[ex];
  };
  const faceG = deformHead(new T.SphereGeometry(1, 28, 22, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.26, Math.PI * 0.58), 1.009, false).translate(0, hy, 0);
  const faceMat = new T.MeshBasicMaterial({ map: faceTex('neutral'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const face = new T.Mesh(faceG, faceMat); face.name = 'face'; head.add(face);

  // tóc: mỗi lọn là một dải dẹt thon nhọn quét dọc đường cong; gộp thành vài nhóm, mỗi nhóm một pivot để lắc
  const strand = (th, ph, len, w, op = {}) => {
    const { puff = 0.5, sweep = 0, flare = 0, dw = 1 } = op;
    const sT = Math.sin(th), cT = Math.cos(th), sP = Math.sin(ph), cP = Math.cos(ph);
    const dir = V3(-cP * sT, cT, sP * sT), rt = V3(dir.x * hw * 1.05, dir.y * hh * 1.05, dir.z * hd * 1.05), down = V3(-cP * cT, -sT, sP * cT), side = V3(sP, 0, cP), pts = [];
    for (let i = 0; i <= 3; i++) { const t = i / 3; pts.push(rt.clone().addScaledVector(down, len * t * dw).addScaledVector(dir, len * (puff * Math.sin(t * Math.PI) * 0.6 + flare * t * t + (1 - dw) * t)).addScaledVector(side, sweep * len * t * t)); }
    return { pts, w };
  };
  const lockGeo = ({ pts, w }) => {
    const cu = new T.CatmullRomCurve3(pts), S = 8, R = 6, pos = [], col = [], idx = [], c = new T.Color();
    for (let i = 0; i <= S; i++) {
      const u = i / S, p = cu.getPoint(u), tg = cu.getTangent(u).normalize(), rf = p.clone().normalize();
      const Bv = new T.Vector3().crossVectors(tg, rf); if (Bv.lengthSq() < 1e-6) Bv.set(1, 0, 0); Bv.normalize();
      const Nv = new T.Vector3().crossVectors(Bv, tg).normalize(), kk = Math.pow(1 - u, 0.85) * (u < 0.12 ? 0.75 + u * 2 : 1), wi = w * kk, ti = w * 0.42 * kk;
      c.copy(cA).lerp(cB, u);
      for (let j = 0; j < R; j++) { const a = j / R * Math.PI * 2, cs = Math.cos(a) * wi, sn = Math.sin(a) * ti; pos.push(p.x + Bv.x * cs + Nv.x * sn, p.y + Bv.y * cs + Nv.y * sn, p.z + Bv.z * cs + Nv.z * sn); col.push(c.r, c.g, c.b); }
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R, cc = (i + 1) * R + j, d = (i + 1) * R + (j + 1) % R; idx.push(a, cc, b, b, cc, d); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g.toNonIndexed();
  };
  const HS = {
    spiky: { fr: [7, 0.05], sd: [3, 0.1, 0.25], bk: [9, 0.1, 0.22], top: 6, ahoge: true, tail: false, wF: 0.017, wB: 0.02 },
    short: { fr: [7, 0.05], sd: [3, 0.07, 0.1], bk: [8, 0.08, 0.15], top: 0, ahoge: false, tail: false, wF: 0.018, wB: 0.022 },
    long: { fr: [7, 0.055], sd: [4, 0.2, 0.05], bk: [10, 0.28, 0.05], top: 0, ahoge: false, tail: false, wF: 0.018, wB: 0.024 },
    ponytail: { fr: [7, 0.05], sd: [3, 0.1, 0.1], bk: [6, 0.07, 0.1], top: 0, ahoge: false, tail: true, wF: 0.018, wB: 0.022 },
  }, hs = HS[o.hairStyle] || HS.spiky, HG = { front: [], sideL: [], sideR: [], back: [], tail: [] }, jit = (a) => (rnd() - 0.5) * a, PI = Math.PI;
  for (let i = 0; i < hs.fr[0]; i++) { const f = i / (hs.fr[0] - 1) - 0.5; HG.front.push(strand(0.3 * PI + jit(0.03), PI / 2 + f * 1.9, hs.fr[1] * (0.8 + rnd() * 0.5) * (1 - Math.abs(f) * 0.35), hs.wF, { puff: 0.7, sweep: f * 1.1 + jit(0.3), flare: 0.15 })); }
  for (let i = 0; i < hs.top; i++) HG.front.push(strand(0.14 * PI + jit(0.04), PI / 2 + (i / hs.top - 0.5) * 3 + jit(0.3), 0.06 + jit(0.02), hs.wF * 0.9, { puff: 0.2, flare: 0.5, dw: 0.35 }));
  for (let i = 0; i < hs.sd[0]; i++) { const th = 0.46 * PI + i * 0.07 * PI, len = hs.sd[1] * (1 - i * 0.15); HG.sideL.push(strand(th, PI + jit(0.25), len, hs.wB, { flare: hs.sd[2], puff: 0.4 })); HG.sideR.push(strand(th, jit(0.25), len, hs.wB, { flare: hs.sd[2], puff: 0.4 })); }
  for (let i = 0; i < hs.bk[0]; i++) { const f = i / (hs.bk[0] - 1) - 0.5; HG.back.push(strand(0.44 * PI + (i % 3) * 0.07 * PI, 1.5 * PI + f * 2.4, hs.bk[1] * (0.85 + rnd() * 0.3), hs.wB, { flare: hs.bk[2], puff: 0.3 })); }
  if (hs.tail) for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.008; HG.tail.push({ w: 0.02, pts: [V3(x, 0.045, -0.058), V3(x * 1.4, 0.052, -0.088), V3(x * 2, 0.012, -0.118 - i * 0.002), V3(x * 2.4, -0.05, -0.122), V3(x * 2.6, -0.12, -0.108)] }); }
  if (hs.ahoge) HG.front.push({ w: 0.009, pts: [V3(0, 0.07, 0.02), V3(0, 0.1, 0.028), V3(0.012, 0.128, 0.04), V3(0.034, 0.142, 0.05)] });
  const SEC = [];
  const sec = (n, node, cfg) => SEC.push(Object.assign({ n, node, base: [0, 0], k: 60, z: 0.35, gF: 0, gY: 0, gS: 0.03, gD: 0, gV: 0, ph: rnd() * 6, x: [0, 0], v: [0, 0] }, cfg));
  for (const [name, list, O, cfg] of [
    ['hairFront', HG.front, V3(0, hh * 0.85, hd * 0.55), { gF: 0.3, gD: 0.05, gY: 0.04, gS: 0.025 }], ['hairSideL', HG.sideL, V3(hw * 0.95, hh * 0.15, 0), { gF: 0.3, gD: 0.06, gY: 0.05 }],
    ['hairSideR', HG.sideR, V3(-hw * 0.95, hh * 0.15, 0), { gF: 0.3, gD: 0.06, gY: -0.05 }], ['hairBack', HG.back, V3(0, hh * 0.4, -hd * 0.85), { gF: 0.5, gD: 0.07, gS: 0.04, gV: 0.4 }],
    ['hairTail', HG.tail, V3(0, hh * 0.6, -hd * 0.95), { gF: 0.6, gD: 0.08, gS: 0.07, gV: 0.5, k: 45, z: 0.28 }]]) {
    if (!list.length) continue;
    const pv = mk(name, head, O.x, hy + O.y, O.z); addMesh(pv, list.map((s) => P(lockGeo(s), null, -O.x, -O.y, -O.z))); sec(name, pv, cfg);
  }
  /* ---- áo choàng (tuỳ chọn) ---- */
  if (o.cape !== null && o.cape !== false) {
    const cc = C(o.cape), cTop = mk('capeTop', chest, 0, 0.15, -0.07), cBot = mk('capeBot', cTop, 0, -0.12, -0.004);
    const pl = (w, h) => { const g = new T.PlaneGeometry(w, h, 4, 3).translate(0, -h / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.014 * Math.pow(p.getX(i) / (w / 2), 2)); g.computeVertexNormals(); return g; };
    addMesh(cTop, [P(pl(0.2, 0.13), cc)], toon(true)); addMesh(cBot, [P(pl(0.23, 0.17), (x, y, z) => cc.clone().lerp(cl.trim, y < -0.15 ? 0.85 : 0))], toon(true));
    sec('capeTop', cTop, { base: [0.1, 0], gF: 0.55, gD: 0.08, gS: 0.04, gV: 0.5, k: 34, z: 0.4 }); sec('capeBot', cBot, { gF: 0.35, gD: 0.06, gS: 0.06, gV: 0.4, k: 26, z: 0.35 });
  }
  const anchor = (n, parent, x, y, z) => { const a = new T.Object3D(); a.name = n; a.position.set(x, y, z); parent.add(a); return a; };
  const anchors = { handL: anchor('handL', wrL, 0, -0.04, 0.01), handR: anchor('handR', wrR, 0, -0.04, 0.01), chest: anchor('chest', chest, 0, 0.06, 0.07), head: anchor('head', head, 0, hy + 0.1, 0), aim: anchor('aim', chest, 0, 0.08, 0.2), feet: anchor('feet', root, 0, 0, 0) };

  /* ================= ANIMATION: pose theo lớp + lò xo giảm chấn ================= */
  const JN = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'hpL', 'hpR', 'knL', 'knR', 'anL', 'anR'], IX = {}; JN.forEach((n, i) => IX[n] = i * 3);
  const UP = new Set(['spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR']);
  const SP = { hips: [150, 0.8], spine: [130, 0.7], chest: [130, 0.65], neck: [120, 0.7], head: [110, 0.6], shL: [115, 0.6], shR: [115, 0.6], elL: [120, 0.6], elR: [120, 0.6], wrL: [110, 0.55], wrR: [110, 0.55], hpL: [170, 0.8], hpR: [170, 0.8], knL: [170, 0.75], knR: [170, 0.75], anL: [170, 0.7], anR: [170, 0.7] };
  const N = JN.length * 3, X = new Float32Array(N), Vv = new Float32Array(N), G = new Float32Array(N);
  const Pl = new Float32Array(N), Pa = new Float32Array(N), Pd = new Float32Array(N), Pu = new Float32Array(N), Ph = new Float32Array(N), Pk = new Float32Array(N);
  const pSet = (P_, n, x = 0, y = 0, z = 0) => { const i = IX[n]; P_[i] = x; P_[i + 1] = y; P_[i + 2] = z; };
  const pAdd = (P_, n, x = 0, y = 0, z = 0) => { const i = IX[n]; P_[i] += x; P_[i + 1] += y; P_[i + 2] += z; };
  const kick = (n, c, v) => { Vv[IX[n] + c] += v; };
  pSet(Pk, 'hips', -1.52); pSet(Pk, 'head', 0.12, 0.2); pSet(Pk, 'shL', 0.2, 0, 0.55); pSet(Pk, 'shR', 0.1, 0, -0.55); pSet(Pk, 'elL', -0.2); pSet(Pk, 'elR', -0.3); pSet(Pk, 'hpL', 0, 0, 0.12); pSet(Pk, 'hpR', 0, 0, -0.12); pSet(Pk, 'knL', 0.1); pSet(Pk, 'knR', 0.2);
  let time = 0, phase = 0, air = 0, dashW = 0, actW = 0, deadW = 0, dead = false, prevG = true, prevVy = 0, landT = 0, landI = 0, hitT = 0, hitFlash = 0, blinkT = 2 + rnd() * 2, blinkNow = 0, stepIdx = 0;
  let act = null, holdName = null, exprBase = 'neutral', exprCur = '', hipY = 0, hipV = 0, prevYaw = 0;
  const ev = (n) => { if (api.onEvent) api.onEvent(n); };

  function update(dt, st = {}) {
    dt = clamp(dt || 0, 0, 1 / 20); if (!dt) return;
    time += dt; const t = time;
    const sp = st.speed || 0, grounded = st.grounded !== false, vy = st.vy || 0, dash = !!st.dash;
    const m = clamp(sp / o.runSpeed, 0, 1.6), a = Math.min(m, 1), wi = 1 - a, ease = (c, g, k) => c + (g - c) * (1 - Math.exp(-k * dt));
    if (grounded && !prevG) { landT = 0.24; landI = clamp(-prevVy / o.jumpSpeed, 0.3, 1); ev('land'); }
    prevG = grounded; prevVy = vy; landT = Math.max(0, landT - dt);
    air = ease(air, grounded ? 0 : 1, 14); dashW = ease(dashW, dash ? 1 : 0, 16); deadW = ease(deadW, dead ? 1 : 0, 7);
    Pl.fill(0); Pa.fill(0); Pd.fill(0); Pu.fill(0); Ph.fill(0);
    let dy = 0;
    /* -- Idle: thở, dồn trọng tâm, đảo đầu -- */
    const sw = Math.sin(t * 0.65), br = Math.sin(t * 2.1);
    pAdd(Pl, 'hips', 0, 0.03 * Math.sin(t * 0.4) * wi, 0.04 * sw * wi); pAdd(Pl, 'spine', 0.02 * wi, 0, -0.02 * sw * wi); pAdd(Pl, 'chest', 0.014 * br * wi);
    pAdd(Pl, 'head', 0.03 * Math.sin(t * 0.51) * wi, (0.16 * Math.sin(t * 0.37) + 0.06 * Math.sin(t * 0.93)) * wi);
    pAdd(Pl, 'shL', 0, 0, 0.1 + 0.02 * br * wi); pAdd(Pl, 'shR', 0, 0, -0.1 - 0.02 * br * wi); pAdd(Pl, 'elL', -0.22 * wi); pAdd(Pl, 'elR', -0.22 * wi);
    pAdd(Pl, 'hpL', 0, 0, 0.035 * wi); pAdd(Pl, 'hpR', 0, 0, -0.035 * wi); pAdd(Pl, 'knL', (0.06 + 0.07 * Math.max(0, sw)) * wi); pAdd(Pl, 'knR', (0.06 + 0.07 * Math.max(0, -sw)) * wi);
    dy += 0.0015 * br * wi;
    /* -- Run: chân/tay đối pha, thân xoắn ngược hông, đầu ổn định, nhún theo 2 bước -- */
    if (m > 0.04) phase += dt * lerp(10, 16.5, a);
    if (a > 0.001) {
      const swing = 0.82 * a, kmax = 1.15 * a, arm = 0.8 * a;
      for (const [off, hp, kn, an, sh, el] of [[0, 'hpL', 'knL', 'anL', 'shL', 'elL'], [Math.PI, 'hpR', 'knR', 'anR', 'shR', 'elR']]) {
        const p = phase + off, sn = Math.sin(p), kf = 0.2 * a + kmax * Math.pow(Math.max(0, Math.cos(p + 0.6)), 1.2);
        pAdd(Pl, hp, -swing * sn); pAdd(Pl, kn, kf); pAdd(Pl, an, a * (0.5 * Math.max(0, -sn) - 0.3 * Math.max(0, sn)));
        pAdd(Pl, sh, arm * sn); pAdd(Pl, el, -(0.75 * a + 0.55 * a * Math.max(0, -sn)));
      }
      const sn = Math.sin(phase);
      pAdd(Pl, 'hips', 0.06 * a, -0.12 * a * sn, 0.04 * a * Math.cos(phase)); pAdd(Pl, 'chest', 0.07 * a, 0.2 * a * sn); pAdd(Pl, 'spine', 0.12 * a); pAdd(Pl, 'head', -0.15 * a, -0.1 * a * sn);
      dy += -0.012 * a + 0.017 * a * Math.cos(2 * phase);
      const si = Math.floor((phase - Math.PI / 2) / Math.PI); if (si !== stepIdx) { stepIdx = si; if (grounded && a > 0.3) ev('footstep'); }
    }
    /* -- Trên không: nhảy co chân giơ tay, rơi dang tay -- */
    const r = clamp(vy / o.jumpSpeed, -1, 1), up = Math.max(0, r), dn = Math.max(0, -r);
    pSet(Pa, 'hips', 0.04); pSet(Pa, 'spine', 0.08 * up - 0.02 * dn); pSet(Pa, 'chest', 0.05); pSet(Pa, 'head', -0.12 * up);
    pSet(Pa, 'hpL', -0.6 * up - 0.25 * dn, 0, 0.05); pSet(Pa, 'hpR', 0.25 * up - 0.1 * dn, 0, -0.05); pSet(Pa, 'knL', up + 0.4 * dn); pSet(Pa, 'knR', 0.55 * up + 0.55 * dn); pSet(Pa, 'anL', 0.4); pSet(Pa, 'anR', 0.5);
    pSet(Pa, 'shL', -1.15 * up + 0.3 * dn, 0, 0.35 + 0.65 * dn); pSet(Pa, 'shR', 0.3 * up + 0.3 * dn, 0, -(0.35 + 0.65 * dn)); pSet(Pa, 'elL', -0.5 - 0.3 * up); pSet(Pa, 'elR', -0.5);
    /* -- Tiếp đất: gập gối, hạ hông rồi bật lại -- */
    if (landT > 0) {
      const lw = Math.pow(landT / 0.24, 1.4) * landI;
      pAdd(Pl, 'hpL', -0.5 * lw); pAdd(Pl, 'hpR', -0.5 * lw); pAdd(Pl, 'knL', 0.9 * lw); pAdd(Pl, 'knR', 0.9 * lw); pAdd(Pl, 'anL', -0.3 * lw); pAdd(Pl, 'anR', -0.3 * lw);
      pAdd(Pl, 'spine', 0.22 * lw); pAdd(Pl, 'head', -0.1 * lw); pAdd(Pl, 'shL', 0, 0, 0.35 * lw); pAdd(Pl, 'shR', 0, 0, -0.35 * lw); dy -= 0.075 * lw;
    }
    /* -- Dash: nghiêng người, tay ra sau, một chân trước một chân sau -- */
    pSet(Pd, 'hips', 0.22); pSet(Pd, 'spine', 0.3); pSet(Pd, 'chest', 0.12); pSet(Pd, 'head', -0.32); pSet(Pd, 'shL', 0.95, 0, 0.25); pSet(Pd, 'shR', 0.95, 0, -0.25); pSet(Pd, 'elL', -0.35); pSet(Pd, 'elR', -0.35);
    pSet(Pd, 'hpL', -0.95); pSet(Pd, 'knL', 0.6); pSet(Pd, 'anL', 0.2); pSet(Pd, 'hpR', 0.75); pSet(Pd, 'knR', 0.15); pSet(Pd, 'anR', 0.6);
    /* -- Hành động thân trên (ghi đè tay, vai, thân, đầu; chân vẫn chạy theo lớp nền) -- */
    let actTarget = 0, aDy = 0;
    if (act) {
      act.t += dt; const u = act.t;
      if (act.name === 'cast') {
        if (u < 0.16) { pSet(Pu, 'shR', 0.7, 0, -0.55); pSet(Pu, 'elR', -1.25); pSet(Pu, 'shL', -0.75, 0, 0.3); pSet(Pu, 'elL', -0.9); pSet(Pu, 'chest', -0.06, -0.5); pSet(Pu, 'spine', -0.04, -0.12); pSet(Pu, 'head', 0.05, 0.25); }
        else {
          if (!act.fired) { act.fired = true; kick('shR', 0, -26); kick('chest', 1, 7); ev('release'); if (act.onRelease) act.onRelease(); }
          const k2 = u < 0.34 ? 1 : 0.55;
          pSet(Pu, 'shR', -1.5 * k2, 0, -0.12); pSet(Pu, 'elR', -0.1); pSet(Pu, 'shL', 0.55, 0, 0.4); pSet(Pu, 'elL', -0.5); pSet(Pu, 'chest', 0.16 * k2, 0.42 * k2); pSet(Pu, 'spine', 0.1 * k2, 0.12 * k2); pSet(Pu, 'head', -0.08, -0.2);
        }
        actTarget = u < 0.46 ? 1 : 0; aDy = -0.02; if (u > 0.7) act = null;
      } else if (act.name === 'slash') {
        if (u < 0.2) { pSet(Pu, 'shR', -2.55, 0, -0.5); pSet(Pu, 'elR', -0.9); pSet(Pu, 'shL', -0.6, 0, 0.5); pSet(Pu, 'elL', -0.7); pSet(Pu, 'chest', -0.14, -0.38); pSet(Pu, 'spine', -0.08, -0.1); pSet(Pu, 'head', 0.1, 0.3); }
        else {
          if (!act.fired) { act.fired = true; kick('shR', 0, 24); kick('chest', 1, 9); ev('release'); if (act.onRelease) act.onRelease(); }
          const k2 = u < 0.36 ? 1 : 0.5;
          pSet(Pu, 'shR', -0.7 * k2, 0, 0.45 * k2); pSet(Pu, 'elR', -0.35); pSet(Pu, 'shL', 0.8, 0, 0.3); pSet(Pu, 'elL', -0.4); pSet(Pu, 'chest', 0.35 * k2, 0.55 * k2); pSet(Pu, 'spine', 0.2 * k2, 0.2 * k2); pSet(Pu, 'head', -0.1, -0.3);
        }
        actTarget = u < 0.5 ? 1 : 0; aDy = -0.03; if (u > 0.78) act = null;
      }
    } else if (holdName === 'charge') {
      const tr = Math.sin(t * 38) * 0.02;
      pSet(Pu, 'shL', -0.95, 0, 0.5 + tr); pSet(Pu, 'shR', -0.95, 0, -0.5 - tr); pSet(Pu, 'elL', -1.75); pSet(Pu, 'elR', -1.75); pSet(Pu, 'chest', 0.1 + tr); pSet(Pu, 'spine', 0.12); pSet(Pu, 'head', 0.06);
      actTarget = 1; aDy = -0.03;
    } else if (holdName === 'channel') {
      const tr = Math.sin(t * 30) * 0.015;
      pSet(Pu, 'shL', -1.45 + tr, 0, 0.18); pSet(Pu, 'shR', -1.45 - tr, 0, -0.18); pSet(Pu, 'elL', -0.15); pSet(Pu, 'elR', -0.15); pSet(Pu, 'chest', 0.08); pSet(Pu, 'spine', 0.08); pSet(Pu, 'head', -0.05);
      actTarget = 1; aDy = -0.015;
    }
    actW = ease(actW, actTarget, actTarget ? 16 : 9);
    /* -- Trúng đòn: giật ngược thân, dang tay -- */
    if (hitT > 0) { hitT = Math.max(0, hitT - dt); const h = Math.pow(hitT / 0.4, 1.5); pAdd(Ph, 'hips', -0.12 * h); pAdd(Ph, 'chest', -0.2 * h); pAdd(Ph, 'head', -0.25 * h); pAdd(Ph, 'shL', 0, 0, 0.35 * h); pAdd(Ph, 'shR', 0, 0, -0.35 * h); pAdd(Ph, 'elL', -0.3 * h); pAdd(Ph, 'elR', -0.3 * h); pAdd(Ph, 'knL', 0.2 * h); pAdd(Ph, 'knR', 0.2 * h); }
    /* -- Trộn các lớp rồi đẩy qua lò xo -- */
    for (let i = 0; i < JN.length; i++) {
      const n = JN[i], upper = UP.has(n), [k, z] = SP[n], d = 2 * Math.sqrt(k) * z;
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c; let v = Pl[q]; v = lerp(v, Pa[q], air); v = lerp(v, Pd[q], dashW); if (upper) v = lerp(v, Pu[q], actW); v += Ph[q]; v = lerp(v, Pk[q], deadW);
        Vv[q] += (k * (v - X[q]) - d * Vv[q]) * dt; X[q] += Vv[q] * dt;
      }
      J[n].rotation.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    }
    let tgtY = lerp(lerp(dy, 0, air), -0.035, dashW) + aDy * actW; tgtY = lerp(tgtY, -0.42, deadW);
    hipV += (220 * (tgtY - hipY) - 2 * Math.sqrt(220) * 0.7 * hipV) * dt; hipY += hipV * dt; hips.position.y = 0.5 + hipY;
    /* -- Chuyển động phụ: tóc, áo choàng bay ngược chiều chạy, trễ theo cử động đầu -- */
    let dyaw = root.rotation.y - prevYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); prevYaw = root.rotation.y;
    const yr = clamp(dyaw / dt, -9, 9), fwd = clamp(sp / o.runSpeed, 0, 1.4), hVx = Vv[IX.head], fall = clamp(-vy / o.jumpSpeed, 0, 1);
    for (const s of SEC) {
      const tx = s.base[0] + s.gF * fwd - s.gD * hVx + s.gV * fall + s.gS * Math.sin(t * 1.9 + s.ph), tz = s.base[1] - s.gY * yr + s.gS * 0.7 * Math.sin(t * 1.3 + s.ph * 1.7), d = 2 * Math.sqrt(s.k) * s.z;
      s.v[0] += (s.k * (tx - s.x[0]) - d * s.v[0]) * dt; s.x[0] += s.v[0] * dt; s.v[1] += (s.k * (tz - s.x[1]) - d * s.v[1]) * dt; s.x[1] += s.v[1] * dt;
      s.node.rotation.x = s.x[0]; s.node.rotation.z = s.x[1];
    }
    /* -- Biểu cảm: chớp mắt tự động, nhăn mặt khi trúng đòn, tập trung khi ra chiêu -- */
    blinkT -= dt; if (blinkT <= 0) { blinkNow = 0.13; blinkT = 2.4 + rnd() * 3; } blinkNow = Math.max(0, blinkNow - dt); hitFlash = Math.max(0, hitFlash - dt);
    const ex = hitFlash > 0 ? 'hurt' : dead || blinkNow > 0 ? 'blink' : act || holdName ? 'focus' : exprBase;
    if (ex !== exprCur) { exprCur = ex; const tx = faceTex(ex); if (tx) faceMat.map = tx; }
  }
  const api = {
    root, pivots: J, anchors, height: o.H, onEvent: null, update,
    play(name, op = {}) { if (name === 'hit') { hitT = 0.4; hitFlash = 0.5; kick('chest', 0, -7); kick('head', 0, -10); kick('spine', 0, -4); kick('shL', 2, 6); kick('shR', 2, -6); ev('hit'); return; } holdName = null; act = { name, t: 0, fired: false, onRelease: op.onRelease }; },
    hold(name) { holdName = name || null; if (name) act = null; },
    setExpression(e) { exprBase = e; }, setOutline(on) { outlines.forEach((l) => { l.visible = !!on; }); },
    die() { dead = true; act = null; holdName = null; }, revive() { dead = false; },
    dispose() { root.traverse((n) => { if (n.geometry) n.geometry.dispose(); }); faceMat.dispose(); if (root.parent) root.parent.remove(root); },
  };
  update(1 / 60, {}); // tạo pose đầu tiên
  return api;
}
