// @ts-nocheck
/**
 * VrmCharacter.ts: nạp model anime VRM (VRoid) làm Player/NPC và điều khiển bằng bộ hoạt ảnh lớp + lò xo.
 * Cần cài một thư viện: npm i @pixiv/three-vrm (MIT). Model mẫu bên dưới đều CC0 (giấy phép ghi trong từng tệp .vrm).
 *
 *   import { createCharacter, pickVariant } from './VrmCharacter';
 *   const hero = createCharacter({ model: 'sakurada', H: 2.95, runSpeed: 14 });   // trả về NGAY (hiện nhân vật procedural
 *   scene.add(hero.root);                                                           // tạm thời), VRM tải xong thì tự thay
 *   hero.update(dt, { speed, grounded, vy, dash });  // mỗi frame
 *   hero.play('cast', { onRelease }); hero.hold('charge'); hero.hold(null); hero.play('hit'); hero.die(); hero.revive();
 *   hero.anchors.handR ...   // điểm gắn VFX (đối tượng cố định, không đổi khi VRM tải xong)
 *   hero.ready.then(() => ...);  hero.setDetail(0|1|2);  hero.lookAt(camera);
 *   const npc = createCharacter(pickVariant('thuong-nhan-phu'));   // mỗi id ra một model + màu tóc + chiều cao ổn định
 * Tệp .vrm: ưu tiên /models/<tên>.vrm (bản đã thu nhỏ texture), không có thì tải thẳng từ GitHub.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as BGU from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { createAnimeCharacter } from './AnimeCharacter';

const RAW = 'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/';
export const VRM_MODELS = {
  sakurada: { file: 'Sakurada_Fumiriya.vrm', gender: 'm', note: 'nam, đồng phục, tóc cam' },
  shibu: { file: 'Sendagaya_Shibu.vrm', gender: 'f', note: 'nữ, đồng phục, tóc đen ngắn' },
  shino: { file: 'Sendagaya_Shino.vrm', gender: 'f', note: 'nữ, đồng phục, tóc đen dài' },
  darkness: { file: 'Darkness_Shibu.vrm', gender: 'f', note: 'nữ, váy hoa, tóc đỏ' },
  victoria: { file: 'Victoria_Rubin.vrm', gender: 'f', note: 'nữ, váy công chúa, tóc vàng' },
  vita: { file: 'Vita.vrm', gender: 'f', note: 'nữ, đồ viễn tưởng, tóc bạc' },
  vivi: { file: 'Vivi.vrm', gender: 'f', note: 'nữ, váy xanh, tóc nâu' },
  hairmale: { file: 'HairSample_Male.vrm', gender: 'm', note: 'nam, áo thun, tóc mẫu' },
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const BUF = new Map();   // cache ArrayBuffer theo url để NPC cùng model không tải lại

async function fetchBuffer(urls) {
  let err;
  for (const u of urls) {
    try { if (!BUF.has(u)) BUF.set(u, fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); })); const b = await BUF.get(u); if (b.byteLength > 1000 && new Uint8Array(b, 0, 4)[0] === 0x67) return b; BUF.delete(u); throw new Error('không phải tệp glb: ' + u); }
    catch (e) { err = e; BUF.delete(u); }
  }
  throw err || new Error('không có url');
}

/* ================= Bộ hoạt ảnh (dùng chung ý tưởng với AnimeCharacter): pose theo lớp + lò xo ================= */
function makeAnim(o, ev) {
  const JN = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'hpL', 'hpR', 'knL', 'knR', 'anL', 'anR'], IX = {}; JN.forEach((n, i) => IX[n] = i * 3);
  const UP = new Set(['spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR']);
  const SP = { hips: [150, 0.8], spine: [130, 0.7], chest: [130, 0.65], neck: [120, 0.7], head: [110, 0.6], shL: [115, 0.6], shR: [115, 0.6], elL: [120, 0.6], elR: [120, 0.6], wrL: [110, 0.55], wrR: [110, 0.55], hpL: [170, 0.8], hpR: [170, 0.8], knL: [170, 0.75], knR: [170, 0.75], anL: [170, 0.7], anR: [170, 0.7] };
  const N = JN.length * 3, X = new Float32Array(N), Vv = new Float32Array(N);
  const Pl = new Float32Array(N), Pa = new Float32Array(N), Pd = new Float32Array(N), Pu = new Float32Array(N), Ph = new Float32Array(N), Pk = new Float32Array(N);
  const pSet = (P_, n, x = 0, y = 0, z = 0) => { const i = IX[n]; P_[i] = x; P_[i + 1] = y; P_[i + 2] = z; };
  const pAdd = (P_, n, x = 0, y = 0, z = 0) => { const i = IX[n]; P_[i] += x; P_[i + 1] += y; P_[i + 2] += z; };
  const kick = (n, c, v) => { Vv[IX[n] + c] += v; };
  pSet(Pk, 'hips', -1.52); pSet(Pk, 'head', 0.12, 0.2); pSet(Pk, 'shL', 0.2, 0, 0.55); pSet(Pk, 'shR', 0.1, 0, -0.55); pSet(Pk, 'elL', -0.2); pSet(Pk, 'elR', -0.3); pSet(Pk, 'hpL', 0, 0, 0.12); pSet(Pk, 'hpR', 0, 0, -0.12); pSet(Pk, 'knL', 0.1); pSet(Pk, 'knR', 0.2);
  let time = 0, phase = 0, air = 0, dashW = 0, actW = 0, deadW = 0, dead = false, prevG = true, prevVy = 0, landT = 0, landI = 0, hitT = 0, hitFlash = 0, blinkT = 2.5, blinkNow = 0, stepIdx = 0;
  let act = null, holdName = null, exprBase = 'neutral', exprNow = 'neutral', hipY = 0, hipV = 0, seed = 12345, fist = 0.28;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) / 4294967296); };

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
    /* Idle: thở, dồn trọng tâm, đảo đầu */
    const sw = Math.sin(t * 0.65), br = Math.sin(t * 2.1);
    pAdd(Pl, 'hips', 0, 0.03 * Math.sin(t * 0.4) * wi, 0.04 * sw * wi); pAdd(Pl, 'spine', 0.02 * wi, 0, -0.02 * sw * wi); pAdd(Pl, 'chest', 0.014 * br * wi);
    pAdd(Pl, 'head', 0.03 * Math.sin(t * 0.51) * wi, (0.16 * Math.sin(t * 0.37) + 0.06 * Math.sin(t * 0.93)) * wi);
    pAdd(Pl, 'shL', 0, 0, 0.1 + 0.02 * br * wi); pAdd(Pl, 'shR', 0, 0, -0.1 - 0.02 * br * wi); pAdd(Pl, 'elL', -0.22 * wi); pAdd(Pl, 'elR', -0.22 * wi);
    pAdd(Pl, 'hpL', 0, 0, 0.035 * wi); pAdd(Pl, 'hpR', 0, 0, -0.035 * wi); pAdd(Pl, 'knL', (0.06 + 0.07 * Math.max(0, sw)) * wi); pAdd(Pl, 'knR', (0.06 + 0.07 * Math.max(0, -sw)) * wi);
    dy += 0.0015 * br * wi;
    /* Run */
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
    /* Trên không */
    const r = clamp(vy / o.jumpSpeed, -1, 1), up = Math.max(0, r), dn = Math.max(0, -r);
    pSet(Pa, 'hips', 0.04); pSet(Pa, 'spine', 0.08 * up - 0.02 * dn); pSet(Pa, 'chest', 0.05); pSet(Pa, 'head', -0.12 * up);
    pSet(Pa, 'hpL', -0.6 * up - 0.25 * dn, 0, 0.05); pSet(Pa, 'hpR', 0.25 * up - 0.1 * dn, 0, -0.05); pSet(Pa, 'knL', up + 0.4 * dn); pSet(Pa, 'knR', 0.55 * up + 0.55 * dn); pSet(Pa, 'anL', 0.4); pSet(Pa, 'anR', 0.5);
    pSet(Pa, 'shL', -1.15 * up + 0.3 * dn, 0, 0.35 + 0.65 * dn); pSet(Pa, 'shR', 0.3 * up + 0.3 * dn, 0, -(0.35 + 0.65 * dn)); pSet(Pa, 'elL', -0.5 - 0.3 * up); pSet(Pa, 'elR', -0.5);
    /* Tiếp đất */
    if (landT > 0) {
      const lw = Math.pow(landT / 0.24, 1.4) * landI;
      pAdd(Pl, 'hpL', -0.5 * lw); pAdd(Pl, 'hpR', -0.5 * lw); pAdd(Pl, 'knL', 0.9 * lw); pAdd(Pl, 'knR', 0.9 * lw); pAdd(Pl, 'anL', -0.3 * lw); pAdd(Pl, 'anR', -0.3 * lw);
      pAdd(Pl, 'spine', 0.22 * lw); pAdd(Pl, 'head', -0.1 * lw); pAdd(Pl, 'shL', 0, 0, 0.35 * lw); pAdd(Pl, 'shR', 0, 0, -0.35 * lw); dy -= 0.075 * lw;
    }
    /* Dash */
    pSet(Pd, 'hips', 0.22); pSet(Pd, 'spine', 0.3); pSet(Pd, 'chest', 0.12); pSet(Pd, 'head', -0.32); pSet(Pd, 'shL', 0.95, 0, 0.25); pSet(Pd, 'shR', 0.95, 0, -0.25); pSet(Pd, 'elL', -0.35); pSet(Pd, 'elR', -0.35);
    pSet(Pd, 'hpL', -0.95); pSet(Pd, 'knL', 0.6); pSet(Pd, 'anL', 0.2); pSet(Pd, 'hpR', 0.75); pSet(Pd, 'knR', 0.15); pSet(Pd, 'anR', 0.6);
    /* Hành động thân trên */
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
    actW = ease(actW, actTarget, actTarget ? 16 : 9); fist = clamp(0.28 + 0.62 * actW + 0.4 * a * (1 - actW), 0, 1);
    if (hitT > 0) { hitT = Math.max(0, hitT - dt); const h = Math.pow(hitT / 0.4, 1.5); pAdd(Ph, 'hips', -0.12 * h); pAdd(Ph, 'chest', -0.2 * h); pAdd(Ph, 'head', -0.25 * h); pAdd(Ph, 'shL', 0, 0, 0.35 * h); pAdd(Ph, 'shR', 0, 0, -0.35 * h); pAdd(Ph, 'elL', -0.3 * h); pAdd(Ph, 'elR', -0.3 * h); pAdd(Ph, 'knL', 0.2 * h); pAdd(Ph, 'knR', 0.2 * h); }
    for (let i = 0; i < JN.length; i++) {
      const n = JN[i], upper = UP.has(n), [k, z] = SP[n], d = 2 * Math.sqrt(k) * z;
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c; let v = Pl[q]; v = lerp(v, Pa[q], air); v = lerp(v, Pd[q], dashW); if (upper) v = lerp(v, Pu[q], actW); v += Ph[q]; v = lerp(v, Pk[q], deadW);
        Vv[q] += (k * (v - X[q]) - d * Vv[q]) * dt; X[q] += Vv[q] * dt;
      }
    }
    let tgtY = lerp(lerp(dy, 0, air), -0.035, dashW) + aDy * actW; tgtY = lerp(tgtY, -0.42, deadW);
    hipV += (220 * (tgtY - hipY) - 2 * Math.sqrt(220) * 0.7 * hipV) * dt; hipY += hipV * dt;
    blinkT -= dt; if (blinkT <= 0) { blinkNow = 0.13; blinkT = 2.4 + rnd() * 3; } blinkNow = Math.max(0, blinkNow - dt); hitFlash = Math.max(0, hitFlash - dt);
    exprNow = hitFlash > 0 ? 'hurt' : dead || blinkNow > 0 ? 'blink' : act || holdName ? 'focus' : exprBase;
  }
  return {
    JN, X, IX, update, get hipY() { return hipY; }, get expr() { return exprNow; }, get fist() { return fist; },
    play(name, op = {}) { if (name === 'hit') { hitT = 0.4; hitFlash = 0.5; kick('chest', 0, -7); kick('head', 0, -10); kick('spine', 0, -4); kick('shL', 2, 6); kick('shR', 2, -6); ev('hit'); return; } holdName = null; act = { name, t: 0, fired: false, onRelease: op.onRelease }; },
    hold(name) { holdName = name || null; if (name) act = null; }, setExpression(e) { exprBase = e; }, die() { dead = true; act = null; holdName = null; }, revive() { dead = false; },
  };
}

