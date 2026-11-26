const PEL = {
  root: new Group(),
  // 关键比例（米）
  P0: V(-0.15, 1.077, 0), pitch0: 34 * DEG,
  thigh: 0.285, shank: 0.415, tarsus: 0.205,
  humerus: 0.235, forearm: 0.275, hand: 0.15,
  hip: V(-0.02, -0.085, 0.098), shoulder: V(0.165, 0.062, 0.15),
  // 动态标架
  torso: { p: V(), x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1), q: new Quaternion() },
  head: { p: V(), x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1), q: new Quaternion() },
};
const toBike = (f, v, out) => out.copy(f.p).addScaledVector(f.x, v.x).addScaledVector(f.y, v.y).addScaledVector(f.z, v.z);
const setFrame = f => { f.x.set(1, 0, 0).applyQuaternion(f.q); f.y.set(0, 1, 0).applyQuaternion(f.q); f.z.set(0, 0, 1).applyQuaternion(f.q); };

/* —— 羽色 —— */
const PC = {
  white: C('#f0ebe0'), cream: C('#f3e2bd'), shade: C('#cfc9c4'), black: C('#1b191c'), coal: C('#2c292c'), grey: C('#8f8a88'),
  leg: C('#ef8a4e'), legDark: C('#c95f34'), skin: C('#f2b08a'), skinDeep: C('#e58a6b'), bill: C('#f0c069'), billGrey: C('#9fb0b8'), billEdge: C('#ee8a5c'), nail: C('#e4552f'), pouch: C('#f5b432'),
};

/* —— 羽毛材质：羽轴 + 羽枝细纹 + 逆光透亮 —— */
const FEATHER_DECL = 'varying vec2 vFuv; varying vec3 vWN2;';
const featherPatch = (flight = false) => ({
  decl: FEATHER_DECL,
  vsEnd: 'vFuv=uv; vWN2=normalize((modelMatrix*vec4(mat3(instanceMatrix)*normal,0.)).xyz);',
  fsPars: 'uniform vec3 uSunDir,uSunCol; uniform float uNight;',
  fsColor: /* glsl */`
    float fv=abs(vFuv.y-.5)*2., fu=vFuv.x;
    float bq=fu*${flight ? '150.' : '92.'}+fv*${flight ? '26.' : '30.'}, bf=sst(2.4,.5,fwidth(bq));
    float barb=mix(.5,sin(bq)*.5+.5,bf);
    ${flight ? '' : 'float fray=vnoise(vec2(fu*9.+fv*5.,(vFuv.y>.5?3.:9.)+fv*2.))*.5+.5*barb; if(bf>.25 && fu>.35 && fv*fv*.55+sst(.55,1.,fu)*.62>1.02-fray*.5*bf) discard;'}
    float shaft=sst(${flight ? '.10,.02' : '.12,.02'},fv)*sst(1.,.55,fu);
    diffuseColor.rgb*=mix(1.,.93+.1*barb,${flight ? '.9' : '.32'});
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+${flight ? '.035' : '.0'},shaft*${flight ? '.55' : '.05'});
    diffuseColor.rgb*=mix(${flight ? '.78' : '.84'},1.,sst(.0,.6,fu));`,
  fsEmissive: /* glsl */`
    { float wl=clamp(dot(normalize(vWN2),uSunDir)*.5+.55,0.,1.);                               // 绒羽散射：柔化明暗交界
      totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*((1.-wl)*.05+wl*wl*.12)*(1.-uNight); }`,
});
const featherMat = patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, side: THREE.DoubleSide }), featherPatch(false));
const flightMat = patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, side: THREE.DoubleSide }), featherPatch(true));
/** 羽片网格：沿 +X 伸展，+Y 为正面；prof(x)=[前缘半宽, 后缘半宽]，bend(x,v)=高度 */
function featherGeo(rows, cols, prof, bend, flat, tilt = 0) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const x = i / rows, [a, b] = prof(x);
    for (let j = 0; j <= cols; j++) { const v = (j / cols) * 2 - 1, z = v < 0 ? v * a : v * b; pos.push(x, bend(x, v), z); uv.push(x, j / cols); }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const p = i * (cols + 1) + j, q = p + 1, r = p + cols + 1, s = r + 1; idx.push(p, q, r, q, s, r); }
  const g = rawGeo(pos, idx, uv), n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { _va.set(n.getX(i), n.getY(i), n.getZ(i)); if (_va.y < 0) _va.negate(); _va.lerp(UP, flat); _va.x += tilt; _va.normalize(); n.setXYZ(i, _va.x, _va.y, _va.z); } // tilt 抵消羽片上翘，使着色法线贴近体表
  return g;
}
const contourProf = track([[0, 0.1], [0.18, 0.37], [0.42, 0.5], [0.62, 0.48], [0.78, 0.38], [0.9, 0.24], [0.97, 0.1], [1, 0.01]]);
const contourGeo = featherGeo(6, 4, x => [contourProf(x), contourProf(x)], (x, v) => 0.075 * Math.sin(x * PI * 0.9) - 0.07 * x * x - 0.055 * v * v * Math.sin(x * PI * 0.8 + 0.3), 0.84, 0.15);
const flightProf = track([[0, 0.06], [0.1, 0.14], [0.3, 0.44], [0.6, 0.5], [0.82, 0.46], [0.93, 0.34], [0.98, 0.19], [1, 0.03]]);
const flightGeo = featherGeo(10, 4, x => [flightProf(x) * 0.62, flightProf(x) * 1.25], (x, v) => -0.045 * x * x - 0.016 * v * v * flightProf(x), 0.25);

