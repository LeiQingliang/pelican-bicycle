const Rider = (() => {
  const root = new Group(), leanG = new Group();
  root.add(leanG); leanG.add(Bike.root, PEL.root); scene.add(root);
  const st = {
    mode:'route', routeTravel:0, inputTurn:0, inputDrive:0, parked:false,
    s: Path.sAtDeg(350), dist: 0, v: 3.4, a: 0, effort: 0.55, power: 0, brake: 0, coast: false,
    theta: 0.6, omega: 1, engaged: true, rest: 0, lane: 0, laneV: 0, laneTarget: 0,
    heading: 0, pitch: 0, slope: 0, delta: 0, steer: 0, lean: 0, sway: 0, stand: 0, wheelR: 0, wheelF: 0,
    spreadT: 0, spread: 0, flap: 0, flapAmp: 0, jawT: 0, ruffle: 0, ruffleT: 0, look: null, lookYaw: 0, lookPitch: 0, excited: 0,
    fill: 0, swallow: -1, chew: 0, boost: 0, honkT: 0, flapTimer: 0, flapWant: 0, push: true, t: 0,
  };
  const f0 = {}, f1 = {}, fa = {}, nq = {}, rearP = V(), frontP = V(), X = V(), fp = V(), rp = V(), pf = V(), pr = V();
  const yawS = new Spring(0, 1.5, 0.75), pitS = new Spring(0, 1.5, 0.8), leanS = new Spring(0, 1.15, 0.7), steerS = new Spring(0, 2.6, 0.7), deltaS = new Spring(0, 2.2, 0.85), fwdS = new Spring(0, 0.7, 0.9), headY = new Spring(0, 2.2, 0.5);
  const R = rng(4242);
  const glance = { next: 3, until: 0, yaw: 0, pitch: 0, cam: false }, blink = { next: 2, t: -1 };
  const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), camL = V(), hp = V();
  const S = { speed: 0, accel: 0, headAccY: 0, headAccZ: 0, windZ: 0, windB: V() };

  function physics(dt) {
    if (st.mode === 'route') { Path.at(st.s, f0); st.slope = f0.slope; }
    // 上坡自动多出力、下坡收力，像真人一样找踏频
    st.boost = Math.max(0, st.boost - dt);                                  // 吃到鱼的劲头
    const want = st.effort <= 0.01 || st.spreadT > 0.5 ? 0 : clamp(st.effort + st.slope * 5.2 + 0.32 * smooth(0, 1, st.boost), 0.06, 1.2);
    const push = want > 0.1 && !(st.slope < -0.028 && st.v > 5.6);
    st.power = push ? 3.7 * want * want : 0;
    const v = Math.max(st.v, 0.35);
    st.a = st.power / Math.max(v, 1.15) - 0.0125 * v * v - 0.062 - 9.81 * st.slope - st.brake * 7.2 - (st.spread > 0.2 ? 0.012 * v * v * st.spread * 0.6 : 0);
    // The parking brake must hold even on the steepest rideable descent.
    if (st.parked) st.a = Math.min(st.a, -7.2);
    const v0 = st.v;
    const assist = Math.max(0, st.inputDrive) * 2.8 * clamp(1 - st.v / 9);
    const minimum = st.effort > 0.01 && st.brake < 0.02 ? Math.min(v0, 0.85) : 0;
    st.v = clamp(v0 + (st.a + assist) * dt, minimum, st.mode === 'free' ? 9.5 : 12);
    st.a = (st.v - v0) / Math.max(dt, 1e-4);
    st.push = push && st.brake < 0.1;
    if (st.mode === 'free') return;
    st.s = mod(st.s + st.v * dt, Path.L);
    st.routeTravel += st.v * dt;
    // 横向换道
    if (st.v === 0) {
      st.laneV = 0; st.laneTarget = st.lane;
      return;
    }
    const lim = ROAD.half - 0.32;
    st.laneTarget = clamp(st.laneTarget + st.inputTurn * 3.6 * dt, -lim, lim);
    const la = clamp((st.laneTarget - st.lane) * 48 - st.laneV * 13.5, -12, 12) * clamp(st.v / 3, 0.2, 1);
    st.laneV = clamp(st.laneV + la * dt, -st.v * .8, st.v * .8);
    st.lane = clamp(st.lane + st.laneV * dt, -lim, lim);
  }
  const camber = d => -0.0042 * d * d;
  let tracked = false;
  const free = {x:0,z:0,yaw:0,steer:0};
  const spatial = new Map(), look = {}, routeHeight = {};
  const cell = (x,z) => Math.floor(x / 6) * 128 + Math.floor(z / 6);
  function indexSolids() {
    const solids = rideFixtures.concat(Flora.blocked.filter(o => o.building));
    for (const tree of Flora.trees) solids.push({x:tree[0],z:tree[2],r:0.3});
    for (const o of solids) {
      const pad = o.r + Bike.wheelbase / 2 + 0.38;
      for (let x = Math.floor((o.x-pad)/6); x <= Math.floor((o.x+pad)/6); x++) {
        for (let z = Math.floor((o.z-pad)/6); z <= Math.floor((o.z+pad)/6); z++) {
          const key = x*128 + z;
          if (!spatial.has(key)) spatial.set(key, []);
          spatial.get(key).push(o);
        }
      }
    }
  }
  function overlapsSolid(x,z,tx,tz,half) {
    const bucket = spatial.get(cell(x,z));
    if (!bucket) return false;
    for (const o of bucket) {
      const dx=o.x-x, dz=o.z-z, along=clamp(dx*tx+dz*tz,-half,half);
      if ((dx-tx*along)**2 + (dz-tz*along)**2 < (o.r+0.32)**2) return true;
    }
    return false;
  }
  function surface(x,z) {
    Path.near(x,z,routeHeight);
    const offset = Math.abs(routeHeight.d);
    if (offset <= ROAD.half) return routeHeight.y + camber(offset);
    const ground = Terrain.groundY(x,z);
    if (offset >= ROAD.half+.55) return ground;
    return lerp(routeHeight.y + camber(offset), ground, smooth(ROAD.half, ROAD.half+.55, offset));
  }
  const nextFront=V(), nextRear=V();
  let deniedReason = '', nearBoundary = false, clearance = 0;
  function contacts(x,z,yaw) {
    const tx=Math.cos(yaw), tz=-Math.sin(yaw), half=Bike.wheelbase*.5*Math.cos(st.pitch);
    if (overlapsSolid(x,z,tx,tz,half)) { deniedReason = 'obstacle'; return false; }
    const fx=x+tx*half, fz=z+tz*half, rx=x-tx*half, rz=z-tz*half;
    const fy=surface(fx,fz), ry=surface(rx,rz);
    // Ride on dry land with a reasonable grade. Never advance into the sea or a cliff.
    if (Math.min(fy,ry)<0.23) { deniedReason = 'shore'; return false; }
    if (Math.abs(fy-ry)>Bike.wheelbase*.8) { deniedReason = 'slope'; return false; }
    nextFront.set(fx,fy,fz); nextRear.set(rx,ry,rz);
    return true;
  }
  function trackFree(dt) {
    const turn=st.inputTurn;
    free.steer=damp(free.steer,turn,14,dt);
    const turnRate=clamp(.95 + st.v*.23,.95,1.95);
    const yaw=wrapPi(free.yaw-free.steer*turnRate*dt);
    const travel=st.v*dt*Math.cos(st.pitch);
    const heading=free.yaw+wrapPi(yaw-free.yaw)*.5;
    const x=free.x+Math.cos(heading)*travel, z=free.z-Math.sin(heading)*travel;
    let distance=0;
    if (contacts(x,z,yaw)) {
      if (travel > 0) distance=Math.hypot(x-free.x,z-free.z,(nextFront.y+nextRear.y-fp.y-rp.y)*.5);
      if (nearBoundary && (clearance += distance) >= 1) nearBoundary = false;
      free.x=x; free.z=z; free.yaw=yaw;
    } else {
      if (travel > 0 && !nearBoundary) {
        nearBoundary = true;
        Fx.emit('rideBoundary', deniedReason);
      }
      clearance = 0;
      // The rider can turn away while stationary at a boundary.
      st.v=0; st.push=false;
      if (contacts(free.x,free.z,yaw)) free.yaw=yaw;
      else { nextFront.copy(fp); nextRear.copy(rp); }
    }
    fp.copy(nextFront); rp.copy(nextRear); pf.copy(fp); pr.copy(rp);
    st.delta=-Math.atan(Bike.wheelbase*free.steer*turnRate/Math.max(1.5,st.v));
    st.slope=(fp.y-rp.y)/Math.max(.1,Math.hypot(fp.x-rp.x,fp.z-rp.z));
    st.wheelF+=distance/Bike.R; st.wheelR+=distance/Bike.R; st.dist+=distance;
    drive(dt,distance/Bike.R);
    Path.near(free.x,free.z,look); st.s=look.s;
  }
  // The nearest road to an inland point can be on a different polar bearing.
  // Inspect the complete loop only when returning to it; navigation uses the fast local projection.
  function nearestRoadS(x,z) {
    const a=Path.at(0,{}), b={};
    let best=Infinity, along=0;
    for (let i=1;i<=Path.N;i++) {
      Path.at(i*Path.ds,b);
      const dx=b.x-a.x, dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz));
      const d=(a.x+t*dx-x)**2+(a.z+t*dz-z)**2;
      if (d<best) { best=d; along=(i-1+t)*Path.ds; }
      a.x=b.x; a.z=b.z;
    }
    return mod(along,Path.L);
  }
  function setMode(mode) {
    if (mode === st.mode || (mode !== 'free' && mode !== 'route')) return;
    if (mode === 'free') {
      free.x=(fp.x+rp.x)*.5; free.z=(fp.z+rp.z)*.5;
      free.yaw=st.heading; free.steer=0; nearBoundary=false; clearance=0;
    } else {
      st.s=nearestRoadS(free.x,free.z);
      st.lane=st.laneV=st.laneTarget=0; tracked=false;
      track(1/60); place(1/60); root.updateMatrixWorld(true);
    }
    st.delta=0; st.mode=mode;
    Fx.emit('rideMode',mode);
  }
  function turnAround() {
    setMode('free');
    free.yaw=wrapPi(free.yaw+PI); free.steer=0;
    nextFront.copy(rp); rp.copy(fp); fp.copy(nextFront); pf.copy(fp); pr.copy(rp);
    st.slope=-st.slope; st.delta=0;
    place(1/60); root.updateMatrixWorld(true);
  }
  /** 两轮接地点：前轮走在路线上，后轮沿车身方向被拖行 → 既不打滑也不侧移 */
  function track(dt) {
    Path.at(st.s + Bike.AF.x, f1);
    fp.set(f1.x + f1.nx * st.lane, f1.y + camber(st.lane), f1.z + f1.nz * st.lane);
    const jump = !tracked || Math.hypot(fp.x - pf.x, fp.z - pf.z) > 2.5;
    if (jump) { Path.at(st.s + Bike.AR.x, f0); rp.set(f0.x + f0.nx * st.lane, f0.y + camber(st.lane), f0.z + f0.nz * st.lane); tracked = true; }
    else {
      const dx = fp.x - rp.x, dz = fp.z - rp.z, k = (Bike.wheelbase * Math.cos(st.pitch)) / Math.hypot(dx, dz);
      rp.x = fp.x - dx * k; rp.z = fp.z - dz * k;
      Path.near(rp.x, rp.z, nq); rp.y = nq.y + camber(nq.d);
      const dF = fp.distanceTo(pf), dR = rp.distanceTo(pr);
      st.wheelF += dF / Bike.R; st.wheelR += dR / Bike.R; st.dist += dR;
      drive(dt, dR / Bike.R);
      if (dF > 1e-5) st.delta = clamp(wrapPi(Math.atan2(-(fp.z - pf.z), fp.x - pf.x) - Math.atan2(-(fp.z - rp.z), fp.x - rp.x)), -0.6, 0.6);
    }
    pf.copy(fp); pr.copy(rp);
  }
  /** 传动：踩踏时曲柄与后轮按齿比锁定；滑行时曲柄由棘轮脱开，停到水平位 */
  function drive(dt, dw) {
    const lock = dw / dt / Bike.RATIO;
    if (st.push) {
      st.coast = false;
      if (!st.engaged) { st.omega += 14 * dt; if (st.omega >= lock) st.engaged = true; }
      if (st.engaged) { st.omega = lock; st.theta += dw / Bike.RATIO; } else st.theta += st.omega * dt;
    } else {
      if (!st.coast) { st.coast = true; st.engaged = false; st.rest = Math.ceil((st.theta + st.omega * 0.28) / PI) * PI; }
      const wn = 6.5; st.omega += (wn * wn * (st.rest - st.theta) - 2 * wn * st.omega) * dt; st.theta += st.omega * dt;
    }
  }
  function place(dt) {
    const amp = 0.0045 * clamp(st.v / 4, 0.2, 1.3), bR = (vnoise(st.s * 2.1, 3.3) - 0.5) * amp, bF = (vnoise((st.s + Bike.wheelbase) * 2.1, 3.3) - 0.5) * amp;
    rearP.copy(rp).y += bR; frontP.copy(fp).y += bF;
    X.subVectors(frontP, rearP).normalize();
    st.heading = Math.atan2(-X.z, X.x); st.pitch = Math.asin(X.y);
    const delta = deltaS.step(st.delta, dt), wob = (0.016 / (0.7 + st.v)) * Math.sin(st.dist * 1.35) + 0.0075 * Math.cos(st.theta) * clamp(st.omega / 5) * (0.5 + st.effort);
    st.steer = steerS.step((delta + wob) / Math.sin(70.5 * DEG), dt);
    const kappa = Math.tan(delta) / Bike.wheelbase;                         // 实际转弯曲率
    st.lean = leanS.step(clamp(-Math.atan((st.v * st.v * kappa) / 9.81) * 1.25, -0.42, 0.42), dt);
    const work = clamp((st.power / 3.7) * 1.1) * clamp(st.omega / 3), stand = smooth(0.78, 0.98, st.effort) * smooth(1.5, 3.2, st.omega) * (1 - st.spread);
    st.stand = damp(st.stand, stand, 3, dt);
    st.sway = -Math.cos(st.theta) * (0.006 + 0.03 * work * work + 0.055 * st.stand) * clamp(st.omega / 2.5);
    root.position.copy(rearP).addScaledVector(X, -Bike.AR.x);
    q1.setFromAxisAngle(UP, st.heading); q2.setFromAxisAngle(_va.set(0, 0, 1), st.pitch); root.quaternion.copy(q1).multiply(q2);
    leanG.rotation.x = st.lean + st.sway;
    G.uRider.value.copy(root.position);
  }
  function pose(dt, t) {
    const th = st.theta, cad = clamp(st.omega / 7, 0, 1.3), work = clamp(st.power / 3.2), T = PEL.torso, H = PEL.head;
    const moving = clamp(st.omega / 1.6);
    // 躯干：两倍踏频起伏，一倍踏频侧摆与扭转（下踏侧髋下沉）
    const fwd = fwdS.step(clamp(st.effort * 0.75 + (st.v - 3) * 0.06 + st.slope * 2.2 + st.stand * 0.5) * (1 - st.spread * 0.6), dt);
    const bob = (-0.0055 * Math.cos(2 * th + 0.5) * (0.6 + 0.9 * work)) * moving - 0.002 * moving;
    const roll = (2.1 + 2.2 * work + 2.2 * st.stand) * DEG * Math.sin(th) * moving - st.sway * 0.72;
    const yaw = (1.4 + 1.3 * work) * DEG * Math.cos(th) * moving;
    const surge = 0.0045 * Math.sin(2 * th) * moving * (0.5 + work);
    const pitch = PEL.pitch0 - fwd * 9.5 * DEG - st.spread * 5 * DEG + Math.sin(2 * th + 0.9) * 0.9 * DEG * moving * (0.4 + work) - st.brake * 2 * DEG;
    T.p.copy(PEL.P0); T.p.x += surge + 0.05 * st.stand + fwd * 0.012; T.p.y += bob + 0.034 * st.stand + fwd * 0.004; T.p.z += 0.0075 * Math.sin(th) * moving * (0.6 + work);
    q1.setFromAxisAngle(UP, yaw); q2.setFromAxisAngle(_va.set(1, 0, 0), roll); q3.setFromAxisAngle(_va.set(0, 0, 1), pitch);
    T.q.copy(q1).multiply(q2).multiply(q3); setFrame(T);
    Body.breathe.v = 0.014 * Math.sin(t * (1.6 + 2.4 * work)) * (1 + work);

    // 头：先算“无抖动”的颈根，再加姿态 → 天然的视觉稳定
    const pn = PEL.pitch0 - fwd * 9.5 * DEG - st.spread * 5 * DEG;
    hp.set(PEL.P0.x + Math.cos(pn) * 0.28 + 0.05 * st.stand, PEL.P0.y + Math.sin(pn) * 0.28 + 0.034 * st.stand, 0);
    const hx = 0.094 + fwd * 0.085 + st.spread * 0.06, hy = 0.425 - fwd * 0.062 - st.spread * 0.03;
    // 视线：看弯、随机张望、偶尔看镜头；有目标（鱼）时锁定目标
    Path.at(st.s + 3 + st.v * 1.1, fa);
    let ly = st.mode === 'free' ? -free.steer*.42 : clamp(wrapPi(fa.heading - st.heading) * 0.75, -0.5, 0.5), lp = 0;
    if (t > glance.next) { glance.until = t + 0.9 + R() * 1.6; glance.next = glance.until + 2.5 + R() * 5; glance.cam = R() < 0.45; glance.yaw = (R() < 0.5 ? -1 : 1) * (0.35 + R() * 0.65); glance.pitch = (R() - 0.4) * 0.3; }
    let target = st.look;
    if (!target && t < glance.until) { if (glance.cam) target = camera.position; else { ly += glance.yaw; lp += glance.pitch; } }
    if (target) {
      camL.copy(target); leanG.worldToLocal(camL); camL.x -= hp.x + hx; camL.y -= hp.y + hy;
      const ty = Math.atan2(-camL.z, camL.x), tp = Math.atan2(camL.y, Math.hypot(camL.x, camL.z));
      if (Math.abs(ty) < 2.1 || st.look) { ly = clamp(ty, -1.25, 1.25); lp = clamp(tp, -0.6, 0.75); }
    }
    ly = yawS.step(ly, dt); lp = pitS.step(lp + (st.swallow > 0 ? 0.42 * bump(st.swallow, 0.35, 0.28) : 0), dt);
    st.lookYaw = ly; st.lookPitch = lp;
    const nod = headY.step(bob * 0.35, dt);
    H.p.set(hp.x + hx - Math.abs(ly) * 0.035, hp.y + hy + nod + lp * 0.05, -Math.sin(ly) * 0.07);
    H.p.z += -(st.lean + st.sway) * 0.16;                                    // 弯中头往直立一侧找平衡
    const base = (-7 - fwd * 4) * DEG;
    q1.setFromAxisAngle(UP, ly); q2.setFromAxisAngle(_va.set(0, 0, 1), lp + base - st.pitch * 0.8); q3.setFromAxisAngle(_va.set(1, 0, 0), -(st.lean + st.sway) * 0.86);
    H.q.copy(q3).multiply(q1).multiply(q2); setFrame(H);

    // 眨眼
    if (t > blink.next) { blink.t = 0; blink.next = t + 1.8 + R() * 3.6; }
    if (blink.t >= 0) { blink.t += dt; Head.st.blink = Math.sin(clamp(blink.t / 0.17) * PI); if (blink.t > 0.17) { blink.t = -1; Head.st.blink = 0; } }
    Head.st.lidRest = damp(Head.st.lidRest, st.excited > 0.2 ? 0.02 : st.spread > 0.6 ? 0.4 : 0.06 + 0.12 * work, 6, dt);
    const pant = work > 0.55 ? 0.035 + 0.03 * Math.sin(t * 8.5) : 0.012;
    Head.st.jaw = damp(Head.st.jaw, Math.max(pant, st.jawT), st.jawT > 0.1 ? 16 : 9, dt);
    Head.st.fill = damp(Head.st.fill, st.fill, st.fill > Head.st.fill ? 14 : 4, dt);
    Body.neck.bulge = st.swallow > 0 ? lerp(1.0, 0.1, clamp((st.swallow - 0.25) / 0.75)) : -1; Body.neck.bulgeAmp = st.swallow > 0 ? 0.34 * smooth(0.15, 0.35, st.swallow) * smooth(1.05, 0.8, st.swallow) : 0;
    st.ruffle = damp(st.ruffle, st.ruffleT, 7, dt); st.excited = Math.max(0, st.excited - dt * 0.6);

    S.speed = st.v; S.accel = st.a; S.headAccY = (3.2 * Math.sin(2 * th) * cad * cad * (0.5 + work) + (vnoise(st.s * 5.2, 9) - 0.5) * 5 * clamp(st.v / 5)) ; S.headAccZ = 2.6 * Math.cos(th) * cad * cad + st.lean * 4;
    // 世界风转到车架坐标
    const wx = G.uWind.value.x, wz = G.uWind.value.y, c = Math.cos(st.heading), s = Math.sin(st.heading);
    S.windB.set(wx * c - wz * s, 0, wx * s + wz * c); S.windZ = 0;

    // 展翅
    st.spread = clamp(st.spread + Math.sign(st.spreadT - st.spread) * Math.min(Math.abs(st.spreadT - st.spread), dt * 1.35));
    st.flapAmp = damp(st.flapAmp, st.spread > 0.75 ? st.flapWant || 0 : 0, 3, dt);
    st.flap += dt * lerp(1.6, 8.5, st.flapAmp);
    Wings.st.flapAmp = st.flapAmp * 0.8 + 0.12 * st.spread;

    Bike.update({ theta: th, wheelR: st.wheelR, wheelF: st.wheelF, steer: st.steer, speed: st.v, ankle: [Legs.footPitch(-th), Legs.footPitch(-th + PI)], sag: 0.004 + (st.coast ? 0.004 : 0) + 0.0012 * Math.sin(t * 31) * cad });
    Body.update();
    const wind = clamp(0.25 + st.v * 0.12);
    Plumage.update(t, wind, st.ruffle);
    Legs.update(th, t, wind);
    Wings.update(t, st.spread, st.flap, wind);
    TailCrest.update(t, 0.14 * Math.sin(th) * moving + 0.1 * st.lean + st.ruffle * 0.3 * Math.sin(t * 26), clamp(st.spread * 0.9 + st.brake * 0.6 + st.ruffle * 0.5), wind, st.ruffle);
    Head.update(dt, t, S);
    Scarf.update(dt, t, S);
    plume.commit(); quill.commit();
  }
  function update(dt) {
    st.t += dt;
    const n = Math.max(1, Math.ceil(dt / 0.02));
    for (let i = 0; i < n; i++) {
      const h=dt/n;
      physics(h);
      if (st.mode === 'free') trackFree(h); else track(h);
    }
    place(dt); pose(dt, st.t);
  }
  /** 首帧前：排布体羽需要一次基准姿态 */
  function init() {
    PEL.torso.p.copy(PEL.P0); PEL.torso.q.setFromAxisAngle(_va.set(0, 0, 1), PEL.pitch0); setFrame(PEL.torso);
    PEL.head.p.set(0.176, 1.66, 0); PEL.head.q.setFromAxisAngle(_va.set(0, 0, 1), -7 * DEG); setFrame(PEL.head);
    for (let i = 0; i < 12; i++) Body.update();
    Plumage.layout(); Plumage.bake(); indexSolids();
    track(0.016); place(0.016); root.updateMatrixWorld(true);
    // 动态网格给出保守包围球以参与剔除；鹈鹕与车只进近级阴影
    for (const g of [PEL.root, Bike.root]) g.traverse(o => {
      if (!o.isMesh) return;
      o.userData.nearShadow = true;
      if (o.frustumCulled) return;
      const s = new THREE.Sphere(V(0, 1, 0), 3.4); o.frustumCulled = true;
      if (o.isInstancedMesh) o.boundingSphere = s; else o.geometry.boundingSphere = s;
    });
  }
  return { st, root, leanG, update, init, S, setMode, turnAround };
})();