/* ================= Nạp VRM ================= */
const MAP = { hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head', shL: 'leftUpperArm', shR: 'rightUpperArm', elL: 'leftLowerArm', elR: 'rightLowerArm', wrL: 'leftHand', wrR: 'rightHand', hpL: 'leftUpperLeg', hpR: 'rightUpperLeg', knL: 'leftLowerLeg', knR: 'rightLowerLeg', anL: 'leftFoot', anR: 'rightFoot' };
const EXPR = { smile: ['happy', 1], hurt: ['sad', 1], focus: ['angry', 0.45], talk: ['aa', 0.7], blink: ['blink', 1] };

// gộp các SkinnedMesh cùng vật liệu + cùng skeleton (không có morph) thành một: 82 mesh -> khoảng 20
function mergeByMaterial(scene) {
  const merge = BGU.mergeGeometries || BGU.mergeBufferGeometries, buckets = new Map();
  scene.traverse((o) => { if (o.isSkinnedMesh && !(o.geometry.morphAttributes.position && o.geometry.morphAttributes.position.length)) { const k = o.skeleton.uuid + '|' + [].concat(o.material).map((m) => m.uuid).join('|'); (buckets.get(k) || buckets.set(k, []).get(k)).push(o); } });
  let removed = 0;
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => { const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) if (m.geometry.attributes[a]) g.setAttribute(a, m.geometry.attributes[a]); if (m.geometry.index) g.setIndex(m.geometry.index); return g; });
    let merged = null; try { merged = merge(geos, false); } catch (e) { merged = null; }
    if (!merged) continue;
    const src = list[0], mats = [].concat(src.material); merged.clearGroups(); if (mats.length > 1) mats.forEach((_, i) => merged.addGroup(0, merged.index.count, i));
    const mesh = new THREE.SkinnedMesh(merged, src.material); mesh.name = 'merged_' + (mats[0].name || ''); mesh.bindMode = src.bindMode; mesh.bind(src.skeleton, src.bindMatrix); mesh.frustumCulled = false; mesh.castShadow = true;
    mesh.position.copy(src.position); mesh.quaternion.copy(src.quaternion); mesh.scale.copy(src.scale); src.parent.add(mesh);
    for (const m of list) { m.parent.remove(m); m.geometry.dispose(); removed++; }
  }
  return removed;
}