/** 羽毛实例池：登记后逐帧写矩阵 */
class FeatherPool {
  constructor(geo, mat, max) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.n = 0; this.a = this.mesh.instanceMatrix.array;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    PEL.root.add(this.mesh);
  }
  alloc(color) { const i = this.n++; this.mesh.setColorAt(i, color); return i; }
  /** p 根部，d 朝尖端方向，n 正面法线 */
  set(i, p, d, n, len, wid) {
    const a = this.a, o = i * 16, k = d.x * n.x + d.y * n.y + d.z * n.z;
    let nx = n.x - d.x * k, ny = n.y - d.y * k, nz = n.z - d.z * k; const l = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
    a[o] = d.x * len; a[o + 1] = d.y * len; a[o + 2] = d.z * len; a[o + 3] = 0;
    a[o + 4] = nx * len; a[o + 5] = ny * len; a[o + 6] = nz * len; a[o + 7] = 0;
    a[o + 8] = (d.y * nz - d.z * ny) * wid; a[o + 9] = (d.z * nx - d.x * nz) * wid; a[o + 10] = (d.x * ny - d.y * nx) * wid; a[o + 11] = 0;
    a[o + 12] = p.x; a[o + 13] = p.y; a[o + 14] = p.z; a[o + 15] = 1;
  }
  commit() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}
const plume = new FeatherPool(contourGeo, featherMat, 4200);
plume.mesh.castShadow = false; // 体羽贴身，影子交给躯干放样即可，避免羽片互相投出灰斑
const quill = new FeatherPool(flightGeo, flightMat, 160);

