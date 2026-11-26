const Bike = (() => {
  const R = 0.32, LC = 0.155, BB = V(0, 0.285, 0);
  const PITCH = 0.0127, T1 = 40, T2 = 18, r1 = (PITCH * T1) / TAU, r2 = (PITCH * T2) / TAU, RATIO = T1 / T2, NL = 98, ZC = 0.047;
  const chainLen = d => { const b = Math.asin((r1 - r2) / d); return 2 * Math.sqrt(d * d - (r1 - r2) ** 2) + r1 * (PI + 2 * b) + r2 * (PI - 2 * b); };
  let lo = 0.3, hi = 0.6;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; chainLen(m) < NL * PITCH ? (lo = m) : (hi = m); }
  const CS = (lo + hi) / 2;                                              // 链条恰好合拢时的后下叉长
  const AR = V(-Math.sqrt(CS * CS - (R - BB.y) ** 2), R, 0), AF = V(0.615, R, 0);
  const HEAD = 70.5 * DEG, RAKE = 0.048, axis = V(-Math.cos(HEAD), Math.sin(HEAD), 0);
  const axX = y => AF.x - RAKE / Math.sin(HEAD) - (y - R) / Math.tan(HEAD); // 头管轴线在高度 y 处的 x
  const HB = V(axX(0.7), 0.7, 0), HT = V(axX(0.83), 0.83, 0);
  const ST = 72.5 * DEG, seatDir = V(-Math.cos(ST), Math.sin(ST), 0), onSeat = l => BB.clone().addScaledVector(seatDir, l);
  const SC = onSeat(0.485), SADDLE = V(-0.185, 0.872, 0);

  /* —— 材质 —— */
  const M = {
    paint: new THREE.MeshPhysicalMaterial({ color: '#c4281f', metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 }),
    cream: new THREE.MeshPhysicalMaterial({ color: '#efe2c4', metalness: 0, roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.18, side: THREE.DoubleSide }),
    chrome: new THREE.MeshStandardMaterial({ color: '#e3e6e8', metalness: 1, roughness: 0.14 }),
    alu: new THREE.MeshStandardMaterial({ color: '#b9bdc0', metalness: 1, roughness: 0.32 }),
    steel: new THREE.MeshStandardMaterial({ color: '#8d8a84', metalness: 1, roughness: 0.38 }),
    brass: new THREE.MeshStandardMaterial({ color: '#c99a45', metalness: 1, roughness: 0.26 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0, roughness: 0.82, vertexColors: true }),
    leather: patch(new THREE.MeshStandardMaterial({ color: '#7d4526', metalness: 0, roughness: 0.52 }), {
      decl: 'varying vec3 vOP;', vsEnd: 'vOP=position;', fsPars: BUMP_FN,
      fsColor: 'float lg=vnoise3(vOP*620.), lm=vnoise3(vOP*38.); diffuseColor.rgb*=.82+.34*lm;',
      fsRough: 'roughnessFactor*=.82+.4*lg;', fsNormal: 'normal=bumpN(normal,-vViewPosition,lg,.0011);',
    }),
    wicker: patch(new THREE.MeshStandardMaterial({ color: '#b88650', metalness: 0, roughness: 0.78, vertexColors: true }), {
      decl: 'varying vec3 vOP;', vsEnd: 'vOP=position;', fsColor: 'diffuseColor.rgb*=.72+.5*vnoise3(vOP*210.);',
    }),
    cloth: patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, vertexColors: true }), {
      decl: 'varying vec3 vOP;', vsEnd: 'vOP=position;', fsColor: 'diffuseColor.rgb*=.86+.22*vnoise3(vOP*260.);',
    }),
    lens: new THREE.MeshStandardMaterial({ color: '#fff7e0', emissive: '#ffd9a0', emissiveIntensity: 0.15, roughness: 0.15 }),
    tail: new THREE.MeshStandardMaterial({ color: '#b01212', emissive: '#ff1a10', emissiveIntensity: 0.25, roughness: 0.25 }),
    amber: new THREE.MeshStandardMaterial({ color: '#e08a1a', emissive: '#e07a10', emissiveIntensity: 0.18, roughness: 0.25 }),
  };
  const root = new Group(), frameG = new Group(), steerG = new Group(), forkG = new Group();
  root.add(frameG, steerG); steerG.add(forkG);
  steerG.position.copy(HB); forkG.position.copy(HB).negate();
  const add = (parent, mat, ...geos) => { const m = new Mesh(merge(geos.flat()), mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const mirror = fn => [fn(1), fn(-1)];

  /* —— 车架 —— */
  const dtTop = HB.clone().addScaledVector(axis, 0.028), ttTop = HB.clone().addScaledVector(axis, 0.108), bbShell = 0.034;
  const lug = (a, b, t0, t1, r) => rod(a.clone().lerp(b, t0), a.clone().lerp(b, t1), r, r * 0.94, 18);
  add(frameG, M.paint,
    rod(dtTop, BB, 0.0165, 0.0175, 20), rod(ttTop, SC, 0.014, 0.014, 20), rod(BB, onSeat(0.515), 0.0155, 0.0155, 20),
    rod(HB.clone().addScaledVector(axis, -0.012), HT.clone().addScaledVector(axis, 0.006), 0.0205, 0.0205, 22),
    rod(V(0, BB.y, -bbShell), V(0, BB.y, bbShell), 0.024, 0.024, 22),
    mirror(s => tube([V(-0.012, BB.y, 0.026 * s), V(-0.09, BB.y + 0.003, 0.037 * s), V(-0.2, BB.y + 0.012, 0.054 * s), V(AR.x, AR.y, 0.066 * s)], t => lerp(0.0115, 0.0072, t), 20, 12)),
    mirror(s => tube([SC.clone().add(V(-0.004, 0, 0.015 * s)), SC.clone().lerp(AR, 0.3).setZ(0.047 * s), SC.clone().lerp(AR, 0.7).setZ(0.06 * s), V(AR.x, AR.y, 0.066 * s)], t => lerp(0.0092, 0.0068, t), 20, 12)),
    rod(V(-0.235, 0.297, -0.056), V(-0.235, 0.297, 0.056), 0.006), rod(SC.clone().lerp(AR, 0.3).setZ(-0.047), SC.clone().lerp(AR, 0.3).setZ(0.047), 0.006));
  add(frameG, M.cream, // 车架接头镶色
    lug(dtTop, BB, 0.0, 0.085, 0.0188), lug(dtTop, BB, 0.92, 1, 0.0196), lug(ttTop, SC, 0.0, 0.075, 0.0163), lug(SC, ttTop, 0.0, 0.07, 0.0163),
    lug(BB, onSeat(0.515), 0.04, 0.12, 0.0178), lug(BB, onSeat(0.515), 0.9, 1, 0.0178));
  add(frameG, M.chrome,
    rod(HB.clone().addScaledVector(axis, -0.02), HB.clone().addScaledVector(axis, -0.004), 0.0245, 0.0235, 22), rod(HT.clone().addScaledVector(axis, -0.002), HT.clone().addScaledVector(axis, 0.014), 0.0235, 0.0245, 22),
    rod(onSeat(0.505), onSeat(0.572), 0.0128, 0.0128, 18), rod(onSeat(0.498), onSeat(0.514), 0.0195, 0.0195, 18),
    rod(V(AR.x, AR.y, -0.079), V(AR.x, AR.y, 0.079), 0.0052), mirror(s => rod(V(AR.x, AR.y, 0.069 * s), V(AR.x, AR.y, 0.077 * s), 0.0105, 0.0105, 6)),
    mirror(s => rod(V(0, BB.y, 0.033 * s), V(0, BB.y, 0.037 * s), 0.0235, 0.0235, 22)));
  add(frameG, M.brass, at(rot(new THREE.SphereGeometry(0.0155, 20, 12).scale(1, 1.35, 0.42), 0, PI / 2, 0), HB.x - 0.002, HB.y + 0.065, 0));

  /* —— 坐垫：皮面 + 铆钉 + 双弹簧 —— */
  {
    const U = 44, W = 24, pos = [], uv = [], idx = [];
    const hw0 = track([[0, 0.02], [0.06, 0.026], [0.3, 0.031], [0.55, 0.049], [0.78, 0.084], [0.9, 0.088], [1, 0.088]]), hw = u => hw0(u) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.8) / 0.2), 2.6))) * (u < 0.05 ? Math.sqrt(1 - Math.pow((0.05 - u) / 0.05, 2) * 0.9) : 1);
    const topY = (u, v) => { const top = 0.014 * Math.pow((u - 0.42) * 1.8, 2) - 0.004, drop = lerp(0.04, 0.05, u) * (u < 0.05 ? 0.6 + u * 8 : 1) * (u > 0.8 ? 1 - 0.55 * Math.pow((u - 0.8) / 0.2, 2) : 1); return top - drop * Math.pow(1 - Math.cos(v * PI * 0.5), 1.55) - (u > 0.82 ? 0.026 * Math.pow((u - 0.82) / 0.18, 2.2) : 0); };
    for (let i = 0; i <= U; i++) {
      const u = i / U, x = 0.145 - u * 0.27, w = Math.max(hw(u), 0.0015);
      for (let j = 0; j <= W; j++) {
        const v = (j / W) * 2 - 1, a = v * PI * 0.5;
        pos.push(x, topY(u, v), w * Math.sin(a) * (1 - 0.12 * Math.pow(Math.abs(v), 6)));
        uv.push(u, j / W);
      }
    }
    for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + 1, c = a + W + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = rawGeo(pos, idx, uv).translate(SADDLE.x, SADDLE.y - 0.004, 0);
    const top = add(frameG, M.leather, g); M.leather.side = THREE.DoubleSide; top.name = 'saddle';
    const coil = s => tube([...Array(73)].map((_, i) => { const a = (i / 72) * TAU * 5.5; return V(-0.262 + Math.cos(a) * 0.0155, 0.803 + (i / 72) * 0.046, 0.056 * s + Math.sin(a) * 0.0155); }), 0.0026, 150, 7);
    add(frameG, M.chrome, mirror(coil),
      mirror(s => tube([V(-0.055, 0.848, 0.012 * s), V(-0.1, 0.826, 0.018 * s), V(-0.17, 0.822, 0.024 * s), V(-0.262, 0.803, 0.056 * s)], 0.0036, 24, 8)),
      rod(V(-0.262, 0.803, -0.07), V(-0.262, 0.803, 0.07), 0.004), rod(V(-0.168, 0.824, -0.034), V(-0.168, 0.824, 0.034), 0.009, 0.009, 12));
    add(frameG, M.brass, ...[[0.925, 0.2], [0.9, 0.42], [0.86, 0.62], [0.07, 0.28]].flatMap(([u, v]) => mirror(s => at(new THREE.SphereGeometry(0.0052, 10, 8).scale(1, 0.6, 1), SADDLE.x + 0.145 - u * 0.27, SADDLE.y - 0.004 + topY(u, v), s * hw(u) * Math.sin(v * PI * 0.5)))));
  }

  /* —— 挡泥板：圆弧扫掠的 U 形截面 —— */
  function fender(c, a0, a1, w = 0.062, rad = R + 0.017) {
    const N = 56, K = 10, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = lerp(a0, a1, t), end = Math.min(1, Math.min(t, 1 - t) * 26), ww = w * (0.72 + 0.28 * Math.sqrt(end));
      for (let j = 0; j <= K; j++) { const v = (j / K) * 2 - 1, r = rad + 0.004 - 0.02 * v * v * (0.8 + 0.2 * v * v); pos.push(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, (v * ww) / 2); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const a = i * (K + 1) + j, b = a + 1, d = a + K + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    return rawGeo(pos, idx);
  }
  add(frameG, M.cream, fender(AR, 18 * DEG, 206 * DEG));
  add(frameG, M.chrome, mirror(s => rod(V(AR.x, AR.y, 0.07 * s), V(AR.x + Math.cos(188 * DEG) * (R + 0.012), AR.y + Math.sin(188 * DEG) * (R + 0.012), 0.029 * s), 0.0019, 0.0019, 8)));
  add(frameG, M.tail, at(rot(new THREE.SphereGeometry(0.02, 18, 12).scale(1, 1.2, 0.55), 0, PI / 2, 0), AR.x - (R + 0.026) * Math.cos(22 * DEG), AR.y + (R + 0.026) * Math.sin(22 * DEG), 0));

  /* —— 后货架 + 卷毯 —— */
  {
    const y = 0.704, x0 = -0.245, x1 = -0.575, rk = 0.0042;
    add(frameG, M.chrome, mirror(s => tube([V(x0 + 0.06, y - 0.006, 0.028 * s), V(x0, y, 0.052 * s), V(-0.42, y, 0.056 * s), V(x1, y, 0.05 * s), V(x1 - 0.022, y - 0.004, 0.0)], rk, 26, 8)),
      ...[-0.3, -0.38, -0.46, -0.54].map(x => rod(V(x, y, -0.056), V(x, y, 0.056), 0.0034, 0.0034, 8)),
      mirror(s => rod(V(AR.x, AR.y, 0.071 * s), V(-0.36, y, 0.055 * s), 0.0034, 0.0034, 8)), mirror(s => rod(V(AR.x, AR.y, 0.071 * s), V(-0.52, y, 0.053 * s), 0.0034, 0.0034, 8)));
    const roll = new THREE.CylinderGeometry(0.052, 0.052, 0.31, 34, 24).rotateX(PI / 2).translate(-0.44, y + 0.056, 0);
    const c1 = C('#e9dcc0'), c2 = C('#2f6f7a'), c3 = C('#c9572f');
    paint(roll, (x, yy, z) => { const k = mod(z + 5, 0.062) / 0.062; return k < 0.5 ? c1 : k < 0.62 ? c3 : k < 0.9 ? c2 : c3; });
    const spiral = s => paint(tube([...Array(60)].map((_, i) => { const a = i * 0.34, r = 0.006 + i * 0.00076; return V(-0.44 + Math.cos(a) * r, y + 0.056 + Math.sin(a) * r, 0.1555 * s); }), 0.0026, 120, 6), C('#b9a985'));
    add(frameG, M.cloth, roll, ...mirror(spiral));
    add(frameG, M.leather, ...[-0.085, 0.085].map(z => new THREE.TorusGeometry(0.054, 0.0042, 8, 40).scale(1, 1, 2.2).translate(-0.44, y + 0.056, z)));
    add(frameG, M.brass, ...[-0.085, 0.085].map(z => at(roundBox(0.02, 0.016, 0.02, 0.003), -0.4, y + 0.094, z)));
  }

  /* —— 车轮 —— */
  function makeWheel() {
    const g = new Group(), rc = R - 0.0225, rt = 0.0225, prof = [], K = 26;
    for (let i = 0; i <= K; i++) { const a = lerp(-143, 143, i / K) * DEG; prof.push([rc + rt * Math.cos(a), rt * Math.sin(a) * 0.98]); }
    const tyre = latheZ(prof, 168), p = tyre.attributes.position;
    for (let i = 0; i < p.count; i++) { // 胎面花纹
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y), k = clamp((r - rc) / rt);
      const an = Math.atan2(y, x), tread = k > 0.72 ? (Math.sin(an * 84 + Math.abs(z) * 260) > 0.25 ? 0 : -0.0011) : 0;
      p.setXYZ(i, (x * (r + tread)) / r, (y * (r + tread)) / r, z);
    }
    const blk = C('#1c1b1a'), wall = C('#dcc596'), bead = C('#4a4234');
    paint(tyre, (x, y, z) => { const k = (Math.hypot(x, y) - rc) / rt; return k > 0.62 ? blk : k > -0.3 ? wall : bead; });
    const t = add(g, M.rubber, tyre); t.name = 'wheel';
    add(g, M.alu, latheZ([[0.2845, 0.0132], [0.2842, 0.0146], [0.279, 0.0148], [0.27, 0.0142], [0.264, 0.0132], [0.2565, 0.007], [0.2555, 0], [0.2565, -0.007], [0.264, -0.0132], [0.27, -0.0142], [0.279, -0.0148], [0.2842, -0.0146], [0.2845, -0.0132]], 120));
    const fl = 0.031;
    add(g, M.chrome, latheZ([[0, -0.052], [0.0075, -0.052], [0.0075, -0.036], [0.0145, -0.0345], [0.0275, -fl - 0.0012], [0.0282, -fl], [0.0275, -fl + 0.0018], [0.0145, -0.022], [0.0125, 0], [0.0145, 0.022], [0.0275, fl - 0.0018], [0.0282, fl], [0.0275, fl + 0.0012], [0.0145, 0.0345], [0.0075, 0.036], [0.0075, 0.052], [0, 0.052]], 40));
    const NS = 32, spokes = [];
    for (let i = 0; i < NS; i++) {
      const s = i % 2 ? 1 : -1, pair = i >> 1, lead = pair % 2 ? 1 : -1, ah = (pair / (NS / 2)) * TAU + (s > 0 ? PI / (NS / 2) : 0), ar = ah + lead * 63 * DEG;
      spokes.push(rod(V(Math.cos(ah) * 0.0248, Math.sin(ah) * 0.0248, (fl + lead * 0.0014) * s), V(Math.cos(ar) * 0.2565, Math.sin(ar) * 0.2565, 0.0025 * s), 0.00125, 0.00125, 6, false));
      spokes.push(rod(V(Math.cos(ar) * 0.244, Math.sin(ar) * 0.244, 0.0038 * s), V(Math.cos(ar) * 0.257, Math.sin(ar) * 0.257, 0.0024 * s), 0.0021, 0.0021, 6, false));
    }
    const spokeMat = M.chrome.clone(); spokeMat.transparent = true; spokeMat.depthWrite = true;
    const sp = add(g, spokeMat, spokes);
    add(g, M.steel, rod(V(0.2555, 0, 0), V(0.226, 0, 0), 0.0028, 0.0024, 10), rod(V(0.23, 0, 0), V(0.218, 0, 0), 0.0036, 0.0032, 10));
    add(g, M.amber, ...[0.9, 0.9 + PI].map(a => roundBox(0.052, 0.014, 0.009, 0.003).rotateZ(a + PI / 2).translate(Math.cos(a) * 0.196, Math.sin(a) * 0.196, 0)));
    // 高速时的辐条动态模糊盘（不规则条纹，随车轮真实角速度旋转）
    const blurMat = patch(new THREE.MeshStandardMaterial({ color: '#d7dadc', metalness: 0.85, roughness: 0.4, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }), {
      decl: 'varying vec2 vBP;', vsEnd: 'vBP=position.xy;',
      fsColor: 'float ba=atan(vBP.y,vBP.x); float bn=vnoise(vec2(ba*6.37,3.))*.6+vnoise(vec2(ba*15.9,9.))*.4; float br=length(vBP); diffuseColor.a*=(.35+.75*bn)*sst(.255,.22,br)*sst(.02,.07,br)*(.055/(br+.055)+.45);',
    });
    const disc = new Mesh(new THREE.RingGeometry(0.03, 0.256, 80, 1), blurMat); disc.renderOrder = 1; g.add(disc);
    g.userData = { spokeMat, blurMat, spokes: sp };
    return g;
  }
  const rearW = makeWheel(), frontW = makeWheel();
  rearW.position.copy(AR); frontW.position.copy(AF);
  frameG.add(rearW); forkG.add(frontW);

  /* —— 齿盘、曲柄、脚踏 —— */
  function gear(T, rp, thick, holes) {
    const sh = new THREE.Shape(), rv = rp - 0.0036, rt = rp + 0.0034, p = TAU / T;
    for (let i = 0; i < T; i++) { // 齿谷中心对准 i·p
      const a = i * p;
      for (const [k, r] of [[-0.24, rv + 0.0004], [0, rv], [0.24, rv + 0.0004], [0.4, rt - 0.0008], [0.5, rt], [0.6, rt - 0.0008]]) { const x = Math.cos(a + k * p) * r, y = Math.sin(a + k * p) * r; i || k > -0.24 ? sh.lineTo(x, y) : sh.moveTo(x, y); }
    }
    sh.closePath();
    for (const h of holes) sh.holes.push(h);
    return new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 18 }).translate(0, 0, -thick / 2);
  }
  const bean = (a, w, ri, ro) => { const h = new THREE.Path(); h.absarc(0, 0, ro, a - w, a + w, false); h.absarc(0, 0, ri, a + w, a - w, true); h.closePath(); return h; };
  const cBeta = Math.asin((r1 - r2) / CS), eDir = V().subVectors(BB, AR).normalize(), eAng = Math.atan2(eDir.y, eDir.x);
  const angTop = eAng + PI / 2 + cBeta, angBot = eAng - PI / 2 - cBeta, SL = Math.sqrt(CS * CS - (r1 - r2) ** 2);
  const crankG = new Group(); crankG.position.copy(BB); frameG.add(crankG);
  const ringG = new Group(); ringG.position.z = ZC; ringG.rotation.z = mod(angTop, TAU / T1); crankG.add(ringG); // 让齿谷对准第 0 节滚子
  add(ringG, M.chrome, gear(T1, r1, 0.003, [0, 1, 2, 3, 4].map(i => bean(i * TAU / 5 + 0.3, 0.46, 0.034, 0.066))), latheZ([[0, -0.003], [0.026, -0.003], [0.028, 0], [0.026, 0.0035], [0.021, 0.006], [0, 0.006]], 36));
  add(ringG, M.brass, ...[0, 1, 2, 3, 4].map(i => { const a = i * TAU / 5 + 0.3 + TAU / 10; return at(new THREE.SphereGeometry(0.0046, 10, 8).scale(1, 1, 0.6), Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.002); }));
  const pedals = [];
  for (const s of [1, -1]) { // s=1 右（+Z）
    const z0 = s * 0.058, z1 = s * 0.068, dir = s; // 右曲柄初始指向 +X，左相反
    const arm = loft([...Array(12)].map((_, i) => V(dir * LC * (i / 11), 0, lerp(z0, z1, smooth(0, 1, i / 11)))), t => { const e = t < 0.12 || t > 0.9 ? 1.25 : 1; return [lerp(0.0062, 0.005, t) * 1.05, lerp(0.0135, 0.0092, t) * e]; }, { seg: 16, up: V(0, 1, 0) });
    add(crankG, M.chrome, arm, rod(V(0, 0, z0 - s * 0.012), V(0, 0, z0 + s * 0.009), 0.0165, 0.0155, 20), rod(V(dir * LC, 0, z1 - s * 0.008), V(dir * LC, 0, z1 + s * 0.008), 0.0122, 0.0118, 18));
    const pg = new Group(); pg.position.set(dir * LC, 0, s * 0.121); crankG.add(pg);
    add(pg, M.steel, rod(V(0, 0, -s * 0.052), V(0, 0, s * 0.045), 0.0055, 0.0048, 12), ...[-1, 1].map(k => rod(V(k * 0.031, 0, -0.041), V(k * 0.031, 0, 0.041), 0.003, 0.003, 8)), ...[-1, 1].map(k => at(roundBox(0.07, 0.02, 0.004, 0.0015), 0, 0, k * 0.0425)));
    add(pg, M.rubber, ...[-1, 1].flatMap(k => [paint(at(roundBox(0.025, 0.022, 0.08, 0.005), k * 0.0215, 0, 0), C('#1d1c1b')), ...[...Array(7)].map((_, i) => paint(at(roundBox(0.024, 0.0035, 0.006, 0.0014, 1), k * 0.0215, 0.0118, -0.033 + i * 0.011), C('#2a2826')))]));
    add(pg, M.amber, ...[-1, 1].map(k => at(roundBox(0.003, 0.011, 0.05, 0.001, 1), k * 0.0348, 0, 0)));
    pedals[s > 0 ? 0 : 1] = pg;
  }
  const cogG = new Group(); cogG.position.set(AR.x, AR.y, ZC); frameG.add(cogG);
  add(cogG, M.steel, gear(T2, r2, 0.003, []), latheZ([[0.012, -0.012], [0.026, -0.012], [0.026, -0.004], [0.02, 0.004], [0.012, 0.004]], 30));
  const cogPhase = (() => { // 第 k 节滚子刚落在飞轮上的角度 → 齿谷相位
    const u0 = r1 * (PI + 2 * cBeta) + SL, k = Math.ceil(u0 / PITCH);
    return mod(angBot - (k * PITCH - u0) / r2, TAU / T2);
  })();

  /* —— 链条 —— */
  const linkGeo = (() => {
    const sh = new THREE.Shape(), r = 0.0042;
    sh.absarc(0, 0, r, PI / 2, PI * 1.5, false); sh.quadraticCurveTo(PITCH / 2, -r * 0.35, PITCH, -r); sh.absarc(PITCH, 0, r, -PI / 2, PI / 2, false); sh.quadraticCurveTo(PITCH / 2, r * 0.35, 0, r);
    const plate = z => new THREE.ExtrudeGeometry(sh, { depth: 0.0011, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, z);
    return merge([plate(0.0024), plate(-0.0035), rod(V(0, 0, -0.0046), V(0, 0, 0.0046), 0.0031, 0.0031, 8)]);
  })();
  const chain = new THREE.InstancedMesh(linkGeo, M.steel, NL);
  chain.castShadow = true; chain.frustumCulled = false; frameG.add(chain);
  const L1 = r1 * (PI + 2 * cBeta), L2 = L1 + SL, L3 = L2 + r2 * (PI - 2 * cBeta), LT = L3 + SL;
  const pTop1 = V(BB.x + Math.cos(angTop) * r1, BB.y + Math.sin(angTop) * r1, 0), pBot1 = V(BB.x + Math.cos(angBot) * r1, BB.y + Math.sin(angBot) * r1, 0);
  const pTop2 = V(AR.x + Math.cos(angTop) * r2, AR.y + Math.sin(angTop) * r2, 0), pBot2 = V(AR.x + Math.cos(angBot) * r2, AR.y + Math.sin(angBot) * r2, 0);
  /** 链条弧长 u → 位置；顺序：齿盘前缘 → 下边 → 飞轮后缘 → 上边（紧边） */
  function chainPos(u, out, sag) {
    u = mod(u, LT);
    if (u < L1) { const a = angTop - u / r1; return out.set(BB.x + Math.cos(a) * r1, BB.y + Math.sin(a) * r1, ZC); }
    if (u < L2) { const t = (u - L1) / SL; out.lerpVectors(pBot1, pBot2, t); out.y -= sag * Math.sin(t * PI); out.z = ZC; return out; }
    if (u < L3) { const a = angBot - (u - L2) / r2; return out.set(AR.x + Math.cos(a) * r2, AR.y + Math.sin(a) * r2, ZC); }
    const t = (u - L3) / SL; out.lerpVectors(pTop2, pTop1, t); out.z = ZC; return out;
  }

  /* —— 前叉、车把、车筐、车灯 —— */
  const crown = HB.clone().addScaledVector(axis, -0.03);
  add(forkG, M.paint, mirror(s => tube([crown.clone().add(V(0.004, 0, 0.042 * s)), V(lerp(crown.x, AF.x, 0.3) - 0.005, lerp(crown.y, R, 0.3), 0.05 * s), V(lerp(crown.x, AF.x, 0.62) - 0.014, lerp(crown.y, R, 0.62), 0.053 * s), V(AF.x - 0.036, R + 0.075, 0.054 * s), V(AF.x - 0.012, R + 0.022, 0.054 * s), V(AF.x + 0.002, R, 0.054 * s)], t => lerp(0.0125, 0.0066, t), 30, 12)),
    tube([crown.clone().add(V(0, -0.004, -0.046)), crown.clone().add(V(0, 0.006, 0)), crown.clone().add(V(0, -0.004, 0.046))], 0.0125, 14, 12));
  add(forkG, M.chrome, rod(V(AF.x, R, -0.067), V(AF.x, R, 0.067), 0.005), mirror(s => rod(V(AF.x, R, 0.057 * s), V(AF.x, R, 0.065 * s), 0.0098, 0.0098, 6)),
    mirror(s => lug(crown.clone().add(V(0.004, 0, 0.042 * s)), V(lerp(crown.x, AF.x, 0.3) - 0.004, lerp(crown.y, R, 0.3), 0.05 * s), 0, 0.22, 0.0138)));
  add(forkG, M.cream, fender(AF, -24 * DEG, 168 * DEG));
  add(forkG, M.chrome, mirror(s => rod(V(AF.x, R, 0.058 * s), V(AF.x + Math.cos(-16 * DEG) * (R + 0.012), R + Math.sin(-16 * DEG) * (R + 0.012), 0.029 * s), 0.0019, 0.0019, 8)));
  const stemTop = HT.clone().addScaledVector(axis, 0.085), barC = stemTop.clone().add(V(0.048, 0.006, 0));
  const GRIP0 = V(0.262, 0.968, 0.252), GRIP1 = V(0.142, 0.95, 0.282); // 右握把两端（左侧镜像）
  add(forkG, M.chrome, rod(HT, stemTop, 0.0112, 0.0112, 18), tube([stemTop.clone().add(V(-0.004, -0.004, 0)), stemTop.clone().add(V(0.014, 0.01, 0)), barC], 0.0105, 12, 14),
    rod(barC.clone().setZ(-0.02), barC.clone().setZ(0.02), 0.0165, 0.0165, 18),
    tube([V(GRIP1.x, GRIP1.y, -GRIP1.z), V(GRIP0.x, GRIP0.y, -GRIP0.z), V(0.352, 0.962, -0.205), V(barC.x + 0.006, barC.y + 0.012, -0.1), V(barC.x, barC.y, -0.03), V(barC.x, barC.y, 0.03), V(barC.x + 0.006, barC.y + 0.012, 0.1), V(0.352, 0.962, 0.205), V(GRIP0.x, GRIP0.y, GRIP0.z), V(GRIP1.x, GRIP1.y, GRIP1.z)], 0.0092, 90, 14));
  for (const s of [1, -1]) {
    const a = V(GRIP0.x, GRIP0.y, GRIP0.z * s), b = V(GRIP1.x, GRIP1.y, GRIP1.z * s);
    add(forkG, M.leather, loft([...Array(40)].map((_, i) => a.clone().lerp(b, 0.12 + 0.92 * (i / 39))), (t, i) => 0.0142 + 0.0016 * Math.sin(t * PI) + (i % 4 === 0 ? -0.0012 : 0), { seg: 16 }));
    add(forkG, M.brass, rod(a.clone().lerp(b, 0.09), a.clone().lerp(b, 0.125), 0.0158, 0.0158, 18), rod(a.clone().lerp(b, 1.035), a.clone().lerp(b, 1.065), 0.0156, 0.0146, 18));
    add(forkG, M.chrome, tube([V(0.3, 0.952, 0.236 * s), V(0.292, 0.934, 0.25 * s), V(0.235, 0.922, 0.272 * s), V(0.165, 0.916, 0.292 * s)], t => [0.0052, 0.0032], 24, 10), rod(V(0.312, 0.96, 0.226 * s), V(0.296, 0.942, 0.243 * s), 0.0095, 0.008, 12));
  }
  // 刹车线
  add(forkG, M.rubber, mirror(s => paint(tube([V(0.3, 0.938, 0.24 * s), V(0.43, 0.93, 0.17 * s), V(0.47, 0.84, 0.05 * s), V(0.43, 0.76, 0.02 * s)], 0.0026, 36, 7), C('#1c1b1a'))));
  // 车铃
  const bellG = new Group(); bellG.position.set(0.366, 0.978, -0.165); bellG.rotation.x = -0.25; forkG.add(bellG);
  const bell = add(bellG, M.brass, new THREE.SphereGeometry(0.026, 28, 14, 0, TAU, 0, PI * 0.5).scale(1, 0.8, 1), at(new THREE.TorusGeometry(0.026, 0.0017, 8, 36).rotateX(PI / 2), 0, 0, 0), at(new THREE.SphereGeometry(0.0046, 12, 8), 0, 0.0225, 0));
  bell.name = 'bell';
  add(bellG, M.chrome, rod(V(0, -0.02, 0), V(0, 0.004, 0), 0.006), rod(V(0.01, -0.008, 0.012), V(0.034, -0.002, 0.026), 0.0026, 0.0034), at(new THREE.SphereGeometry(0.006, 10, 8).scale(1.5, 0.6, 1.2), 0.036, -0.001, 0.027));
  // 车筐：竖篾 + 内外交替的横编
  const basket = new Group(); basket.position.set(0.628, 0.742, 0); forkG.add(basket);
  {
    const rr = (a, w, d, k = 4.2) => { const c = Math.cos(a), s = Math.sin(a), q = Math.pow(Math.pow(Math.abs(c), k) + Math.pow(Math.abs(s), k), -1 / k); return [c * q * w, s * q * d]; };
    const geos = [], ST_N = 40, rows = 11, hgt = 0.19, dark = C('#8e6238'), mid = C('#ffffff'), lite = C('#ffe3b4');
    const size = y => [lerp(0.098, 0.128, y / hgt), lerp(0.128, 0.17, y / hgt)];
    for (let k = 0; k < rows; k++) {
      const y = 0.012 + (k / (rows - 1)) * (hgt - 0.02), [w, d] = size(y), pts = [];
      for (let i = 0; i < ST_N * 4; i++) { const a = (i / (ST_N * 4)) * TAU, off = 1 + 0.028 * Math.cos((i / 4) * PI + (k % 2) * PI), [x, z] = rr(a, w * off, d * off); pts.push(V(x, y + 0.0022 * Math.sin(i * 1.7), z)); }
      geos.push(paint(loft(pts, () => [0.0046, 0.0072], { seg: 6, closed: true }), k % 3 === 1 ? lite : mid));
    }
    for (let i = 0; i < ST_N; i++) { const a = ((i + 0.0) / ST_N) * TAU, [x0, z0] = rr(a, ...size(0)), [x1, z1] = rr(a, ...size(hgt)); geos.push(paint(rod(V(x0, 0, z0), V(x1, hgt, z1), 0.0036, 0.0036, 6, false), dark)); }
    const braid = ph => { const pts = []; const [w, d] = size(hgt); for (let i = 0; i < 220; i++) { const a = (i / 220) * TAU, [x, z] = rr(a, w + 0.0025, d + 0.0025), q = a * 34 + ph; pts.push(V(x * (1 + 0.03 * Math.cos(q)), hgt + 0.0065 * Math.sin(q), z * (1 + 0.02 * Math.cos(q)))); } return paint(loft(pts, () => 0.0062, { seg: 7, closed: true }), ph ? mid : lite); };
    geos.push(braid(0), braid(PI));
    const bt = new THREE.PlaneGeometry(0.19, 0.25, 1, 1).rotateX(-PI / 2).translate(0, 0.006, 0); geos.push(paint(bt, dark));
    const bk = add(basket, M.wicker, geos); bk.name = 'basket';
    M.wicker.side = THREE.DoubleSide;
    add(basket, M.leather, ...[-0.062, 0.062].map(z => at(roundBox(0.008, 0.15, 0.022, 0.003), -0.121, 0.135, z)));
    add(basket, M.brass, ...[-0.062, 0.062].map(z => at(roundBox(0.006, 0.02, 0.03, 0.002), -0.127, 0.16, z)));
    add(forkG, M.chrome, mirror(s => tube([V(AF.x, R, 0.06 * s), V(AF.x + 0.02, 0.5, 0.085 * s), V(0.67, 0.742, 0.085 * s)], 0.0034, 20, 8)), rod(V(0.585, 0.744, -0.085), V(0.585, 0.744, 0.085), 0.0034), rod(V(0.67, 0.744, -0.085), V(0.67, 0.744, 0.085), 0.0034), mirror(s => rod(V(0.45, 0.8, 0.0), V(0.585, 0.744, 0.06 * s), 0.0034, 0.0034, 8)));
  }
  // 车头灯
  const lampPos = V(0.5, 0.685, 0);
  add(forkG, M.chrome, rot(latheZ([[0, -0.05], [0.012, -0.047], [0.024, -0.03], [0.033, 0], [0.036, 0.016], [0.037, 0.02], [0.034, 0.021], [0.033, 0.016]], 30), 0, PI / 2, 0).translate(lampPos.x, lampPos.y, 0), rod(V(0.43, 0.675, 0), V(0.475, 0.682, 0), 0.006));
  add(forkG, M.lens, rot(new THREE.SphereGeometry(0.033, 24, 10, 0, TAU, 0, 0.8).rotateX(PI / 2).scale(1, 1, 0.4), 0, PI / 2, 0).translate(lampPos.x + 0.008, lampPos.y, 0));
  const headlight = new THREE.SpotLight('#ffe2b0', 0, 16, 0.42, 0.75, 1.6);
  headlight.position.set(lampPos.x + 0.03, lampPos.y, 0); headlight.target.position.set(lampPos.x + 5, -0.4, 0);
  forkG.add(headlight, headlight.target);

  /* —— 姿态更新 —— */
  const pA = V(), pB = V(), steerQ = new Quaternion();
  const st = { steer: 0, theta: 0, bell: 0 };
  function update({ theta, wheelR, wheelF, steer, speed, ankle, sag = 0.004 }) {
    st.theta = theta; st.steer = steer;
    crankG.rotation.z = -theta;
    for (let i = 0; i < 2; i++) pedals[i].rotation.z = theta + ankle[i];
    rearW.rotation.z = -wheelR; frontW.rotation.z = -wheelF;
    cogG.rotation.z = cogPhase - theta * RATIO;
    steerQ.setFromAxisAngle(axis, steer); steerG.quaternion.copy(steerQ);
    const off = theta * r1;
    for (let i = 0; i < NL; i++) {
      chainPos(i * PITCH + off, pA, sag); chainPos((i + 1) * PITCH + off, pB, sag);
      _va.subVectors(pB, pA).normalize();
      _m4.makeBasis(_va, _vb.set(-_va.y, _va.x, 0), _vc.set(0, 0, i % 2 ? 1 : 1.42)).setPosition(pA);
      chain.setMatrixAt(i, _m4);
    }
    chain.instanceMatrix.needsUpdate = true;
    const blur = smooth(2.0, 5.2, Math.abs(speed));
    for (const w of [rearW, frontW]) { w.userData.spokeMat.opacity = 1 - 0.72 * blur; w.userData.blurMat.opacity = 0.5 * blur; }
    if (st.bell > 0.001) { bell.rotation.z = Math.sin(performance.now() * 0.12) * 0.22 * st.bell; st.bell *= 0.94; }
    const night = Atmos.st.lamp;
    headlight.intensity = 26 * night; M.lens.emissiveIntensity = 0.15 + 3 * night; M.tail.emissiveIntensity = 0.25 + 3.2 * night;
  }
  /** 脚踏中心（车架局部坐标），side: 0 右 / 1 左 */
  const pedalPos = (side, theta, out) => { const a = -theta + (side ? PI : 0); return out.set(BB.x + Math.cos(a) * LC, BB.y + Math.sin(a) * LC, side ? -0.121 : 0.121); };
  /** 握把上 t∈[0,1] 处的位置（随转向），side: 0 右 / 1 左 */
  const gripPos = (side, t, out) => { out.lerpVectors(GRIP0, GRIP1, t); if (side) out.z *= -1; return out.sub(HB).applyQuaternion(steerQ).add(HB); };
  const steerVec = (v, out) => out.copy(v).applyQuaternion(steerQ);
  return { root, frameG, forkG, basket, bellG, M, R, LC, BB, AR, AF, RATIO, SADDLE, HB, axis, wheelbase: AF.x - AR.x, update, pedalPos, gripPos, steerVec, ringBell: () => { st.bell = 1; }, chainPos, PITCH, NL, r1, pedals, rearW, frontW, crankG };
})();