export async function loadVrmCharacter(opts = {}) {
  const o = Object.assign({ model: 'sakurada', H: 2.95, runSpeed: 12, jumpSpeed: 9, baseUrl: '/models/', urls: null, buffer: null, merge: true, hairTint: null, heightScale: 1, thumbs: true }, opts);
  const def = VRM_MODELS[o.model] || { file: o.model };
  const urls = o.urls || [o.baseUrl + def.file, RAW + def.file];
  const buf = o.buffer || await fetchBuffer(urls);
  const loader = new GLTFLoader(); loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await new Promise((res, rej) => loader.parse(buf.slice(0), '', res, rej));
  const vrm = gltf.userData.vrm; if (!vrm) throw new Error('Tệp không phải VRM');
  try { VRMUtils.removeUnnecessaryVertices(gltf.scene); } catch (e) { /* bỏ qua */ }
  try { if (VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene); } catch (e) { /* bỏ qua */ }
  const v0 = vrm.meta && vrm.meta.metaVersion === '0'; if (VRMUtils.rotateVRM0) VRMUtils.rotateVRM0(vrm);
  const merged = o.merge ? mergeByMaterial(gltf.scene) : 0;
  const outlines = [];
  gltf.scene.traverse((n) => { if (n.isMesh) { n.frustumCulled = false; n.castShadow = true; [].concat(n.material).forEach((m) => { if (m.isOutline) outlines.push(m); }); } });
  if (o.hairTint != null) { const tc = new THREE.Color(o.hairTint); gltf.scene.traverse((n) => { if (n.isMesh) [].concat(n.material).forEach((m) => { if (/hair/i.test(m.name) && !m.isOutline) { if (m.color) m.color.multiply(tc); if (m.shadeColorFactor) m.shadeColorFactor.multiply(tc); } }); }); }
  /* chuẩn hoá: cao đúng H, chân chạm y = 0 */
  vrm.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(vrm.scene), modelH = box.max.y - box.min.y, s = (o.H * o.heightScale) / modelH;
  vrm.scene.scale.setScalar(s); vrm.scene.position.y = -box.min.y * s;
  const root = new THREE.Group(); root.name = 'VrmCharacter'; root.add(vrm.scene);
  const hum = vrm.humanoid, bone = (n) => hum.getNormalizedBoneNode(n), raw = (n) => hum.getRawBoneNode(n), hipsN = bone('hips'), restHip = hipsN.position.y, upperChest = bone('upperChest');
  let impl = null; const emit = (n) => { if (api.onEvent) api.onEvent(n); };
  impl = makeAnim(o, emit);
  /* anchors bám xương thô */
  const mkA = (n, parent, x, y, z) => { const a = new THREE.Object3D(); a.name = n; a.position.set(x, y, z); parent.add(a); return a; };
  const modelU = 1 / s;   // đơn vị mô hình trên 1 đơn vị thế giới
  const anchors = {
    handL: mkA('handL', raw('leftHand'), 0, 0, 0), handR: mkA('handR', raw('rightHand'), 0, 0, 0), chest: mkA('chest', raw(upperChest ? 'upperChest' : 'chest'), 0, 0, 0),
    head: mkA('head', raw('head'), 0, 0.12, 0), aim: mkA('aim', raw('head'), 0, 0, 0.4), feet: mkA('feet', root, 0, 0, 0),
  };
  const pivots = {}; for (const k in MAP) pivots[k] = raw(MAP[k]);
  /* áp dụng pose (Euler trong khung "mặt +Z, trái +X") lên xương chuẩn hoá. Tay: T-pose -> buông xuống bằng hệ số Rz(∓90°) */
  const eul = new THREE.Euler(0, 0, 0, 'XYZ'), qa = new THREE.Quaternion(), zax = new THREE.Vector3(0, 0, 1), xax = new THREE.Vector3(1, 0, 0);
  const oL = new THREE.Quaternion().setFromAxisAngle(zax, -Math.PI / 2), oLi = oL.clone().invert(), oR = new THREE.Quaternion().setFromAxisAngle(zax, Math.PI / 2), oRi = oR.clone().invert();
  const put = (name, x, y, z, mode) => {
    const node = bone(name); if (!node) return; eul.set(x, y, z); qa.setFromEuler(eul);
    if (mode === 'uL') qa.multiply(oL); else if (mode === 'uR') qa.multiply(oR); else if (mode === 'lL') qa.premultiply(oLi).multiply(oL); else if (mode === 'lR') qa.premultiply(oRi).multiply(oR);
    if (v0) { qa.x = -qa.x; qa.z = -qa.z; }
    node.quaternion.copy(qa);
  };
  const em = vrm.expressionManager, ew = { happy: 0, sad: 0, angry: 0, aa: 0, blink: 0 }; let detail = 0, lookTarget = null;
  const fingers = []; for (const [side, sgn] of [['left', -1], ['right', 1]]) for (const F of ['Index', 'Middle', 'Ring', 'Little']) ['Proximal', 'Intermediate', 'Distal'].forEach((S, k) => { const n = bone(side + F + S); if (n) fingers.push([n, 'z', sgn, [1.35, 1.45, 0.9][k]]); });
  if (o.thumbs !== false) for (const [side, sgn] of [['left', -1], ['right', 1]]) [['Metacarpal', 'x', 1, 0.7], ['Proximal', 'z', sgn, 0.5], ['Distal', 'z', sgn, 0.6]].forEach(([S, kind, sg, amp]) => { const n = bone(side + 'Thumb' + S); if (n) fingers.push([n, kind, sg, amp]); });
  const MODE = { shL: 'uL', shR: 'uR', elL: 'lL', elR: 'lR', wrL: 'lL', wrR: 'lR' };
  const update = (dt, st) => {
    dt = clamp(dt || 0, 0, 1 / 20); if (!dt) return;
    impl.update(dt, st); const X = impl.X;
    for (let i = 0; i < impl.JN.length; i++) {
      const j = impl.JN[i], x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2];
      if (j === 'chest' && upperChest) { put('chest', x * 0.5, y * 0.5, z * 0.5); put('upperChest', x * 0.5, y * 0.5, z * 0.5); } else put(MAP[j], x, y, z, MODE[j]);
    }
    for (const [n, kind, sgn, amp] of fingers) { qa.setFromAxisAngle(kind === 'x' ? xax : zax, sgn * impl.fist * amp); if (v0) { qa.x = -qa.x; qa.z = -qa.z; } n.quaternion.copy(qa); }   // ngón tay: nắm lỏng, siết khi ra chiêu
    hipsN.position.y = restHip + impl.hipY * modelH;
    if (em && detail < 2) {
      const ex = EXPR[impl.expr] || null;
      for (const k in ew) { const tgt = ex && ex[0] === k ? ex[1] : 0; ew[k] = lerp(ew[k], tgt, 1 - Math.exp(-(k === 'blink' ? 40 : 14) * dt)); em.setValue(k, ew[k]); }
    }
    const sb = vrm.springBoneManager; if (detail >= 2) vrm.springBoneManager = null; vrm.update(Math.min(dt, 1 / 30)); if (detail >= 2) vrm.springBoneManager = sb;
  };
  update(1 / 60, {});
  const api = {
    root, vrm, parser: gltf.parser, anchors, pivots, height: o.H, onEvent: null, update, merged, kind: 'vrm',
    play: (n, op) => impl.play(n, op), hold: (n) => impl.hold(n), setExpression: (e) => impl.setExpression(e), die: () => impl.die(), revive: () => impl.revive(),
    setOutline(on) { outlines.forEach((m) => { m.visible = !!on; }); },
    setDetail(n) { detail = n; api.setOutline(n < 1); },
    lookAt(obj) { lookTarget = obj; if (vrm.lookAt) vrm.lookAt.target = obj; },
    dispose() { VRMUtils.deepDispose(vrm.scene); if (root.parent) root.parent.remove(root); },
  };
  return api;
}

