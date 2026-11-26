/** 动态放样管：沿折线控制点（自动圆角）逐帧重建，支持体表取样 */
class LiveLoft {
  constructor(rings, seg, mat, colorAt) {
    this.NR = rings; this.NS = seg; this.W = seg + 1;
    this.pos = new Float32Array(rings * this.W * 3); this.nor = new Float32Array(rings * this.W * 3);
    const g = (this.geo = new THREE.BufferGeometry()), idx = [], uv = [], col = [], c = new Color();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < rings; i++) for (let j = 0; j <= seg; j++) { uv.push(i / (rings - 1), j / seg); colorAt(i / (rings - 1), j / seg, c); col.push(c.r, c.g, c.b); }
    const W = this.W;
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + 1, d = a + W, e = d + 1; idx.push(a, b, d, b, e, d); }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    this.mesh = new Mesh(g, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    PEL.root.add(this.mesh);
    this.C = [...Array(rings)].map(() => V()); this.T = [...Array(rings)].map(() => V());
    this.cs = [...Array(seg + 1)].map((_, j) => [Math.cos((j / seg) * TAU), Math.sin((j / seg) * TAU)]);
  }
  /** center(t,out) 给中线，radii(t) 给 [法向半径, 侧向半径]，lat 为侧向参考轴 */
  build(center, radii, lat) {
    const { NR, NS, W, pos, nor, C, T } = this;
    for (let i = 0; i < NR; i++) center(i / (NR - 1), C[i]);
    for (let i = 0; i < NR; i++) {
      T[i].subVectors(C[Math.min(NR - 1, i + 1)], C[Math.max(0, i - 1)]).normalize();
      const z = _va.copy(lat).addScaledVector(T[i], -lat.dot(T[i])).normalize(), n = _vb.crossVectors(z, T[i]);
      const [rn, rz] = radii(i / (NR - 1));
      let o = i * W * 3;
      for (let j = 0; j <= NS; j++) {
        const a = this.cs[j][0] * rn, b = this.cs[j][1] * rz;
        pos[o++] = C[i].x + n.x * a + z.x * b; pos[o++] = C[i].y + n.y * a + z.y * b; pos[o++] = C[i].z + n.z * a + z.z * b;
      }
    }
    for (let i = 0; i < NR; i++) {
      const i0 = Math.max(0, i - 1) * W, i1 = Math.min(NR - 1, i + 1) * W;
      for (let j = 0; j <= NS; j++) {
        const a = (i0 + j) * 3, b = (i1 + j) * 3, e = (i * W + (j === NS ? 1 : j + 1)) * 3, f = (i * W + (j === 0 ? NS - 1 : j - 1)) * 3, o = (i * W + j) * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[e] - pos[f], vy = pos[e + 1] - pos[f + 1], vz = pos[e + 2] - pos[f + 2];
        const x = vy * uz - vz * uy, y = vz * ux - vx * uz, w = vx * uy - vy * ux, l = 1 / (Math.hypot(x, y, w) || 1);
        nor[o] = x * l; nor[o + 1] = y * l; nor[o + 2] = w * l;
      }
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
  }
  sample(t, a, P, N, D) {
    const r = clamp(t) * (this.NR - 1.001), i = Math.floor(r), f = r - i, j = Math.round(a * this.NS) % this.NS, o = (i * this.W + j) * 3, q = o + this.W * 3, p = this.pos, n = this.nor;
    P.set(lerp(p[o], p[q], f), lerp(p[o + 1], p[q + 1], f), lerp(p[o + 2], p[q + 2], f));
    N.set(lerp(n[o], n[q], f), lerp(n[o + 1], n[q + 1], f), lerp(n[o + 2], n[q + 2], f)).normalize();
    D.set(p[q] - p[o], p[q + 1] - p[o + 1], p[q + 2] - p[o + 2]).normalize();
    return P;
  }
}
/** 折线 + 圆角的参数化：knots 为点，fil 为各内点圆角半径；返回按弧长均匀的取值函数 */
function filletPath(knots, fil) {
  const pts = [];
  for (let k = 0; k < knots.length; k++) {
    if (k === 0 || k === knots.length - 1) { pts.push(knots[k].clone()); continue; }
    const p = knots[k], a = knots[k - 1], b = knots[k + 1], r = Math.min(fil[k - 1], p.distanceTo(a) * 0.48, p.distanceTo(b) * 0.48);
    const p0 = p.clone().lerp(a, r / p.distanceTo(a)), p1 = p.clone().lerp(b, r / p.distanceTo(b));
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(p0.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(p, 2 * t * (1 - t)).addScaledVector(p1, t * t)); }
  }
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = acc[acc.length - 1];
  const at = (t, out) => { const s = clamp(t) * L; let i = 1; while (i < acc.length - 1 && acc[i] < s) i++; return out.lerpVectors(pts[i - 1], pts[i], (s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1)); };
  return { at, L, pts, acc };
}