/* —— 躯干—颈—头放样 —— */
const Body = (() => {
  const NB = 34, NN = 40, NH = 18, NR = NB + NN + NH, NS = 44, W = NS + 1;
  const XI0 = -0.4, XI1 = 0.28;
  // 躯干截面：[ξ, 半宽, 背侧半径, 腹侧半径, 中线偏移]
  const bw = track([[-0.4, 0.034], [-0.34, 0.078], [-0.25, 0.128], [-0.13, 0.174], [0, 0.197], [0.11, 0.196], [0.2, 0.178], [0.28, 0.15]]);
  const bd = track([[-0.4, 0.026], [-0.34, 0.058], [-0.25, 0.102], [-0.13, 0.148], [0, 0.172], [0.11, 0.17], [0.2, 0.155], [0.28, 0.135]]);
  const bv = track([[-0.4, 0.028], [-0.34, 0.064], [-0.25, 0.112], [-0.13, 0.16], [0, 0.188], [0.11, 0.188], [0.2, 0.168], [0.28, 0.142]]);
  const bo = track([[-0.4, 0.03], [-0.28, 0.012], [-0.12, 0], [0.28, 0]]);
  const nw = track([[0, 0.15], [0.1, 0.126], [0.22, 0.096], [0.36, 0.076], [0.55, 0.064], [0.78, 0.057], [1, 0.054]]);
  const nd = track([[0, 0.135], [0.1, 0.115], [0.22, 0.09], [0.36, 0.073], [0.55, 0.062], [0.78, 0.056], [1, 0.054]]);
  const nv = track([[0, 0.142], [0.1, 0.122], [0.22, 0.097], [0.36, 0.079], [0.55, 0.066], [0.78, 0.059], [1, 0.056]]);
  // 头部截面：头局部 x → [半宽, 上, 下, 中线 y]
  const HX0 = -0.078, HX1 = 0.122;
  const hw = track([[-0.078, 0.054], [-0.04, 0.0605], [0, 0.0615], [0.035, 0.055], [0.065, 0.0455], [0.095, 0.0385], [0.122, 0.034]]);
  const hd = track([[-0.078, 0.054], [-0.04, 0.0615], [0, 0.0625], [0.035, 0.055], [0.065, 0.041], [0.095, 0.0285], [0.122, 0.02]]);
  const hv = track([[-0.078, 0.056], [-0.04, 0.056], [0, 0.0525], [0.035, 0.0485], [0.065, 0.044], [0.095, 0.037], [0.122, 0.03]]);
  const ho = track([[-0.078, -0.01], [-0.03, 0], [0.04, 0], [0.122, -0.008]]);
  const cx = new Float32Array(NR), cy = new Float32Array(NR), cz = new Float32Array(NR);
  const pos = new Float32Array(NR * W * 3), nor = new Float32Array(NR * W * 3);
  const cosT = [], sinT = [];
  for (let j = 0; j <= NS; j++) { const a = (j / NS) * TAU; cosT.push(Math.cos(a)); sinT.push(Math.sin(a)); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  const idx = [], uv = [], col = [], c = new Color();
  for (let i = 0; i < NR; i++) for (let j = 0; j <= NS; j++) {
    const a = (j / NS) * TAU, up = Math.cos(a), lat = Math.abs(Math.sin(a));
    uv.push(i / NR, j / NS);
    c.copy(PC.white);
    if (i < NB + NN) {
      const chest = bump(i, NB + 2, 9) * smooth(0.1, -0.7, up); c.lerp(PC.cream, chest * 0.55);           // 胸前奶黄
      c.lerp(PC.shade, smooth(0.2, -0.9, up) * smooth(NB, 6, i) * 0.35);                                  // 腹部略暗
    } else { // 头部：眼周裸皮到嘴基
      const hx = lerp(HX0, HX1, (i - NB - NN) / (NH - 1));
      const face = smooth(0.004, 0.03, hx + (0.25 - Math.abs(up - 0.15)) * 0.05) * smooth(0.95, 0.55, up) * smooth(0.3, 0.6, lat + smooth(0.05, 0.09, hx));
      c.lerp(PC.skin, face); c.lerp(PC.skinDeep, face * bump(hx, 0.1, 0.03) * 0.6);
      c.lerp(PC.pouch, smooth(-0.35, -0.75, up) * smooth(-0.05, 0.02, hx) * 0.85);
    }
    col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < NR - 1; i++) for (let j = 0; j < NS; j++) { const a = i * W + j, b = a + 1, d = a + W, e = d + 1; idx.push(a, b, d, b, e, d); }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.88, vertexColors: true }), {
    decl: 'varying vec2 vFuv; varying vec3 vWN2;', vsEnd: 'vFuv=uv; vWN2=normalize((modelMatrix*vec4(normal,0.)).xyz);', fsPars: 'uniform vec3 uSunDir,uSunCol; uniform float uNight;',
    fsColor: 'diffuseColor.rgb*=.9+.12*vnoise(vec2(vFuv.x*420.,vFuv.y*130.));',
    fsEmissive: '{ float wl=clamp(dot(normalize(vWN2),uSunDir)*.5+.55,0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*((1.-wl)*.05+wl*wl*.12)*(1.-uNight); }',
  });
  const mesh = new Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'pelican';
  PEL.root.add(mesh);

  const neck = { m: 0.62, len: 0.5, bulge: -1, bulgeAmp: 0 };
  const A = V(), Bp = V(), p = V(), q = V(), t = V(), n = V(), z = V();
  const ring = (i, px, py, pz, N, Z, w, d, v) => {
    cx[i] = px; cy[i] = py; cz[i] = pz;
    let o = i * W * 3;
    for (let j = 0; j <= NS; j++) {
      const ca = cosT[j], sa = sinT[j], h = (ca > 0 ? d : v) * ca, l = w * sa;
      pos[o++] = px + N.x * h + Z.x * l; pos[o++] = py + N.y * h + Z.y * l; pos[o++] = pz + N.z * h + Z.z * l;
    }
  };
  const herm = (u, P, Q, m0, m1, T0, T1, out) => {
    const u2 = u * u, u3 = u2 * u;
    return out.set(0, 0, 0).addScaledVector(P, 2 * u3 - 3 * u2 + 1).addScaledVector(T0, (u3 - 2 * u2 + u) * m0).addScaledVector(Q, -2 * u3 + 3 * u2).addScaledVector(T1, (u3 - u2) * m1);
  };
  const breathe = { v: 0 };
  /** 依据躯干与头标架重建全部顶点 */
  function update() {
    const T = PEL.torso, H = PEL.head;
    for (let i = 0; i < NB; i++) {
      const xi = lerp(XI0, XI1, i / (NB - 1)), o = bo(xi), br = 1 + breathe.v * bump(xi, 0.06, 0.16);
      p.copy(T.p).addScaledVector(T.x, xi).addScaledVector(T.y, o);
      ring(i, p.x, p.y, p.z, T.y, T.z, bw(xi) * br, bd(xi), bv(xi) * br);
    }
    // 颈：Hermite，两端切向分别为躯干轴与头轴 → 自然形成 S 形；调节切向长度使颈长守恒
    A.copy(T.p).addScaledVector(T.x, XI1).addScaledVector(T.y, bo(XI1));
    Bp.copy(H.p).addScaledVector(H.x, HX0).addScaledVector(H.y, ho(HX0));
    let len = 0; q.copy(A);
    for (let k = 1; k <= 14; k++) { herm(k / 14, A, Bp, neck.m, neck.m * 1.12, T.x, H.x, p); len += p.distanceTo(q); q.copy(p); }
    neck.m = clamp(neck.m + (neck.len - len) * 0.9, 0.12, 1.15);
    for (let i = 0; i < NN; i++) {
      const u = (i + 1) / NN;
      herm(u, A, Bp, neck.m, neck.m * 1.12, T.x, H.x, p);
      herm(Math.min(1, u + 0.02), A, Bp, neck.m, neck.m * 1.12, T.x, H.x, q); herm(u - 0.02, A, Bp, neck.m, neck.m * 1.12, T.x, H.x, t);
      t.subVectors(q, t).normalize();
      z.copy(T.z).lerp(H.z, smooth(0.15, 1, u)); z.addScaledVector(t, -z.dot(t)).normalize(); n.crossVectors(z, t);
      const b = 1 + neck.bulgeAmp * bump(u, neck.bulge, 0.09);
      ring(NB + i, p.x, p.y, p.z, n, z, nw(u) * b, nd(u) * (1 + (b - 1) * 0.6), nv(u) * (1 + (b - 1) * 1.5));
    }
    for (let i = 0; i < NH; i++) {
      const k = i / (NH - 1), hx = lerp(HX0, HX1, k);
      p.copy(H.p).addScaledVector(H.x, hx).addScaledVector(H.y, ho(hx));
      ring(NB + NN + i, p.x, p.y, p.z, H.y, H.z, hw(hx), hd(hx), hv(hx));
    }
    for (let i = 0; i < NR; i++) { // 中心差分法线
      const i0 = Math.max(0, i - 1) * W, i1 = Math.min(NR - 1, i + 1) * W;
      for (let j = 0; j <= NS; j++) {
        const a = (i0 + j) * 3, b = (i1 + j) * 3, e = (i * W + (j === NS ? 1 : j + 1)) * 3, f = (i * W + (j === 0 ? NS - 1 : j - 1)) * 3, o = (i * W + j) * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[e] - pos[f], vy = pos[e + 1] - pos[f + 1], vz = pos[e + 2] - pos[f + 2];
        let x = vy * uz - vz * uy, y = vz * ux - vx * uz, w = vx * uy - vy * ux; const l = 1 / (Math.hypot(x, y, w) || 1);
        nor[o] = x * l; nor[o + 1] = y * l; nor[o + 2] = w * l;
      }
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
  }
  /** 体表取样：r 为环序（可小数），a∈[0,1) 绕体角（0 背脊，0.5 腹中线） */
  function sample(r, a, P, N, D) {
    const i = Math.min(NR - 2, Math.max(0, Math.floor(r))), f = r - i, g = a * NS, j = Math.floor(g) % NS, h = g - Math.floor(g);
    const o00 = (i * W + j) * 3, o10 = o00 + 3, o01 = o00 + W * 3, o11 = o01 + 3;
    const w00 = (1 - f) * (1 - h), w10 = (1 - f) * h, w01 = f * (1 - h), w11 = f * h;
    P.set(pos[o00] * w00 + pos[o10] * w10 + pos[o01] * w01 + pos[o11] * w11, pos[o00 + 1] * w00 + pos[o10 + 1] * w10 + pos[o01 + 1] * w01 + pos[o11 + 1] * w11, pos[o00 + 2] * w00 + pos[o10 + 2] * w10 + pos[o01 + 2] * w01 + pos[o11 + 2] * w11);
    if (N) N.set(nor[o00] * w00 + nor[o10] * w10 + nor[o01] * w01 + nor[o11] * w11, nor[o00 + 1] * w00 + nor[o10 + 1] * w10 + nor[o01 + 1] * w01 + nor[o11 + 1] * w11, nor[o00 + 2] * w00 + nor[o10 + 2] * w10 + nor[o01 + 2] * w01 + nor[o11 + 2] * w11).normalize();
    if (D) D.set((pos[o00] - pos[o01]) * (1 - h) + (pos[o10] - pos[o11]) * h, (pos[o00 + 1] - pos[o01 + 1]) * (1 - h) + (pos[o10 + 1] - pos[o11 + 1]) * h, (pos[o00 + 2] - pos[o01 + 2]) * (1 - h) + (pos[o10 + 2] - pos[o11 + 2]) * h).normalize(); // 朝尾
    return P;
  }
  const perimeter = r => { let s = 0; const a = V(), b = V(); sample(r, 0, a); for (let k = 1; k <= 32; k++) { sample(r, (k % 32) / 32, b); s += a.distanceTo(b); a.copy(b); } return s; };
  return { mesh, update, sample, perimeter, pos, nor, W, NS, NB, NN, NH, NR, neck, breathe, cx, cy, cz, HX0, HX1, ringOfNeck: u => NB - 1 + u * NN, ringOfXi: xi => ((xi - XI0) / (XI1 - XI0)) * (NB - 1) };
})();

