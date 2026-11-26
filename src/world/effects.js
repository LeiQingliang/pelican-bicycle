const Fx = (() => {
  const R = rng(606), handlers = {};
  const on = (k, fn) => { (handlers[k] ||= []).push(fn); }, emit = (k, v) => (handlers[k] || []).forEach(fn => fn(v));
  /* —— 鱼 —— */
  const fishGeo = (() => {
    const prof = [...Array(22)].map((_, i) => Math.pow(i / 21, 1.35)), pts = prof.map(t => V(0.15 - t * 0.27, 0, 0)), girth = t => (t < 0.34 ? Math.sqrt(Math.max(0, 1 - Math.pow((0.34 - t) / 0.34, 2))) : 0.2 + 0.8 * Math.pow(Math.cos(((t - 0.34) / 0.66) * PI * 0.5), 1.1));
    const body = paint(loft(pts, (_, i) => [0.0235 * girth(prof[i]) + 0.0008, 0.041 * girth(prof[i]) + 0.0012], { seg: 16, up: V(0, 1, 0) }), (x, y) => C('#dfe8ec').lerp(C('#4f7f9c'), smooth(-0.002, 0.026, y)).lerp(C('#f3c9a0'), 0.35 * smooth(-0.008, -0.03, y)));
    const fin = (P, c) => paint(rawGeo(P.flat(), [0, 1, 2, 0, 2, 3]), C(c));
    const tail = fin([[-0.115, 0, 0], [-0.19, 0.058, 0.004], [-0.168, 0, 0], [-0.19, -0.056, -0.004]], '#5f8fa8'), dors = fin([[0.03, 0.035, 0], [-0.02, 0.072, 0.002], [-0.055, 0.052, 0], [-0.06, 0.024, 0]], '#5f8fa8');
    const eyes = [1, -1].flatMap(s => [paint(new THREE.SphereGeometry(0.0085, 10, 8).translate(0.112, 0.008, 0.0145 * s), C('#f6f2e6')), paint(new THREE.SphereGeometry(0.0055, 8, 6).translate(0.114, 0.008, 0.0192 * s), C('#101214'))]);
    const pect = [1, -1].map(s => fin([[0.055, -0.008, 0.02 * s], [0.02, -0.03, 0.05 * s], [0.005, -0.022, 0.044 * s], [0.03, -0.012, 0.022 * s]], '#8fb3c2'));
    return merge([body, tail, dors, ...eyes, ...pect]);
  })();
  const fishOpt = { decl: 'uniform float uTime;', vsPos: 'transformed.z+=sin(position.x*16.+uTime*22.)*.016*sst(.12,-.16,position.x);' };
  const fishMat = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide }), fishOpt);
  const fishStill = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
  /* 车筐里的存货 */
  const stock = [];
  for (let i = 0; i < 7; i++) {
    const m = new Mesh(fishGeo, fishStill), a = (i / 7) * TAU; m.castShadow = m.receiveShadow = true; m.scale.setScalar(0.8 + R() * 0.12);
    m.position.set(Math.cos(a) * 0.04 + 0.01, 0.172 + (i % 3) * 0.016, Math.sin(a) * 0.066 + 0.012); m.rotation.set(R() * TAU, 0, PI / 2 + (R() - 0.5) * 0.34, 'ZXY'); m.rotation.x = (R() - 0.5) * 0.36; m.rotateX(a * 1.3); Bike.basket.add(m); stock.push({ m, y: m.position.y, p: R() * TAU });
  }
  { // 法棍与小雏菊
    const bread = paint(loft(spline([V(-0.05, 0.02, -0.07), V(-0.02, 0.18, -0.075), V(0.03, 0.4, -0.085)], 14), t => 0.028 * Math.pow(Math.sin(PI * (0.08 + t * 0.86)), 0.4) * (1 + 0.07 * Math.sin(t * 40)), { seg: 12 }), (x, y) => C('#c98f48').lerp(C('#f0d5a0'), 0.5 + 0.5 * Math.sin(y * 92)));
    const m = new Mesh(bread, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); m.castShadow = true; Bike.basket.add(m);
    const fl = []; for (let i = 0; i < 6; i++) { const a = i * 1.1, b = V(0.05 + Math.cos(a) * 0.025, 0.3 + (i % 3) * 0.03, 0.075 + Math.sin(a) * 0.03); fl.push(paint(rod(V(0.05, 0.05, 0.075), b, 0.003, 0.0025, 5, false), C('#5a7a34'))); const col = C(['#fbf6ea', '#f3b63a', '#e8604a'][i % 3]); for (let k = 0; k < 9; k++) { const q = (k / 9) * TAU; fl.push(paint(new THREE.SphereGeometry(0.011, 6, 4).scale(1.4, 0.35, 0.7).rotateY(-q).translate(b.x + Math.cos(q) * 0.017, b.y, b.z + Math.sin(q) * 0.017), col)); } fl.push(paint(new THREE.SphereGeometry(0.0095, 8, 6).scale(1, 0.7, 1).translate(b.x, b.y + 0.002, b.z), C('#c9821a'))); }
    const fm = new Mesh(merge(fl), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })); fm.castShadow = true; Bike.basket.add(fm);
  }
  /* —— 飞行中的鱼 —— */
  const flying = [], mk = () => { const m = new Mesh(fishGeo, fishMat); m.castShadow = true; m.visible = false; scene.add(m); return m; };
  const pool = [...Array(8)].map(mk);
  const tgt = V(), tmp = V(), look = V();
  const mouth = out => { out.copy(PEL.head.p).addScaledVector(PEL.head.x, 0.3).addScaledVector(PEL.head.y, -0.035); return Rider.leanG.localToWorld(out); };
  let eaten = 0;
  /** 从镜头方向抛一条鱼给鹈鹕 */
  function feed() {
    if (flying.filter(f => f.feed).length >= 3) return;
    const m = pool.find(p => !p.visible); if (!m) return;
    const start = V(), dir = camera.getWorldDirection(V()), right = V().crossVectors(dir, camera.up).normalize(), up = V().crossVectors(right, dir), d = camera.position.distanceTo(Rider.root.position);
    const sd = Math.min(1.7, d * 0.38), hh = Math.tan(camera.fov * DEG * 0.5) * sd;       // 从画面下沿入画
    start.copy(camera.position).addScaledVector(dir, sd).addScaledVector(right, (R() - 0.5) * 0.9 * hh * Math.min(camera.aspect, 1.6)).addScaledVector(up, -hh * 1.12);
    const rel = start.clone().sub(Rider.root.position);                     // 以骑手为参照，抛物线随车移动
    flying.push({ m, rel, u: 0, T: clamp(0.8 + d * 0.06, 1.0, 1.9), feed: true, spin: 5 + R() * 4, arc: Math.min(0.12 * d + 0.1, 1.3) });
    m.visible = true; emit('throw');
  }
  /** 海里跃出一条鱼 */
  function leap(x, z, big = 1) {
    const m = pool.find(p => !p.visible); if (!m) return;
    const a = R() * TAU, l = 1.6 + R() * 1.4;
    flying.push({ m, x, z, dx: Math.cos(a) * l, dz: Math.sin(a) * l, h: 0.9 + R() * 0.7, u: 0, T: 0.95 + R() * 0.25, yaw: -a, s: (1.8 + R() * 0.8) * big });
    m.visible = true; splash(x, 0, z, 16); Water.ripple(x, z); emit('splash', { x, z });
  }
  /* —— 水花 / 飘羽 —— */
  const SN = 260, sp = new Float32Array(SN * 3), sv = new Float32Array(SN * 4), sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sGeo.setAttribute('aV', new THREE.BufferAttribute(sv, 4));
  const vel = [...Array(SN)].map(() => ({ v: V(), life: 0 }));
  const sMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...G, uPx: { value: 1 } },
    vertexShader: 'attribute vec4 aV; varying float vA; uniform float uPx; void main(){ vA=aV.x; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=aV.y*uPx/max(-m.z,.1); }',
    fragmentShader: 'varying float vA; uniform vec3 uHorizon,uSunCol; uniform float uNight; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; gl_FragColor=vec4(mix(uHorizon,vec3(1.),.5)*(1.-uNight*.8)+uSunCol*.25*(1.-uNight),vA*(1.-r)*.85); }',
  });
  const sPts = new THREE.Points(sGeo, sMat); sPts.frustumCulled = false; sPts.renderOrder = 5; scene.add(sPts);
  let si = 0;
  function splash(x, y, z, n, pow = 1) { for (let k = 0; k < n; k++) { const i = si++ % SN, a = R() * TAU, s = (0.4 + R() * 1.1) * pow; sp.set([x + Math.cos(a) * 0.06, y, z + Math.sin(a) * 0.06], i * 3); vel[i].v.set(Math.cos(a) * s * 0.7, (1.4 + R() * 1.9) * pow, Math.sin(a) * s * 0.7); vel[i].life = 1; sv[i * 4 + 1] = 0.02 + R() * 0.035; } }
  const FN = 30, fMesh = new THREE.InstancedMesh(contourGeo, featherMat, FN), fl = [...Array(FN)].map(() => ({ p: V(0, -50, 0), v: V(), r: new THREE.Euler(), w: V(), life: 0, s: 1 })), fm4 = new Matrix4(), fq = new Quaternion();
  fMesh.frustumCulled = false; fMesh.castShadow = true; scene.add(fMesh); for (let i = 0; i < FN; i++) fMesh.setColorAt(i, PC.white);
  let fi = 0;
  function shed(n) { for (let k = 0; k < n; k++) { const f = fl[fi++ % FN]; tgt.copy(PEL.torso.p).add(_va.set((R() - 0.5) * 0.5, 0.1 + R() * 0.2, (R() - 0.5) * 0.5)); f.p.copy(Rider.leanG.localToWorld(tgt)); f.v.set((R() - 0.5) * 1.6, 0.8 + R() * 1.3, (R() - 0.5) * 1.6); f.r.set(R() * 6, R() * 6, R() * 6); f.w.set((R() - 0.5) * 6, (R() - 0.5) * 6, (R() - 0.5) * 6); f.life = 4.5 + R() * 2; f.s = 0.07 + R() * 0.05; } }
  /* —— 空气微粒：黄昏的草籽与浮尘 —— */
  const MN = 420, mp = new Float32Array(MN * 4); for (let i = 0; i < MN; i++) mp.set([R(), R(), R(), R()], i * 4);
  const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MN * 3), 3)); mGeo.setAttribute('aS', new THREE.BufferAttribute(mp, 4));
  const mMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, uPx: { value: 1 }, uCam: { value: V() } },
    vertexShader: /* glsl */`attribute vec4 aS; uniform float uTime,uPx,uNight; uniform vec3 uCam; varying float vA; ${GLSL_SST}
      void main(){ vec3 box=vec3(26.,9.,26.); vec3 w=aS.xyz*box+vec3(uTime*.55+sin(uTime*.6+aS.w*40.)*.5,sin(uTime*.5+aS.w*20.)*.5+uTime*.05,uTime*.22+cos(uTime*.4+aS.w*30.)*.4);
      w=uCam+mod(w-uCam+box*.5,box)-box*.5; vec4 m=viewMatrix*vec4(w,1.); float d=-m.z; vA=sst(.6,2.5,d)*sst(13.,6.,d)*(.35+.65*fract(aS.w*7.)); vA*=mix(1.,max(0.,.55+.6*sin(uTime*2.+aS.w*60.)),uNight);
      gl_Position=projectionMatrix*m; gl_PointSize=(.010+.014*aS.w+uNight*.012)*uPx/max(d,.1); }`,
    fragmentShader: 'varying float vA; uniform vec3 uSunCol; uniform float uNight; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; vec3 c=mix(uSunCol*.5,vec3(.75,1.,.35)*2.2,uNight); gl_FragColor=vec4(c*vA*(1.-r)*.8,1.); }',
  });
  const motes = new THREE.Points(mGeo, mMat); motes.frustumCulled = false; motes.renderOrder = 6; scene.add(motes);
  let nextLeap = 4;
  function update(t, dt) {
    const st = Rider.st;
    sMat.uniforms.uPx.value = mMat.uniforms.uPx.value = renderer.domElement.height / (2 * Math.tan(camera.fov * DEG * 0.5)); mMat.uniforms.uCam.value.copy(camera.position);
    for (const s of stock) s.m.position.y = s.y + 0.003 * Math.sin(st.dist * 7 + s.p) * clamp(st.v / 4);
    let hasFood = false;
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]; f.u += dt / f.T;
      if (f.feed) {
        mouth(tgt); tmp.copy(f.rel).add(Rider.root.position);
        const u = clamp(f.u), e = u * (0.35 + 0.65 * u) / 1;
        f.m.position.lerpVectors(tmp, tgt, lerp(u, e, 0.35)); f.m.position.y += f.arc * 4 * u * (1 - u);
        f.m.rotation.set(t * f.spin * 0.6, t * f.spin, Math.sin(t * 9) * 0.5); f.m.scale.setScalar(lerp(0.75, 1.1, smooth(0, 0.5, u)));
        look.copy(f.m.position); hasFood = true;
        st.look = look; st.jawT = u > 0.42 ? 0.62 * smooth(0.42, 0.7, u) : st.jawT; st.excited = 1;
        if (f.u >= 1) { f.m.visible = false; flying.splice(i, 1); st.jawT = 0; st.fill = 1; st.chew = 0.0001; eaten++; emit('catch', eaten); hasFood = flying.some(q => q.feed); if (!hasFood) st.look = null; }
      } else {
        const u = clamp(f.u); f.m.position.set(f.x + f.dx * u, -0.12 + f.h * 4 * u * (1 - u), f.z + f.dz * u); f.m.rotation.set(0, f.yaw, Math.atan2(f.h * 4 * (1 - 2 * u), Math.hypot(f.dx, f.dz)), 'YXZ'); f.m.scale.setScalar(f.s);
        if (f.u >= 1) { f.m.visible = false; flying.splice(i, 1); splash(f.x + f.dx, 0, f.z + f.dz, 22, 0.9); Water.ripple(f.x + f.dx, f.z + f.dz); emit('splash', { x: f.x + f.dx, z: f.z + f.dz }); }
      }
    }
    // 含住 → 仰头 → 吞咽
    if (st.chew > 0) {
      st.chew += dt;
      if (st.chew > 0.75 && st.swallow <= 0) { st.swallow = 0.001; emit('gulp'); }
      if (st.swallow > 0) { st.swallow += dt / 1.35; if (st.swallow > 0.35) st.fill = 0; if (st.swallow > 1.1) { st.swallow = -1; st.chew = 0; st.ruffleT = 1; st.boost = 4.5; shed(3); setTimeout(() => { st.ruffleT = 0; }, 420); emit('happy'); } }
    }
    for (let i = 0; i < SN; i++) { const q = vel[i]; if (q.life > 0) { q.life -= dt * 1.15; q.v.y -= 9.8 * dt; sp[i * 3] += q.v.x * dt; sp[i * 3 + 1] += q.v.y * dt; sp[i * 3 + 2] += q.v.z * dt; sv[i * 4] = Math.max(0, q.life); if (sp[i * 3 + 1] < -0.1) q.life = 0; } else sv[i * 4] = 0; }
    sGeo.attributes.position.needsUpdate = sGeo.attributes.aV.needsUpdate = true;
    for (let i = 0; i < FN; i++) {
      const f = fl[i];
      if (f.life > 0) { f.life -= dt; f.v.y += (-1.2 - f.v.y * 1.6) * dt; f.v.x += (G.uWind.value.x * 0.8 + Math.sin(t * 3 + i) * 0.6 - f.v.x) * dt * 1.4; f.v.z += (G.uWind.value.y * 0.8 + Math.cos(t * 2.6 + i) * 0.6 - f.v.z) * dt * 1.4; f.p.addScaledVector(f.v, dt); f.r.x += f.w.x * dt * 0.6; f.r.y += f.w.y * dt * 0.6; f.r.z += f.w.z * dt * 0.6; const gy = Math.max(Terrain.groundY(f.p.x, f.p.z), 0) + 0.01; if (f.p.y < gy) { f.p.y = gy; f.v.set(0, 0, 0); f.w.multiplyScalar(0.9); } }
      fMesh.setMatrixAt(i, fm4.compose(f.p, fq.setFromEuler(f.r), _vb.set(f.s, f.s, f.s * 0.6).multiplyScalar(clamp(f.life * 2))));
    }
    fMesh.instanceMatrix.needsUpdate = true;
    if ((nextLeap -= dt) < 0) { nextLeap = 3.5 + R() * 6; const f = Path.at(st.s + 6 + R() * 26, {}), e = Terrain.shoreK(Path.degAt(f.x, f.z)) + 5 + R() * 12, x = f.x - f.nx * e, z = f.z - f.nz * e; if (Terrain.groundY(x, z) < -0.5) leap(x, z); }
  }
  return { feed, leap, splash, shed, update, on, emit, mouth, get eaten() { return eaten; } };
})();