const skinMat = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.48, vertexColors: true, clearcoat: 0.25, clearcoatRoughness: 0.4 }), {
  decl: 'varying vec3 vWN2; varying vec2 vFuv;', vsEnd: 'vWN2=normalize((modelMatrix*vec4(normal,0.)).xyz); vFuv=uv;', fsPars: BUMP_FN + 'uniform vec3 uSunDir,uSunCol; uniform float uNight;',
  fsEmissive: '{ float wl=clamp(dot(normalize(vWN2),uSunDir)*.5+.55,0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*((1.-wl)*.05+wl*wl*.1)*(1.-uNight); }',
  fsColor: 'float sk=sst(.1,.9,abs(fract(vFuv.x*74.+.18*sin(vFuv.y*12.6))-.5)*2.)*.55+vnoise(vec2(vFuv.x*150.,vFuv.y*22.))*.45; diffuseColor.rgb*=.93+.1*sk;', fsNormal: 'normal=bumpN(normal,-vViewPosition,sk,.00035);',
});
const downMat = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }), {
  decl: 'varying vec3 vWN2; varying vec2 vFuv;', vsEnd: 'vWN2=normalize((modelMatrix*vec4(normal,0.)).xyz); vFuv=uv;', fsPars: 'uniform vec3 uSunDir,uSunCol; uniform float uNight;',
  fsColor: 'diffuseColor.rgb*=.92+.1*vnoise(vec2(vFuv.x*150.,vFuv.y*60.));',
  fsEmissive: '{ float wl=clamp(dot(normalize(vWN2),uSunDir)*.5+.55,0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*((1.-wl)*.05+wl*wl*.12)*(1.-uNight); }',
});