/* ================= Bọc ngoài: trả về ngay, tự thay procedural bằng VRM khi tải xong ================= */
export function createCharacter(opts = {}) {
  const o = Object.assign({ H: 2.95, runSpeed: 12, jumpSpeed: 9, fallback: true, outline: true }, opts);
  const root = new THREE.Group(); root.name = 'Character';
  const ph = o.fallback ? createAnimeCharacter(THREE, { H: o.H, runSpeed: o.runSpeed, jumpSpeed: o.jumpSpeed, hairStyle: o.hairStyle || 'spiky' }) : null;
  if (ph) root.add(ph.root);
  const anchors = {}, names = ['handL', 'handR', 'chest', 'head', 'aim', 'feet']; names.forEach((n) => { const a = new THREE.Object3D(); a.name = n; root.add(a); anchors[n] = a; });
  let impl = ph, ready = false, hold = null, dead = false, expr = 'neutral', detail = 0, look = null; const v = new THREE.Vector3(), q = new THREE.Quaternion(), rq = new THREE.Quaternion();
  const api = {
    root, anchors, pivots: ph ? ph.pivots : {}, height: o.H, onEvent: null, kind: 'placeholder', ready: null, get impl() { return impl; },
    update(dt, st) { if (!impl) return; impl.update(dt, st); root.updateWorldMatrix(true, false); root.getWorldQuaternion(rq); rq.invert(); for (const n of names) { const src = impl.anchors[n]; if (!src) continue; src.getWorldPosition(v); root.worldToLocal(v); anchors[n].position.copy(v); src.getWorldQuaternion(q); anchors[n].quaternion.copy(rq).multiply(q); } },
    play: (n, op) => impl && impl.play(n, op), hold(n) { hold = n || null; impl && impl.hold(n); }, setExpression(e) { expr = e; impl && impl.setExpression(e); },
    die() { dead = true; impl && impl.die(); }, revive() { dead = false; impl && impl.revive(); }, setOutline(on) { impl && impl.setOutline(on); },
    setDetail(n) { detail = n; impl && impl.setDetail && impl.setDetail(n); }, lookAt(obj) { look = obj; impl && impl.lookAt && impl.lookAt(obj); },
    dispose() { impl && impl.dispose(); if (root.parent) root.parent.remove(root); },
  };
  api.ready = loadVrmCharacter(o).then((c) => {
    if (ph) { root.remove(ph.root); ph.dispose(); }
    root.add(c.root); c.onEvent = (n) => api.onEvent && api.onEvent(n); impl = c; ready = true; api.kind = 'vrm'; api.pivots = c.pivots; api.vrm = c.vrm;
    c.setExpression(expr); if (hold) c.hold(hold); if (dead) c.die(); c.setDetail(detail); if (look) c.lookAt(look); if (!o.outline) c.setOutline(false);
    return api;
  }).catch((e) => { console.warn('[VrmCharacter] không nạp được VRM, giữ nhân vật dự phòng:', e); return api; });
  if (ph) ph.onEvent = (n) => api.onEvent && api.onEvent(n);
  return api;
}

/** Chọn model + màu tóc + chiều cao ổn định theo id (cùng id luôn ra cùng một người). gender: 'm' | 'f' | undefined */
export function pickVariant(id, gender) {
  let h = 2166136261; for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h >>>= 0;
  const keys = Object.keys(VRM_MODELS).filter((k) => !gender || VRM_MODELS[k].gender === gender), model = keys[h % keys.length];
  const hue = ((h >>> 8) % 360) / 360, tint = new THREE.Color().setHSL(hue, 0.25 + ((h >>> 16) % 30) / 100, 0.72);
  return { model, hairTint: (h >>> 4) % 3 === 0 ? tint.getHex() : null, heightScale: 0.94 + ((h >>> 20) % 13) / 100 };
}
