const Scarf = (() => {
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide }), {
    decl: 'varying vec2 vFuv;', vsEnd: 'vFuv=uv;', fsPars: BUMP_FN,
    fsColor: /* glsl */`
      float sx=vFuv.x, sv=vFuv.y;
      if(sx>.955 && fract(sv*8.+.25)<.42) discard;
      float k=fract(sx*6.5); vec3 teal=vec3(.018,.165,.205), cream=vec3(.86,.74,.54), coral=vec3(.70,.10,.045);
      vec3 sc=teal; sc=mix(sc,cream,step(.60,k)*step(k,.86)); sc=mix(sc,coral,step(.695,k)*step(k,.765));
      float wk=sst(2.2,.6,fwidth(sx*520.)+fwidth(sv*92.)); float wv=sin(sx*520.)*sin(sv*92.)*wk; diffuseColor.rgb=sc*(.9+.14*wv);`,
    fsNormal: 'normal=bumpN(normal,-vViewPosition,wv,.0007);',
  });
  const add = (n, idx, uv) => {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; PEL.root.add(m);
    return { g, p, n: g.attributes.normal.array };
  };
  /* 颈环 */
  const K = 72, Q = 22;
  const ring = (() => {
    const idx = [], uv = [];
    for (let i = 0; i <= K; i++) for (let j = 0; j <= Q; j++) uv.push((i / K) * 0.9, (j / Q) * 2);
    for (let i = 0; i < K; i++) for (let j = 0; j < Q; j++) { const a = i * (Q + 1) + j, b = a + 1, c = a + Q + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    return add((K + 1) * (Q + 1), idx, uv);
  })();
  const P = V(), N = V(), D = V(), R0 = Body.ringOfNeck(0.2), KNOT = 0.09;
  const ringPt = (a, out) => { Body.sample(R0 - 1.6 * Math.cos(a * TAU) + 0.35 * Math.sin(a * TAU * 5), a, P, N, D); return out.copy(P).addScaledVector(N, 0.013); };
  /* 绳结 */
  const knotGeo = merge([new THREE.SphereGeometry(0.03, 20, 14).scale(1, 0.82, 0.9), new THREE.TorusGeometry(0.024, 0.011, 10, 26).rotateY(0.5)]);
  { const uv = knotGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.02 + uv.getX(i) * 0.06, uv.getY(i)); }
  const knot = new Mesh(knotGeo, mat); knot.castShadow = knot.receiveShadow = true; PEL.root.add(knot);
  /* 飘带 */
  const ROWS = 17, COLS = 4;
  const tails = [{ len: 0.62, w: 0.088, side: 1 }, { len: 0.5, w: 0.082, side: -1 }].map(o => {
    const idx = [], uv = [], n = ROWS * COLS, pts = [];
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) uv.push(0.03 + (i / (ROWS - 1)) * 0.97, j / (COLS - 1));
    for (let i = 0; i < ROWS - 1; i++) for (let j = 0; j < COLS - 1; j++) { const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1; idx.push(a, c, b, b, c, d); }
    for (let i = 0; i < n; i++) pts.push({ x: V(), o: V() });
    const links = [], dl = o.len / (ROWS - 1), dw = o.w / (COLS - 1);
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
      const k = i * COLS + j;
      if (i < ROWS - 1) links.push([k, k + COLS, dl]);
      if (j < COLS - 1) links.push([k, k + 1, dw * (i === 0 ? 0.35 : i === 1 ? 0.7 : 1)]);
      if (i < ROWS - 1 && j < COLS - 1) links.push([k, k + COLS + 1, Math.hypot(dl, dw)], [k + 1, k + COLS, Math.hypot(dl, dw)]);
      if (i < ROWS - 2) links.push([k, k + 2 * COLS, dl * 2]);
    }
    return { ...o, pts, links, ...add(n, idx, uv) };
  });
  const anchor = V(), an = V(), ad = V(), al = V(), wind = V(), f = V(), q = V();
  let ready = false, acc = 0;
  function simulate(h, t, S) {
    for (const T of tails) {
      const { pts, links } = T;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], row = Math.floor(i / COLS), c = i % COLS - (COLS - 1) / 2;
        if (row === 0) { p.x.copy(anchor).addScaledVector(al, c * 0.0075 + T.side * 0.03).addScaledVector(an, 0.006 * T.side); p.o.copy(p.x); continue; }
        // 表观风：车速 + 环境风 + 随位置漂移的湍流，按行错相形成波动
        const ph = row * 0.54 - t * (4.6 + S.speed * 1.15) + T.side * 1.7;
        wind.set(-(1.1 + S.speed * 0.85), 0.5 + 1.5 * Math.sin(ph) + 0.55 * Math.sin(ph * 2.3 + c), 1.9 * Math.sin(ph * 0.71 + 1.1 + c * 0.25) + 0.8 * Math.sin(t * 1.3 + T.side) + T.side * 1.15 + S.windZ);
        wind.addScaledVector(S.windB, 0.6);
        f.subVectors(wind, _va.subVectors(p.x, p.o).multiplyScalar(1 / h)).multiplyScalar(2.1);
        f.y -= 5.6;
        _vb.copy(p.x);
        p.x.addScaledVector(_va.subVectors(p.x, p.o), 0.985).addScaledVector(f, h * h); p.o.copy(_vb);
      }
      for (let it = 0; it < 4; it++) {
        for (const [a, b, len] of links) {
          const A = pts[a], B = pts[b]; _va.subVectors(B.x, A.x); const d = _va.length() || 1e-6, k = (d - len) / d, wa = a < COLS ? 0 : 1, wb = b < COLS ? 0 : 1, s = wa + wb;
          if (!s) continue;
          A.x.addScaledVector(_va, (k * wa) / s * 0.96); B.x.addScaledVector(_va, (-k * wb) / s * 0.96);
        }
      }
      const B = PEL.torso; // 躯干椭球 + 颈部碰撞
      for (let i = COLS; i < pts.length; i++) {
        const x = pts[i].x; q.subVectors(x, B.p); const a = q.dot(B.x) + 0.01, b = q.dot(B.y), c = q.dot(B.z), e = Math.sqrt((a / 0.43) ** 2 + (b / 0.25) ** 2 + (c / 0.262) ** 2);
        if (e < 1) { const k = 1 / Math.max(e, 0.2); x.copy(B.p).addScaledVector(B.x, a * k - 0.01).addScaledVector(B.y, b * k).addScaledVector(B.z, c * k); pts[i].o.lerp(x, 0.4); }
      }
    }
  }
  function update(dt, t, S) {
    const { p, n: nr } = ring;
    for (let i = 0; i <= K; i++) {
      const a = mod(i / K + KNOT, 1);
      ringPt(a, anchor); const fat = 1 + 0.12 * Math.sin(a * TAU * 3 + 1);
      for (let j = 0; j <= Q; j++) {
        const b = (j / Q) * TAU, cn = Math.cos(b) * 0.0135 * fat, cd = Math.sin(b) * 0.04 * fat, o = (i * (Q + 1) + j) * 3, fold = 1 + 0.42 * Math.sin(cd * 190 + a * 13 + 2 * Math.sin(a * TAU * 2)) * (Math.cos(b) > 0 ? 1 : 0.3);
        p[o] = anchor.x + N.x * cn * fold + D.x * cd; p[o + 1] = anchor.y + N.y * cn * fold + D.y * cd; p[o + 2] = anchor.z + N.z * cn * fold + D.z * cd;
        // 解析法线：椭圆截面 + 褶皱梯度
        const gz = Math.sin(b) * 0.34 - 0.42 * 2.57 * Math.cos(cd * 190 + a * 13 + 2 * Math.sin(a * TAU * 2)) * (Math.cos(b) > 0 ? Math.cos(b) : 0) * 0.62, gn = Math.cos(b), gl = 1 / Math.hypot(gn, gz);
        nr[o] = -(N.x * gn + D.x * gz) * gl; nr[o + 1] = -(N.y * gn + D.y * gz) * gl; nr[o + 2] = -(N.z * gn + D.z * gz) * gl;
      }
    }
    ring.g.attributes.position.needsUpdate = ring.g.attributes.normal.needsUpdate = true;
    ringPt(KNOT, anchor); an.copy(N); ad.copy(D); al.crossVectors(an, ad).normalize(); anchor.addScaledVector(an, 0.018);
    knot.position.copy(anchor); knot.quaternion.setFromRotationMatrix(_m4.makeBasis(ad, an, al.clone().negate()));
    if (!ready) {
      for (const T of tails) T.pts.forEach((pt, i) => { const row = Math.floor(i / COLS), c = i % COLS - (COLS - 1) / 2; pt.x.copy(anchor).add(_va.set(-row * (T.len / (ROWS - 1)), 0.02 + row * 0.004, c * 0.02 + T.side * 0.02)); pt.o.copy(pt.x); });
      // Settle the two ribbons against the rider before the first visible frame.
      for (let i = 1; i <= 36; i++) simulate(1 / 120, t - (36 - i) / 120, S);
      ready = true;
    }
    acc = Math.min(acc + dt, 0.05);
    const h = 1 / 120;
    while (acc >= h) { simulate(h, t, S); acc -= h; }
    for (const T of tails) {
      T.pts.forEach((pt, i) => { T.p[i * 3] = pt.x.x; T.p[i * 3 + 1] = pt.x.y; T.p[i * 3 + 2] = pt.x.z; });
      T.g.attributes.position.needsUpdate = true; T.g.computeVertexNormals();
    }
  }
  return { update, reset: () => { ready = false; } };
})();