/* ════ 腿 ════ */
const Legs = (() => {
  const CUFF = 0.585; // 绒羽与裸皮分界（沿腿全长的比例）
  const legs = [], P = V(), N = V(), D = V(), R = rng(99);
  function footGeo(s) { // 全蹼足：四趾相连（totipalmate）
    const geos = [], toes = [[30, 0.142], [0, 0.16], [-31, 0.132], [-100, 0.058]]; // 外、中、内、后内
    const tip = (deg, l, k = 1) => { const a = deg * DEG * s; return V(Math.cos(a) * l * k, 0, Math.sin(a) * l * k); };
    const droop = v => { v.y = 0.009 - 0.2 * Math.max(0, v.x - 0.03) - 0.9 * v.x * v.x - 0.9 * v.z * v.z; return v; };
    toes.forEach(([deg, l], i) => {
      const pts = [...Array(9)].map((_, k) => droop(tip(deg, l, k / 8)));
      geos.push(paint(loft(pts, t => [lerp(0.0112, 0.0066, t) * (1 + 0.1 * Math.sin(t * PI * (i === 3 ? 2 : 6))), lerp(0.0108, 0.006, t) * (1 + 0.1 * Math.sin(t * PI * (i === 3 ? 2 : 6)))], { seg: 12 }), (x, y, z) => PC.leg.clone().lerp(PC.legDark, smooth(0.02, 0.15, Math.hypot(x, z)) * 0.18)));
      const e = pts[8], d = pts[8].clone().sub(pts[6]).normalize();
      geos.push(paint(loft([e.clone().addScaledVector(d, -0.004), e.clone().addScaledVector(d, 0.006), e.clone().addScaledVector(d, 0.013).add(V(0, -0.004, 0))], t => lerp(0.0048, 0.0006, t), { seg: 8 }), C('#4b3a34')));
    });
    for (let k = 0; k < 3; k++) { // 蹼膜：趾间扇面，前缘内凹
      const [d0, l0] = toes[k], [d1, l1] = toes[k + 1], U = 8, Vn = 9, pos = [], idx = [], uv = [];
      for (let i = 0; i <= U; i++) for (let j = 0; j <= Vn; j++) {
        const u = i / U, v = j / Vn, rr = lerp(l0, l1, u) * (1 - 0.22 * Math.sin(u * PI) * (k === 2 ? 0.9 : 0.55)) * 0.98;
        const q = droop(tip(lerp(d0, d1, u), rr, v)); q.y += -0.001 - 0.009 * Math.sin(u * PI) * v + 0.0012 * Math.sin(v * 22) * Math.sin(u * PI); pos.push(q.x, q.y, q.z); uv.push(u, v);
      }
      for (let i = 0; i < U; i++) for (let j = 0; j < Vn; j++) { const a = i * (Vn + 1) + j, b = a + 1, c = a + Vn + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      geos.push(paint(rawGeo(pos, idx, uv), (x, y, z) => PC.leg.clone().lerp(PC.pouch, 0.16).lerp(PC.legDark, 0.42 * smooth(0.05, 0.14, Math.hypot(x, z)))));
    }
    geos.push(paint(new THREE.SphereGeometry(0.0178, 18, 14).scale(1.2, 0.85, 1.05).translate(0.002, 0.002, 0), PC.leg));
    return merge(geos);
  }
  const footMat = skinMat.clone(); footMat.side = THREE.DoubleSide; footMat.onBeforeCompile = skinMat.onBeforeCompile; footMat.customProgramCacheKey = skinMat.customProgramCacheKey;
  for (const s of [1, -1]) {
    const loftMesh = new LiveLoft(64, 18, skinMat, (t, a, c) => {
      c.copy(PC.white).lerp(PC.leg, smooth(CUFF - 0.004, CUFF + 0.004, t));
      c.lerp(PC.legDark, bump(t, 0.775, 0.02) * 0.6 + smooth(0.95, 1, t) * 0.2);
      if (t < CUFF) c.lerp(PC.shade, 0.25 * smooth(0.6, 0.2, Math.abs(a - 0.5)));
    });
    const foot = new Mesh(footGeo(s), footMat); foot.castShadow = foot.receiveShadow = true; PEL.root.add(foot);
    const tufts = [], c = new Color();
    const rows = [...Array(19)].map((_, i) => { const t = lerp(0.03, 0.566, i / 18); return [t, Math.round(lerp(21, 11, smooth(0.1, 0.56, t))), lerp(0.066, 0.034, smooth(0.15, 0.56, t))]; });
    for (const [t, n, len] of rows) for (let k = 0; k < n; k++) { c.copy(PC.white).lerp(PC.shade, R() * 0.09); tufts.push({ i: plume.alloc(c), t, a: mod((k + (tufts.length % 2) * 0.5) / n + (R() - 0.5) * 0.02, 1), len: len * (0.82 + R() * 0.36), wid: len * 0.6, yaw: (R() - 0.5) * 0.5, lift: 0.08 + R() * 0.14, ph: R() * TAU }); }
    legs.push({ s, loft: loftMesh, foot, tufts, hip: V(), knee: V(), hock: V(), ball: V(), reach: 0, pitch: 0 });
  }
  const lat = V(), pole = V(), kn = [V(), V(), V(), V(), V()];
  /** 脚掌俯仰：下踏略放平，回提时脚跟抬起（ankling） */
  const footPitch = a => (-9 + 12 * Math.cos(a - 20 * DEG)) * DEG;
  function update(theta, t, wind) {
    for (let k = 0; k < 2; k++) {
      const L = legs[k], s = L.s, a = -theta + (k ? PI : 0);
      toBike(PEL.torso, _ve.set(PEL.hip.x, PEL.hip.y, PEL.hip.z * s), L.hip);
      L.pitch = footPitch(a);
      const cp = Math.cos(L.pitch), sp = Math.sin(L.pitch);
      Bike.pedalPos(k, theta, L.ball);
      const ox = -0.044, oy = 0.0125 + 0.0155;                         // 脚掌关节相对脚踏中心
      L.ball.x += ox * cp - oy * sp; L.ball.y += ox * sp + oy * cp;
      const tau = 64 * DEG - 0.5 * L.pitch;
      L.hock.set(L.ball.x - Math.cos(tau) * PEL.tarsus, L.ball.y + Math.sin(tau) * PEL.tarsus, L.ball.z + 0.004 * s);
      pole.set(1, 0.12, 0.3 * s);
      L.reach = ik2(L.hip, L.hock, PEL.thigh, PEL.shank, pole, L.knee);
      kn[0].copy(L.hip).addScaledVector(_ve.subVectors(L.knee, L.hip).normalize(), -0.035);
      kn[1].copy(L.knee); kn[2].copy(L.hock); kn[3].copy(L.ball);
      const path = filletPath([kn[0], kn[1], kn[2], kn[3]], [0.06, 0.022]);
      _vd.subVectors(L.knee, L.hip).cross(_ve.subVectors(L.hock, L.knee)).normalize(); lat.copy(_vd); if (lat.z < 0) lat.negate();
      const kT = (PEL.thigh + 0.035) / path.L, hT = (PEL.thigh + 0.035 + PEL.shank) / path.L; L.kT = kT; L.hT = hT;
      // 颜色是按固定比例刷的，因此把几何弧长重映射到固定比例：膝 0.36、跗 0.775
      const remap = u => u < 0.36 ? (u / 0.36) * kT : u < 0.775 ? lerp(kT, hT, (u - 0.36) / 0.415) : lerp(hT, 1, (u - 0.775) / 0.225);
      L.loft.build((u, out) => path.at(remap(u), out), radii, lat);
      L.foot.position.copy(L.ball); L.foot.rotation.set(0, s * -4 * DEG, L.pitch, 'ZYX');
      for (const f of L.tufts) {
        L.loft.sample(f.t, f.a, P, N, D);
        D.addScaledVector(_ve.crossVectors(N, D), f.yaw).addScaledVector(N, f.lift + wind * 0.05 * Math.sin(t * 9 + f.ph)).normalize(); P.addScaledVector(N, -0.004);
        plume.set(f.i, P, D, N, f.len, f.wid);
      }
    }
  }
  const rN = track([[0, 0.092], [0.12, 0.086], [0.24, 0.07], [0.36, 0.056], [0.42, 0.05], [0.5, 0.037], [0.56, 0.025], [0.6, 0.0172], [0.68, 0.0142], [0.74, 0.0152], [0.775, 0.0195], [0.81, 0.0152], [0.88, 0.0126], [0.95, 0.0138], [1, 0.0155]]);
  const rZ = track([[0, 0.07], [0.12, 0.068], [0.24, 0.058], [0.36, 0.049], [0.42, 0.045], [0.5, 0.035], [0.56, 0.0245], [0.6, 0.0165], [0.68, 0.0128], [0.74, 0.0138], [0.775, 0.0174], [0.81, 0.0134], [0.88, 0.0106], [0.95, 0.0118], [1, 0.0145]]);
  const radii = t => [rN(t), rZ(t)];
  return { legs, update, footPitch };
})();

/* ════ 翅 ════ */
const Wings = (() => {
  const wings = [], R = rng(7), P = V(), N = V(), D = V(), c = new Color();
  const dR = V(), dS = V(), nR = V(), nS = V(), tv = V();
  for (const s of [1, -1]) {
    const w = {
      s, S: V(), E: V(), W: V(), H: V(), feathers: [], cover: [],
      bH: V(), bF: V(), bW: V(), nrm: V(),
      arm: new LiveLoft(44, 14, downMat, (t, a, cc) => cc.copy(PC.white).lerp(PC.shade, 0.12 * smooth(0.5, 1, t)).lerp(PC.coal, smooth(0.885, 0.925, t))), // 末端深色：与握把上的“手指”连成一只手套
      fingers: [0, 1, 2, 3].map(() => new LiveLoft(12, 10, downMat, (t, a, cc) => cc.copy(PC.coal).lerp(PC.black, t))),
    };
    const addF = (pool, o) => { o.pool = pool; o.i = pool.alloc(o.color); w.feathers.push(o); };
    for (let i = 0; i < 10; i++) { // 初级飞羽
      const u = (i + 0.5) / 10;
      addF(quill, { bone: 2, u, kind: 'pri', len: lerp(0.31, 0.44, Math.sin(u * PI * 0.62)), wid: 0.05, fold: V(-0.957, -0.255 - 0.012 * i, -0.1), ang: lerp(10, 76, Math.pow(u, 0.9)), off: -0.004 - 0.0016 * i, offS: -0.002 - 0.0008 * i, color: c.copy(PC.black).lerp(PC.coal, R() * 0.6).clone(), tw: 0.1 });
    }
    for (let i = 0; i < 13; i++) { // 次级飞羽
      const u = (i + 0.5) / 13;
      addF(quill, { bone: 1, u, kind: 'sec', len: lerp(0.235, 0.285, u), wid: 0.056, fold: V(lerp(-0.985, -0.95, u), lerp(-0.12, -0.27, u), lerp(-0.26, -0.1, u)), ang: lerp(-13, 9, u), off: lerp(0.007, 0.0005, u), offS: -0.001 - 0.0006 * i, color: c.copy(PC.grey).lerp(PC.black, smooth(0.0, 0.45, u) * 0.92 + R() * 0.05).clone(), tw: 0.08 });
    }
    for (let i = 0; i < 6; i++) { // 三级飞羽
      const u = lerp(0.3, 1, i / 5);
      addF(quill, { bone: 0, u, kind: 'ter', len: lerp(0.17, 0.225, u), wid: 0.066, fold: V(-0.97, lerp(0.02, -0.08, u), lerp(-0.12, -0.25, u)), ang: lerp(-24, -8, u), off: 0.013 - 0.002 * i, offS: 0.002, color: c.copy(PC.white).lerp(PC.shade, R() * 0.25).clone(), tw: 0.05 });
    }
    const row = (bone, n, u0, u1, len, wid, off, offS, a0, a1, col, jitter = 0.12) => {
      for (let i = 0; i < n; i++) {
        const u = lerp(u0, u1, (i + 0.5) / n);
        addF(plume, { bone, u, kind: 'cov', len: len * (0.9 + R() * 0.2), wid: wid * (0.92 + R() * 0.16), fold: bone === 0 ? V(-0.965, lerp(0.02, -0.06, u), lerp(-0.1, -0.22, u)) : V(lerp(-0.98, -0.95, u), lerp(-0.12, -0.25, u), lerp(-0.22, -0.07, u)), ang: lerp(a0, a1, (i + 0.5) / n), off, offS, color: c.copy(col).lerp(PC.shade, R() * jitter).clone(), tw: 0.06, lift: 0.04 + R() * 0.06 });
      }
    };
    row(1, 14, -0.02, 1, 0.135, 0.056, 0.0135, 0.0075, -12, 10, PC.white);      // 大覆羽
    row(2, 9, 0, 0.85, 0.15, 0.04, 0.006, 0.006, 14, 66, C('#d8d3cf'));        // 初级覆羽
    row(1, 14, 0, 1.02, 0.092, 0.05, 0.0205, 0.0135, -10, 10, PC.white);       // 中覆羽
    row(1, 13, 0, 1, 0.066, 0.044, 0.0265, 0.019, -10, 10, PC.white);          // 小覆羽
    row(0, 9, 0.1, 1, 0.125, 0.062, 0.02, 0.012, -20, -8, PC.white);
    row(0, 8, 0.05, 1, 0.1, 0.058, 0.03, 0.02, -18, -6, PC.white);
    row(1, 12, 0, 1, 0.12, 0.054, -0.012, -0.008, -10, 10, PC.white);          // 翼下覆羽
    row(2, 8, 0, 0.8, 0.11, 0.04, -0.013, -0.008, 16, 60, PC.white);
    w.scap = [...Array(22)].map((_, i) => { // 肩羽：盖住翅根与背的接缝
      const r = i / 21, row2 = i % 2;
      return { i: plume.alloc(c.copy(PC.white).lerp(PC.shade, R() * 0.16)), xi: lerp(0.2, -0.06, r), a: lerp(0.19, 0.1, row2) + R() * 0.03, len: 0.15 + R() * 0.05, wid: 0.066, off: 0.004 + row2 * 0.006, y: (R() - 0.5) * 0.12 };
    });
    for (let i = 0; i < 110; i++) { // 上臂与前臂的细羽
      const t = 0.02 + Math.pow(R(), 0.9) * 0.82, a = R(); if (t > 0.34 && t < 0.54) continue;   // 肘窝留空，由覆羽遮住
      w.cover.push({ i: plume.alloc(c.copy(PC.white).lerp(PC.shade, R() * 0.16)), t, a, len: lerp(0.07, 0.042, t), wid: lerp(0.036, 0.021, t), lift: 0.06 + R() * 0.1 });
    }
    wings.push(w);
  }
  const G0 = V(), G1 = V(), g = V(), u = V(), o = V(), W0 = V(), E0 = V(), pole = V(), q0 = V(), q1 = V(), up = V(), lat = V();
  const st = { spread: 0, flap: 0, tuck: 0 };
  /** spread: 0 握把 → 1 全展；flap: 扑翼相位位移（弧度） */
  function update(t, spread, flap, wind) {
    const sp = smooth(0, 1, spread);
    for (let k = 0; k < 2; k++) {
      const w = wings[k], s = w.s, T = PEL.torso;
      toBike(T, _ve.set(PEL.shoulder.x, PEL.shoulder.y, PEL.shoulder.z * s), w.S);
      // 骑行：腕部锁在握把上方
      Bike.gripPos(k, 0.3, G0); Bike.gripPos(k, 0.78, G1);
      g.subVectors(G1, G0).normalize(); G0.lerp(G1, 0.42);
      u.set(0, 1, 0).addScaledVector(g, -g.y).normalize(); o.crossVectors(g, u).multiplyScalar(-1); if (o.z * s < 0) o.negate();
      W0.copy(G0).addScaledVector(u, 0.031).addScaledVector(g, 0.056).addScaledVector(o, 0.004);
      pole.set(-0.86, -0.3, 0.5 * s);
      w.reach = ik2(w.S, W0, PEL.humerus, PEL.forearm, pole, E0);
      w.gripGap = 0;
      const rH = q0.subVectors(E0, w.S).normalize(), rF = q1.subVectors(W0, E0).normalize();
      // 展翅：前向运动学，逐节滞后
      const f0 = 0.16 + 0.5 * Math.sin(flap), f1 = 0.1 + 0.55 * Math.sin(flap - 0.55), f2 = 0.12 + 0.62 * Math.sin(flap - 1.1);
      const amp = st.flapAmp || 0, e0 = lerp(0.2, f0, amp), e1 = lerp(0.1, f1, amp), e2 = lerp(0.18, f2, amp);
      dS.set(-0.16, Math.sin(e0), Math.cos(e0) * s).normalize(); w.bH.copy(rH).lerp(dS, sp).normalize();
      dS.set(0.2, Math.sin(e1), Math.cos(e1) * s).normalize(); w.bF.copy(rF).lerp(dS, sp).normalize();
      dR.copy(g).multiplyScalar(-1).addScaledVector(u, -0.1).normalize();
      dS.set(-0.1, Math.sin(e2), Math.cos(e2) * s).normalize(); w.bW.copy(dR).lerp(dS, sp).normalize();
      w.E.copy(w.S).addScaledVector(w.bH, PEL.humerus); w.W.copy(w.E).addScaledVector(w.bF, PEL.forearm);
      w.H.copy(w.W).addScaledVector(w.bW, lerp(0.104, PEL.hand, sp));
      if (sp < 0.001) w.gripGap = w.W.distanceTo(W0);
      up.set(-0.12, 1, 0.0).normalize();
      // 臂管
      const path = filletPath([_ve.copy(w.S).addScaledVector(w.bH, -0.03).clone(), w.E, w.W, w.H], [0.085, 0.05]);
      lat.crossVectors(w.bH, w.bF).normalize(); if (lat.y < 0) lat.negate(); lat.lerp(up, sp).normalize();
      w.arm.build(path.at, armR, lat);
      // 握把上的“手指”：短而硬的翼端羽，绕握把一周
      for (let i = 0; i < 4; i++) {
        const thumb = i === 3, off = thumb ? 0.012 : lerp(0.034, -0.03, i / 2), grow = 1 - smooth(0.02, 0.22, spread);
        const a0 = thumb ? -8 : -28, a1 = thumb ? -150 : 205 - i * 6;
        w.fingers[i].build((v, out) => {
          const a = lerp(a0, a1, v) * DEG, r = 0.0158 + lerp(0.0085, 0.0045, v) + (v < 0.2 ? (0.2 - v) * 0.05 : 0);
          out.copy(G0).addScaledVector(g, off + 0.006 * v).addScaledVector(u, Math.cos(a) * r).addScaledVector(o, Math.sin(a) * r);
          if (grow < 1) out.lerp(_ve.copy(w.W).addScaledVector(w.bW, 0.05 + 0.05 * v), 1 - grow);
          return out;
        }, v => { const r = lerp(0.0108, 0.0034, v * v) * (0.15 + 0.85 * grow); return [r * 0.82, r * 1.15]; }, g);
        w.fingers[i].mesh.visible = grow > 0.01;
      }
      // 飞羽与覆羽
      for (const f of w.feathers) {
        const b = f.bone === 0 ? w.bH : f.bone === 1 ? w.bF : w.bW, base = f.bone === 0 ? w.S : f.bone === 1 ? w.E : w.W, L = f.bone === 0 ? PEL.humerus : f.bone === 1 ? PEL.forearm : lerp(0.06, PEL.hand, sp);
        const un = smooth(f.bone === 2 ? 0.25 : f.bone === 1 ? 0.12 : 0, f.bone === 2 ? 1 : 0.88, spread); // 由内而外依次展开
        nS.copy(up).addScaledVector(b, -up.dot(b)).normalize();
        tv.crossVectors(b, nS).multiplyScalar(s);                            // 展翅时的后缘方向
        const a = f.ang * DEG;
        dS.copy(tv).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
        dS.addScaledVector(nS, -0.03 + (f.kind === 'pri' ? 0.1 * Math.max(0, f.u - 0.4) : 0) - 0.12 * Math.cos(flap - 0.9) * amp * (f.kind === 'cov' ? 0.2 : 1));
        dR.set(f.fold.x, f.fold.y, f.fold.z * s);
        dR.y += Math.sin(t * 6.1 + f.u * 9 + f.bone) * 0.008 * wind; dR.z += s * Math.sin(t * 7.3 + f.u * 7) * 0.012 * wind;
        D.copy(dR).normalize().lerp(dS, un).normalize();
        nR.set(0.02, 0.4, 0.92 * s).normalize();
        N.copy(nR).lerp(nS, un).normalize();
        if (f.lift) D.addScaledVector(N, f.lift).normalize();
        N.addScaledVector(_ve.crossVectors(D, N), (f.tw || 0) * s * (un - 0.5)).normalize();
        P.copy(base).addScaledVector(b, L * f.u).addScaledVector(N, lerp(f.off, f.offS, un));
        f.pool.set(f.i, P, D, N, f.len * (f.kind === 'pri' ? lerp(0.86, 1.28, un) : f.kind === 'sec' ? lerp(1, 1.22, un) : lerp(1, 1.12, un)), f.wid * (f.kind === 'pri' || f.kind === 'sec' ? lerp(0.8, 1.22, un) : lerp(1, 1.12, un)));
      }
      for (const f of w.scap) {
        Body.sample(Body.ringOfXi(f.xi), s > 0 ? f.a : 1 - f.a, P, N, D);
        _ve.subVectors(w.E, P).normalize();
        D.multiplyScalar(0.9).addScaledVector(_ve, 0.42 * (1 - sp)).addScaledVector(T.z, s * (0.1 + f.y)).addScaledVector(N, 0.12).normalize();
        P.addScaledVector(N, f.off); N.lerp(_ve.set(0, 0.5, 0.85 * s), 0.35).normalize();
        plume.set(f.i, P, D, N, f.len, f.wid);
      }
      for (const f of w.cover) {
        w.arm.sample(f.t, f.a, P, N, D);
        D.multiplyScalar(0.35).add(_ve.set(-0.9, -0.12, 0.1 * s).lerp(tv, sp * 0.8)); D.addScaledVector(N, -D.dot(N) + f.lift).normalize();
        P.addScaledVector(N, -0.004); plume.set(f.i, P, D, N, f.len, f.wid);
      }
    }
  }
  const aN = track([[0, 0.066], [0.2, 0.056], [0.45, 0.044], [0.7, 0.033], [0.84, 0.0245], [0.92, 0.0185], [0.975, 0.0155], [1, 0.009]]);
  const aZ = track([[0, 0.058], [0.2, 0.046], [0.45, 0.036], [0.7, 0.027], [0.84, 0.0215], [0.92, 0.0205], [0.975, 0.018], [1, 0.01]]);
  const armR = t => [aN(t), aZ(t)];
  return { wings, update, st };
})();

/* ════ 尾羽与冠羽 ════ */
const TailCrest = (() => {
  const tail = [], crest = [], R = rng(31), P = V(), N = V(), D = V(), S = V(), c = new Color();
  for (let i = 0; i < 13; i++) { const k = (i / 12) * 2 - 1; tail.push({ i: quill.alloc(c.copy(PC.white).lerp(PC.shade, 0.15 + R() * 0.2)), k, len: 0.205 - 0.05 * k * k, wid: 0.056, lay: Math.abs(k) }); }
  for (let i = 0; i < 18; i++) { const k = (i / 17) * 2 - 1; tail.push({ i: plume.alloc(c.copy(PC.white).lerp(PC.shade, R() * 0.2)), k: k * 1.05, len: 0.11, wid: 0.055, lay: -0.4, cov: true, under: i % 2 }); }
  for (let i = 0; i < 26; i++) crest.push({ i: plume.alloc(c.copy(PC.white).lerp(PC.cream, 0.35 + R() * 0.5)), k: R() * 2 - 1, u: R(), len: 0.062 + R() * 0.06, wid: 0.0135 + R() * 0.005, ph: R() * TAU });
  function update(t, wag, fan, wind, ruffle) {
    const T = PEL.torso;
    for (const f of tail) {
      const a = f.k * (0.36 + 0.5 * fan) + wag * 0.5, lift = f.cov ? (f.under ? -0.12 : 0.17) : 0.06 - 0.1 * f.lay * 0.6;
      P.copy(T.p).addScaledVector(T.x, f.cov ? -0.3 : -0.365).addScaledVector(T.y, 0.026 + (f.cov ? (f.under ? -0.03 : 0.028) : -0.004 * f.lay)).addScaledVector(T.z, f.k * (f.cov ? 0.06 : 0.028));
      D.copy(T.x).multiplyScalar(-Math.cos(a)).addScaledVector(T.z, Math.sin(a)).addScaledVector(T.y, lift + 0.05 * Math.sin(t * 8 + f.k * 4) * wind * 0.4 + 0.12 * fan - wag * wag * 0.1).normalize();
      N.copy(T.y).addScaledVector(T.z, f.k * 0.35);
      (f.cov ? plume : quill).set(f.i, P, D, N, f.len, f.wid);
    }
    for (const f of crest) {
      Body.sample(Body.NB + Body.NN - 7 + f.u * 11, mod(f.k * 0.085, 1), P, N, D);
      S.crossVectors(N, D);
      D.multiplyScalar(0.95).addScaledVector(N, 0.26 + 0.2 * f.u + ruffle * 0.9 + 0.1 * Math.sin(t * 6 + f.ph) * wind).addScaledVector(S, f.k * 0.25 + 0.16 * Math.sin(t * 4.7 + f.ph) * wind);
      D.x -= 0.35 * wind; D.normalize();
      P.addScaledVector(N, -0.003); plume.set(f.i, P, D, N, f.len, f.wid);
    }
  }
  return { update };
})();
