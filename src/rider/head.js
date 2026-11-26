const Head = (() => {
  const g = new Group(); PEL.root.add(g);
  g.matrixAutoUpdate = false;
  const BX0 = 0.052, BX1 = 0.556;
  const bw = track([[0, 0.043], [0.1, 0.0405], [0.3, 0.0325], [0.55, 0.0275], [0.78, 0.0305], [0.9, 0.0275], [0.965, 0.0175], [1, 0.004]]);
  const bt = track([[0, 0.03], [0.08, 0.0275], [0.25, 0.0195], [0.55, 0.0142], [0.85, 0.0122], [0.96, 0.0115], [1, 0.005]]);
  const bb = track([[0, 0.012], [0.2, 0.006], [0.9, 0.0042], [1, 0.004]]);
  const by = t => 0.006 - 0.021 * t - 0.026 * Math.pow(smooth(0.9, 1.02, t), 1.4);
  const billMat = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.42, vertexColors: true, clearcoat: 0.45, clearcoatRoughness: 0.28 }), {
    decl: 'varying vec3 vOP;', vsEnd: 'vOP=position;', fsPars: BUMP_FN,
    fsColor: 'float sf=sst(1.2,.2,fwidth(vOP.z*300.)); float st=mix(.5,vnoise(vec2(vOP.x*30.,vOP.z*300.)),sf); diffuseColor.rgb*=.92+.14*st;',
    fsNormal: 'normal=bumpN(normal,-vViewPosition,st,.00035*sf);',
  });
  { // 上喙：带喙脊与钩状嘴甲
    const U = 60, S = 30, pos = [], idx = [], col = [], c = new Color();
    for (let i = 0; i <= U; i++) for (let j = 0; j <= S; j++) {
      const t = i / U, a = (j / S) * TAU, ca = Math.cos(a), sa = Math.sin(a), w = bw(t), z = w * Math.sign(sa) * Math.pow(Math.abs(sa), 0.8);
      const y = ca > 0 ? bt(t) * (0.6 * Math.pow(ca, 0.8) + 0.4 * Math.exp(-Math.pow(z / (0.34 * w), 2)) * smooth(0, 0.25, ca)) : bb(t) * ca;
      pos.push(lerp(BX0, BX1, t), by(t) + y, z);
      const e = Math.abs(z) / Math.max(w, 1e-4);
      c.copy(PC.bill).lerp(PC.billGrey, smooth(0.12, 0.4, t) * 0.85 * smooth(0.75, 0.35, e));
      c.lerp(PC.billEdge, smooth(0.55, 0.95, e) * 0.8 * smooth(0.02, 0.2, t)); c.lerp(PC.skin, smooth(0.26, 0.07, t) * 0.92);
      c.lerp(PC.pouch, smooth(0.1, 0.35, t) * smooth(0.5, 0.9, e) * 0.25); c.lerp(PC.nail, smooth(0.885, 0.93, t));
      col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < U; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + 1, d = a + S + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
    const geo = rawGeo(pos, idx); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new Mesh(geo, billMat); m.castShadow = m.receiveShadow = true; m.name = 'pelican'; g.add(m);
  }
  /* 眼 */
  const eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  const lidMat = new THREE.MeshStandardMaterial({ color: '#f0b592', roughness: 0.7, side: THREE.DoubleSide });
  const ringMat = new THREE.MeshStandardMaterial({ color: '#ee9c78', roughness: 0.62 });
  const glint = new THREE.MeshBasicMaterial({ color: C('#ffffff').multiplyScalar(1.4) });
  const lids = [];
  for (const s of [1, -1]) {
    const eg = new Group(); eg.position.set(0.037, 0.0165, 0.0478 * s); eg.rotation.set(0, s * 14 * DEG, 0); g.add(eg);
    const r = 0.0168, ball = new THREE.SphereGeometry(r, 30, 22);
    paint(ball, (x, y, z) => { const q = Math.acos(clamp((z * s) / r, -1, 1)); return q < 0.6 ? C('#050404') : q < 1.12 ? C('#4a2410').lerp(C('#b0702a'), smooth(0.6, 1.02, q)) : C('#241009'); });
    eg.add(new Mesh(ball, eyeMat));
    const gl = new Mesh(new THREE.SphereGeometry(0.0031, 10, 8), glint); gl.position.set(0.0056, 0.0066, r * 0.87 * s); eg.add(gl);
    const rim = new Mesh(new THREE.TorusGeometry(0.0174, 0.0034, 12, 36).scale(1, 1, 0.75), ringMat); rim.position.z = 0.0042 * s; rim.castShadow = rim.receiveShadow = true; eg.add(rim);
    const lid = new Mesh(new THREE.SphereGeometry(r * 1.07, 26, 12, 0, TAU, 0, PI * 0.5), lidMat); eg.add(lid);
    lids.push({ lid, s });
  }
  /* 下颌两支 + 喉囊 */
  const HINGE = V(0.04, -0.03, 0);
  const jq = new Quaternion(), jv = V(), L0 = V(), R0 = V();
  const st = { jaw: 0, bow: 0, fill: 0, sag: new Spring(1, 2.6, 0.2), swayZ: new Spring(0, 2.2, 0.18), swayX: new Spring(0, 2.4, 0.2), blink: 0, lidRest: 0.1 };
  /** 下颌骨上一点（自行车空间）：t 0 铰链 → 1 喙尖 */
  function jawPoint(t, s, out, drop = 0) {
    const tip = smooth(0.86, 0.99, t), x = lerp(0.034, 0.538, t), w = (bw(Math.min(t, 0.9)) * 0.9 + st.bow * Math.sin(Math.pow(t, 0.8) * PI) * 0.034) * Math.sqrt(1 - tip * tip * 0.97);
    jv.set(x, lerp(-0.031, by(Math.min(t, 0.9)) - 0.0105, smooth(0, 0.3, t)) - drop, w * s).sub(HINGE).applyQuaternion(jq).add(HINGE);
    return toBike(PEL.head, jv, out);
  }
  const jawMat = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.45, vertexColors: true, clearcoat: 0.35, clearcoatRoughness: 0.3 }), { decl: 'varying vec2 vFuv;', vsEnd: 'vFuv=uv;', fsColor: 'diffuseColor.rgb*=.88+.2*vnoise(vec2(vFuv.x*90.,vFuv.y*14.));' });
  const rami = [1, -1].map(s => ({ s, loft: new LiveLoft(30, 10, jawMat, (t, a, c) => c.copy(PC.skin).lerp(PC.bill, smooth(0.0, 0.12, t)).lerp(PC.billEdge, smooth(0.2, 0.7, t) * 0.75).lerp(PC.nail, smooth(0.9, 0.97, t) * 0.8)) }));
  const ramR = track([[0, 0.0022], [0.1, 0.0052], [0.25, 0.0066], [0.6, 0.0054], [0.9, 0.005], [1, 0.0036]]);
  const PU = 34, PV = 26, PW = PV + 1, pp = new Float32Array((PU + 1) * PW * 3), pn = new Float32Array((PU + 1) * PW * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('normal', new THREE.BufferAttribute(pn, 3).setUsage(THREE.DynamicDrawUsage));
  {
    const idx = [], uv = [];
    for (let i = 0; i <= PU; i++) for (let j = 0; j <= PV; j++) uv.push(i / PU, j / PV);
    for (let i = 0; i < PU; i++) for (let j = 0; j < PV; j++) { const a = i * PW + j, b = a + 1, c = a + PW, d = c + 1; idx.push(a, c, b, b, c, d); }
    pGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pGeo.setIndex(idx);
  }
  const uFill = { value: 0 };
  const pouchMat = patch(new THREE.MeshPhysicalMaterial({ color: '#f0a92c', roughness: 0.5, clearcoat: 0.22, clearcoatRoughness: 0.45, side: THREE.DoubleSide }), {
    uniforms: { uFill },
    decl: 'varying vec2 vFuv; varying vec3 vWN2;',
    vsEnd: 'vFuv=uv; vWN2=normalize((modelMatrix*vec4(normal,0.)).xyz);',
    fsPars: BUMP_FN + 'uniform vec3 uSunDir,uSunCol; uniform float uNight,uFill;',
    fsColor: /* glsl */`
      float pv=vFuv.y*2.-1., pu=vFuv.x;
      float wr=sin((pv*9.+vnoise(vec2(pu*7.,pv*3.))*1.6)*4.2)*.5+.5;
      float vein=sst(.035,.0,abs(fbm3(vec2(pu*9.,pv*4.))-.48));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.30,.07),sst(.15,1.,abs(pv))*.22+sst(.75,1.,pu)*.35);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.90,.42,.20),sst(.30,.02,pu)*.55);
      diffuseColor.rgb*=.95+.07*wr*(1.-uFill*.7); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.26,.07),vein*.045);`,
    fsNormal: 'normal=bumpN(normal,-vViewPosition,wr*.8+vnoise(vec2(pu*60.,pv*34.))*.35,.00075*(1.-uFill*.65));',
    fsEmissive: /* glsl */`{ vec3 fN=normalize(vWN2)*(gl_FrontFacing?1.:-1.); float bl=max(dot(-fN,uSunDir),0.);
      totalEmissiveRadiance+=vec3(1.,.40,.07)*uSunCol*bl*(.19+.06*wr)*(1.-uNight); }`,
  });
  const pouch = new Mesh(pGeo, pouchMat); pouch.castShadow = pouch.receiveShadow = true; pouch.frustumCulled = false; pouch.name = 'pelican'; PEL.root.add(pouch);
  const T0 = -0.26, T1 = 0.965;
  const shape = track([[-0.26, 0], [-0.15, 0.36], [0, 0.8], [0.14, 1], [0.32, 0.95], [0.52, 0.72], [0.72, 0.43], [0.88, 0.17], [0.965, 0]]);
  const dir = V(), mid = V(), ax = V();
  function update(dt, t, S) {
    const H = PEL.head;
    g.matrix.makeBasis(H.x, H.y, H.z).setPosition(H.p); g.matrixWorldNeedsUpdate = true;
    jq.setFromAxisAngle(_va.set(0, 0, 1), -st.jaw);
    // 弹簧：头部垂直加速度 → 下垂；侧倾 / 偏航 → 侧摆
    const sag = st.sag.step(1 + st.jaw * 0.25, dt, clamp(-S.headAccY * 2.2, -60, 60));
    const swz = st.swayZ.step(0, dt, clamp(S.headAccZ * -1.4, -30, 30)), swx = st.swayX.step(-0.1 - S.speed * 0.014, dt, clamp(S.accel * -1.2, -20, 20));
    st.bow = damp(st.bow, clamp(st.jaw * 1.1 + st.fill * 0.9), 10, dt); uFill.value = damp(uFill.value, clamp(st.fill + st.jaw * 0.6), 8, dt);
    for (const r of rami) r.loft.build((v, out) => jawPoint(v, r.s, out), v => { const q = ramR(v); return [q * 1.25, q * 0.85]; }, H.z);
    dir.copy(H.y).multiplyScalar(-0.62); dir.y -= 0.45; dir.addScaledVector(H.x, swx * 0.35).addScaledVector(H.z, swz * 0.5).normalize();
    const depth = (0.083 + 0.1 * st.fill + 0.02 * clamp(st.jaw * 1.4)) * clamp(sag, 0.5, 1.7);
    for (let i = 0; i <= PU; i++) {
      const tt = lerp(T0, T1, i / PU);
      if (tt >= 0) { jawPoint(tt, -1, L0, 0.002); jawPoint(tt, 1, R0, 0.002); } else { // 喉部：附着在上颈腹侧
        const k = tt / T0, r = lerp(Body.NB + Body.NN + 11.5, Body.NB + Body.NN - 7.5, k), d = lerp(0.215, 0.07, k);
        Body.sample(r, 0.5 + d, L0); Body.sample(r, 0.5 - d, R0);
        if (k < 0.35) { const e = smooth(0, 0.35, k); jawPoint(0, -1, mid, 0.002); L0.lerpVectors(mid, _ve.copy(L0), e); jawPoint(0, 1, mid, 0.002); R0.lerpVectors(mid, _ve.copy(R0), e); }
      }
      mid.addVectors(L0, R0).multiplyScalar(0.5); ax.subVectors(R0, L0).multiplyScalar(0.5);
      const D = depth * shape(tt) * (1 + 0.5 * st.fill * bump(tt, 0.12 + 0.1 * Math.sin(t * 9) * st.fill, 0.28));
      for (let j = 0; j <= PV; j++) {
        const s = (j / PV) * 2 - 1, u = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.4)), 0.78), o = (i * PW + j) * 3, wd = s * (1 + 0.42 * st.fill * (1 - s * s));
        const rip = 1 + 0.02 * Math.sin(t * 11 + tt * 9 + s * 3) * clamp(S.speed * 0.15) * (1 - st.fill);
        pp[o] = mid.x + ax.x * wd + dir.x * D * u * rip; pp[o + 1] = mid.y + ax.y * wd + dir.y * D * u * rip; pp[o + 2] = mid.z + ax.z * wd + dir.z * D * u * rip;
      }
    }
    for (let i = 0; i <= PU; i++) for (let j = 0; j <= PV; j++) {
      const a = (Math.max(0, i - 1) * PW + j) * 3, b = (Math.min(PU, i + 1) * PW + j) * 3, c = (i * PW + Math.max(0, j - 1)) * 3, d = (i * PW + Math.min(PV, j + 1)) * 3, o = (i * PW + j) * 3;
      const ux = pp[b] - pp[a], uy = pp[b + 1] - pp[a + 1], uz = pp[b + 2] - pp[a + 2], vx = pp[d] - pp[c], vy = pp[d + 1] - pp[c + 1], vz = pp[d + 2] - pp[c + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = 1 / (Math.hypot(x, y, z) || 1);
      pn[o] = x * l; pn[o + 1] = y * l; pn[o + 2] = z * l;
    }
    pGeo.attributes.position.needsUpdate = pGeo.attributes.normal.needsUpdate = true;
    const close = clamp(Math.max(st.blink, st.lidRest));
    for (const { lid, s } of lids) lid.rotation.x = s * lerp(-46, 84, close) * DEG;
  }
  return { g, st, update, jawPoint, bw, BX0, BX1 };
})();