/* —— 体羽：按行沿体表铺瓦，近头细密、近尾宽大 —— */
const Plumage = (() => {
  const list = [];
  const c = new Color(), R = rng(2024);
  function layout() {
    let r = 1.2, row = 0;
    const a = V(), b = V();
    while (r < Body.NB + Body.NN + 11.5) {
      const onNeck = smooth(Body.NB - 3, Body.NB + 14, r);
      const onHead = smooth(Body.NB + Body.NN - 6, Body.NB + Body.NN + 4, r);
      const len = lerp(lerp(0.074, 0.033, onNeck), 0.022, onHead) * (r < 8 ? lerp(0.85, 1, r / 8) : 1), wid = lerp(lerp(0.0455, 0.0195, onNeck), 0.015, onHead), gap = lerp(lerp(0.0235, 0.0118, onNeck), 0.0088, onHead), lat = lerp(lerp(0.0262, 0.0122, onNeck), 0.0102, onHead);
      const per = Body.perimeter(r), n = Math.max(6, Math.round(per / lat));
      for (let k = 0; k < n; k++) {
        const ang = mod((k + (row % 2) * 0.5 + (R() - 0.5) * 0.35) / n, 1), up = Math.cos(ang * TAU);
        if (r > Body.NB + Body.NN - 9) { const k = r - Body.NB - Body.NN; if (up < (k < 0 ? lerp(-0.95, -0.1, (k + 9) / 9) : lerp(-0.1, 0.72, clamp(k / 11)))) continue; } // 脸、喉与弯折内侧不铺
        c.copy(PC.white).lerp(PC.shade, R() * 0.09);
        const chest = bump(r, Body.NB + 2, 9) * smooth(0.1, -0.7, up); c.lerp(PC.cream, chest * (0.42 + R() * 0.12));
        if (up > 0.2 && onNeck > 0.5) c.lerp(PC.cream, 0.16 * R());
        const collar = bump(r, Body.NB + 1, 5) * smooth(0, 0.6, up);                                       // 颈背交界处羽片放短、放平
        list.push({ i: plume.alloc(c), r, a: ang, len: len * (0.82 + R() * 0.36) * (1 - 0.3 * collar), wid: wid * (0.86 + R() * 0.3), yaw: (R() - 0.5) * 0.5, lift: (0.09 + R() * 0.13) * (1 - 0.75 * collar), ph: R() * TAU, flex: 0.4 + R() });
      }
      // 步进到下一行：按背侧实际弧长
      let step = 0.05; Body.sample(r, 0.25, a); Body.sample(Math.min(r + 1, Body.NR - 1.01), 0.25, b);
      step = gap / Math.max(a.distanceTo(b), 1e-4);
      r += clamp(step, 0.12, 3); row++;
    }
  }
  /** 布局完成后预存每片羽毛的插值索引与权重，更新时直接写实例矩阵（三千余片，控制在亚毫秒级） */
  function bake() {
    for (const f of list) {
      const i = Math.min(Body.NR - 2, Math.max(0, Math.floor(f.r))), u = f.r - i, g = f.a * Body.NS, j = Math.floor(g) % Body.NS, h = g - Math.floor(g);
      f.o = (i * Body.W + j) * 3; f.u = u; f.h = h;
    }
  }
  /** wind：0..1 羽毛被风掀动的强度；ruffle：蓬羽 */
  function update(t, wind, ruffle) {
    const pos = Body.pos, nor = Body.nor, S3 = Body.W * 3, A = plume.a;
    for (let k = 0; k < list.length; k++) {
      const f = list[k], o = f.o, q = o + S3, u = f.u, h = f.h, w0 = (1 - u) * (1 - h), w1 = (1 - u) * h, w2 = u * (1 - h), w3 = u * h, h1 = 1 - h;
      let px = pos[o] * w0 + pos[o + 3] * w1 + pos[q] * w2 + pos[q + 3] * w3, py = pos[o + 1] * w0 + pos[o + 4] * w1 + pos[q + 1] * w2 + pos[q + 4] * w3, pz = pos[o + 2] * w0 + pos[o + 5] * w1 + pos[q + 2] * w2 + pos[q + 5] * w3;
      const nx = nor[o] * w0 + nor[o + 3] * w1 + nor[q] * w2 + nor[q + 3] * w3, ny = nor[o + 1] * w0 + nor[o + 4] * w1 + nor[q + 1] * w2 + nor[q + 4] * w3, nz = nor[o + 2] * w0 + nor[o + 5] * w1 + nor[q + 2] * w2 + nor[q + 5] * w3;
      let dx = (pos[o] - pos[q]) * h1 + (pos[o + 3] - pos[q + 3]) * h, dy = (pos[o + 1] - pos[q + 1]) * h1 + (pos[o + 4] - pos[q + 4]) * h, dz = (pos[o + 2] - pos[q + 2]) * h1 + (pos[o + 5] - pos[q + 5]) * h;
      let l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-12); dx *= l; dy *= l; dz *= l;
      const yaw = f.yaw + Math.sin(t * 5.3 + f.ph) * 0.03 * wind, lift = f.lift + ruffle * 0.5 + wind * 0.05 * f.flex * (0.5 + 0.5 * Math.sin(t * (7 + f.flex * 5) + f.ph));
      const sx = ny * dz - nz * dy, sy = nz * dx - nx * dz, sz = nx * dy - ny * dx;
      dx += sx * yaw + nx * lift; dy += sy * yaw + ny * lift; dz += sz * yaw + nz * lift;
      l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz); dx *= l; dy *= l; dz *= l;
      px -= nx * 0.0035; py -= ny * 0.0035; pz -= nz * 0.0035;
      const c = dx * nx + dy * ny + dz * nz; let ex = nx - dx * c, ey = ny - dy * c, ez = nz - dz * c;
      l = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez + 1e-12); ex *= l; ey *= l; ez *= l;
      const m = f.i * 16, L = f.len, W = f.wid;
      A[m] = dx * L; A[m + 1] = dy * L; A[m + 2] = dz * L; A[m + 3] = 0; A[m + 4] = ex * L; A[m + 5] = ey * L; A[m + 6] = ez * L; A[m + 7] = 0;
      A[m + 8] = (dy * ez - dz * ey) * W; A[m + 9] = (dz * ex - dx * ez) * W; A[m + 10] = (dx * ey - dy * ex) * W; A[m + 11] = 0; A[m + 12] = px; A[m + 13] = py; A[m + 14] = pz; A[m + 15] = 1;
    }
  }
  return { layout, bake, update, list };
})();
