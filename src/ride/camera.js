const Cam = (() => {
  const PRESET = {
    side: { name: '侧拍', az: 66, el: 6, dist: 4.5, t: [0.1, 0.96, 0], fov: 34 },
    front: { name: '迎面', az: 22, el: 5, dist: 4.0, t: [0.12, 1.02, 0], fov: 34 },
    chase: { name: '尾随', az: 164, el: 11, dist: 4.6, t: [0.5, 1.1, 0], fov: 42 },
    pedal: { name: '踩踏', az: 84, el: 3, dist: 2.0, t: [-0.02, 0.46, 0.04], fov: 33 },
    face: { name: '特写', az: 48, el: 3, dist: 1.9, t: [0.3, 1.6, 0], fov: 31 },
    drone: { name: '航拍', az: 186, el: 17, dist: 12.5, t: [4, 0.6, 0], fov: 50 },
    pov: { name: '鸟眼', pov: true },
    auto: { name: '运镜', auto: true },
  };
  const cur = { az: 120 * DEG, el: 24 * DEG, dist: 13, t: V(0.1, 1, 0), fov: 40 }, goal = { az: 64 * DEG, el: 7 * DEG, dist: 4.5, t: V(0.1, 0.98, 0), fov: 34 };
  const st = { mode: 'side', hd: 0, ease: 1.6, shot: -1, shotT: 0, drag: false, idle: 0, static: null, shake: 0, py: 0 };
  const F = V(), Rr = V(), tgt = V(), pos = V(), R = rng(88);
  let cameraArmLength = Infinity, freeZoom = 1;
  function set(mode, snap) {
    const p = PRESET[mode]; st.mode = mode; st.shot = -1; st.static = null; st.free = false;
    cameraArmLength = Infinity;
    if (p.az !== undefined) {
      goal.az = p.az * DEG; goal.el = p.el * DEG; goal.dist = p.dist * portrait(); goal.t.set(...p.t); goal.fov = p.fov; st.ease = 3.2;
      cur.az = goal.az + wrapPi(cur.az - goal.az);
      if (snap) { Object.assign(cur, { az: goal.az, el: goal.el, dist: goal.dist, fov: goal.fov }); cur.t.copy(goal.t); }
    }
    Fx.emit('cam', mode);
  }
  /** 竖屏时拉远，保证整车入画 */
  const portrait = () => clamp(0.82 / camera.aspect, 1, 3);
  /* —— 自动运镜：镜头列表，k 为镜内进度 —— */
  const SHOTS = [
    { d: 7.5, f: k => [lerp(72, 54, k), 7, lerp(4.7, 4.0, k), 0.12, 0.98, 0, 34] },
    { d: 5.5, f: k => [lerp(16, 30, k), 3, lerp(3.9, 3.4, k), 0.1, 0.95, 0, 34] },
    { d: 5.5, f: k => [lerp(108, 82, k), 3, 1.95, -0.02, 0.44, 0.05, 33] },
    { d: 6.5, roadside: 9.5 },
    { d: 6, f: k => [lerp(34, 60, k), 3, lerp(2.0, 1.75, k), 0.3, 1.58, 0, 32] },
    { d: 8.5, f: k => [lerp(168, 196, k), lerp(12, 24, k), lerp(8, 15, k), 3, 0.8, 0, 47] },
    { d: 6, f: k => [lerp(176, 160, k), lerp(8, 12, k), 3.6, 0.4, 1.05, 0, 40] },
    { d: 5, f: k => [lerp(62, 50, k), 2, lerp(1.7, 1.5, k), 0.56, 0.38, 0.02, 34] },
    { d: 7, f: k => [lerp(-78, -56, k), 9, lerp(5.0, 4.4, k), 0.15, 1.0, 0, 36] },
    { d: 9, f: k => [lerp(96, -84, smooth(0, 1, k)), 12, 5.4, 0.2, 1.0, 0, 37] },
  ];
  let order = [];
  function cine(dt) {
    st.shotT += dt;
    let S = SHOTS[st.shot];
    if (st.shot < 0 || st.shotT > S.d) {
      if (!order.length) {
        order = SHOTS.map((_, i) => i);
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(R() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      }
      if (order[0] === st.shot) order.push(order.shift());
      st.shot = order.shift(); st.shotT = 0; S = SHOTS[st.shot]; st.static = null;
      cameraArmLength = Infinity;
      if (S.roadside) {
        const f = Path.at(Rider.st.s + S.roadside + Rider.st.v * 1.5, {}), side = R() < 0.5 ? 2.5 : -2.5, x = f.x + f.nx * side, z = f.z + f.nz * side;
        let sx=x, sz=z;
        if (Rider.st.mode === 'free') {
          const r=Rider.root.position, h=Rider.st.heading, ahead=6+Rider.st.v;
          sx=r.x+Math.cos(h)*ahead+Math.sin(h)*side; sz=r.z-Math.sin(h)*ahead+Math.cos(h)*side;
        }
        st.static = V(sx, Math.max(.15,Terrain.groundY(sx, sz)) + 0.42 + R() * 0.5, sz);
      }
      if (S.f) { const a = S.f(0); apply(a, true); }
    }
    if (S.f) apply(S.f(st.shotT / S.d), true);
  }
  function apply(a, snap) {
    const o = snap ? cur : goal; o.az = a[0] * DEG; o.el = a[1] * DEG; o.dist = a[2] * portrait(); o.t.set(a[3], a[4], a[5]); o.fov = a[6];
    if (snap) { goal.az = cur.az; goal.el = cur.el; goal.dist = cur.dist; goal.t.copy(cur.t); goal.fov = cur.fov; }
  }
  const obstacles = [], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const arm = V();
  function avoidObstacles(dt) {
    arm.subVectors(pos, tgt);
    const distance = arm.length();
    if (distance < .001) return;
    arm.divideScalar(distance);
    const horizontal = arm.x * arm.x + arm.z * arm.z;
    if (horizontal < .00001) return;
    let limit = distance;
    for (const o of obstacles) {
      // Intersect the full sight line, even when the desired camera position is past the object.
      const dx = o.x - tgt.x, dz = o.z - tgt.z;
      const across = dx * arm.z - dz * arm.x;
      const discriminant = o.r * o.r * horizontal - across * across;
      if (discriminant <= 0) continue;
      const along = dx * arm.x + dz * arm.z, width = Math.sqrt(discriminant);
      let entry = (along - width) / horizontal;
      const exit = Math.min(limit, (along + width) / horizontal);
      if (arm.y < -.00001) entry = Math.max(entry, (o.h - tgt.y) / arm.y);
      // A panned focus inside an obstacle cannot be made visible by pulling the camera into it.
      if (entry <= 0 || entry >= exit || tgt.y + arm.y * entry > o.h + .001) continue;
      limit = Math.max(.05, entry - .15);
    }
    // Pull in immediately. Ease back only after regaining a clear line of sight.
    if (limit < distance || Number.isFinite(cameraArmLength)) {
      cameraArmLength = Number.isFinite(cameraArmLength) ? Math.min(limit, damp(cameraArmLength, limit, 7, dt)) : limit;
      pos.copy(tgt).addScaledVector(arm, cameraArmLength);
      pos.y = Math.max(pos.y, Terrain.groundY(pos.x, pos.z) + .28, .18);
      if (limit === distance && distance - cameraArmLength < .002) cameraArmLength = Infinity;
    }
  }
  function init() {
    for (const b of Flora.blocked) {
      if (b.building) obstacles.push({x:b.x, z:b.z, r:b.cameraRadius ?? b.r*.9, h:b.top});
    }
    for (const t of Flora.trees) obstacles.push({ x: t[0], z: t[2], r: .9, h: t[1] + 3 });
    st.hd = Rider.st.heading; st.py = Rider.root.position.y;
  }
  let shift = 0.045, offsetPx = -1, viewWidth = 0, viewHeight = 0;
  function update(dt, t) {
    // 画面整体上移，给底部操作栏让位；隐藏界面时回到正中
    const want = document.body.classList.contains('bare') ? 0 : camera.aspect < 0.8 ? 0.085 : innerHeight < 480 ? 0.075 : 0.045; shift = damp(shift, want, 5, dt);
    const offset = Math.round(innerHeight * shift * 10) / 10;
    if (offset !== offsetPx || innerWidth !== viewWidth || innerHeight !== viewHeight) {
      offsetPx = offset; viewWidth = innerWidth; viewHeight = innerHeight;
      camera.setViewOffset(viewWidth, viewHeight, 0, offsetPx, viewWidth, viewHeight);
    }
    const r = Rider.root.position, e = 1 - Math.exp(-dt * st.ease);
    st.hd += wrapPi(Rider.st.heading - st.hd) * (1 - Math.exp(-dt * 3.2));
    st.py = damp(st.py, r.y, 9, dt);
    if (PRESET[st.mode].auto) cine(Act.paused ? 0 : dt * (Act.slowmo ? 0.25 : 1));
    else {
      if (st.free) goal.dist = clamp(freeZoom * portrait(), 1.05, 60);
      st.ease = damp(st.ease, 9, 0.9, dt);
      cur.az += (goal.az - cur.az) * e; cur.el += (goal.el - cur.el) * e; cur.dist += (goal.dist - cur.dist) * e; cur.t.lerp(goal.t, e); cur.fov += (goal.fov - cur.fov) * e;
    }
    F.set(Math.cos(st.hd), 0, -Math.sin(st.hd)); Rr.set(-F.z, 0, F.x);
    tgt.set(r.x, st.py, r.z).addScaledVector(F, cur.t.x).addScaledVector(Rr, cur.t.z); tgt.y += cur.t.y;
    let fov = cur.fov + clamp(Rider.st.v - 4.5, 0, 4) * 0.9;
    if (PRESET[st.mode].pov) {
      pos.copy(PEL.head.p).addScaledVector(PEL.head.x, -0.17).addScaledVector(PEL.head.y, 0.155); Rider.leanG.localToWorld(pos);
      tgt.copy(PEL.head.p).addScaledVector(PEL.head.x, 3).addScaledVector(PEL.head.y, -0.12); Rider.leanG.localToWorld(tgt); fov = 66 * (camera.aspect < 1 ? 1.15 : 1);
    } else if (st.static) {
      pos.copy(st.static); fov = clamp(60 - pos.distanceTo(tgt) * 1.2, 24, 46);
    } else {
      const d = cur.dist, horizontal = Math.cos(cur.el) * d;
      pos.copy(tgt).addScaledVector(F, Math.cos(cur.az) * horizontal).addScaledVector(Rr, Math.sin(cur.az) * horizontal);
      pos.y += Math.sin(cur.el) * d;
    }
    const gy = Math.max(Terrain.groundY(pos.x, pos.z), -0.1) + 0.28; if (pos.y < gy) pos.y = gy;
    if (!PRESET[st.mode].pov) avoidObstacles(dt);
    // 手持微动
    const h = calm ? 0 : 0.0035 * (0.5 + 0.12 * Rider.st.v) * Math.min(cur.dist, 5);
    if (!PRESET[st.mode].pov) { pos.x += Math.sin(t * 0.9) * h + Math.sin(t * 2.3) * h * 0.4; pos.y += Math.sin(t * 1.1 + 2) * h * 0.8; pos.z += Math.cos(t * 0.8) * h; }
    camera.position.copy(pos); camera.up.set(0, 1, 0);
    camera.lookAt(tgt);
    if (PRESET[st.mode].pov) camera.rotateZ(-(Rider.st.lean + Rider.st.sway) * 0.3);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = damp(camera.fov, fov, st.static ? 5 : 8, dt || 1); camera.updateProjectionMatrix(); }
  }
  function toFree() {
    if (st.free) return;
    // 从路边固定镜头或鸟眼切出时，以屏幕上实际的视线作为环绕起点。
    if (st.static || PRESET[st.mode].pov) {
      const offset = pos.clone().sub(tgt), distance = Math.max(0.05, offset.length());
      cur.az = Math.atan2(offset.dot(Rr), offset.dot(F));
      cur.el = Math.asin(clamp(offset.y / distance, -1, 1));
      cur.dist = distance; cur.fov = camera.fov;
      offset.copy(tgt).sub(Rider.root.position);
      cur.t.set(offset.dot(F), tgt.y - st.py, offset.dot(Rr));
    }
    st.free = true; st.mode = 'side'; st.static = null; st.shot = -1; st.ease = 14;
    goal.az = cur.az; goal.el = cur.el; goal.dist = cur.dist; goal.t.copy(cur.t); goal.fov = cur.fov;
    freeZoom = cur.dist / portrait();
    Fx.emit('cam', 'free');
  }
  const orbit = (dx, dy) => { toFree(); goal.az -= dx * 0.0062; goal.el = clamp(goal.el + dy * 0.0048, -8 * DEG, 84 * DEG); };
  const zoom = k => {
    toFree();
    goal.dist = clamp(freeZoom * portrait() * k, 1.05, 60);
    freeZoom = goal.dist / portrait();
  };
  const pan = (dx, dy) => { toFree(); const k = goal.dist * 0.0016; goal.t.y = clamp(goal.t.y + dy * k, 0.1, 3); goal.t.x = clamp(goal.t.x + dx * k * Math.sin(goal.az) * -1, -2.5, 2.5); goal.t.z = clamp(goal.t.z + dx * k * Math.cos(goal.az), -2, 2); };
  return { PRESET, st, cur, goal, set, update, init, orbit, zoom, pan, portrait };
})();
