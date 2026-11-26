const Act = (() => {
  const st = Rider.st;
  const PAINTS = [['#c4281f', '朱红'], ['#12716f', '海松绿'], ['#e0a526', '油菜黄'], ['#24508f', '群青'], ['#e9e2d2', '象牙白'], ['#d56a86', '珊瑚粉'], ['#2c2f36', '石墨黑']];
  let paintI = 0; const paintGoal = C(PAINTS[0][0]);
  const A = {
    bell() { Bike.ringBell(); Fx.emit('bell'); st.excited = Math.max(st.excited, 0.4); },
    feed() { Fx.feed(); },
    honk() {
      if (st.honkT > 0) return;
      st.honkT = 0.0001; st.ruffleT = 1; st.excited = 1; Fx.shed(6); Fx.emit('honk');
    },
    spread(on) { const v = on ?? st.spreadT < 0.5; st.spreadT = v ? 1 : 0; st.flapWant = v ? 1 : 0; st.flapTimer = 2.6; Fx.emit('spread', v); },
    paint() { paintI = (paintI + 1) % PAINTS.length; paintGoal.set(PAINTS[paintI][0]); Fx.emit('paint', PAINTS[paintI][1]); },
    slow(on) { A.slowmo = on ?? !A.slowmo; Fx.emit('slow', A.slowmo); },
    pause(on) { A.paused = on ?? !A.paused; Fx.emit('pause', A.paused); },
    lane(d) { st.laneTarget = clamp(st.laneTarget+d,-ROAD.half+.32,ROAD.half-.32); },
    slowmo: false, paused: false,
    update(dt) {
      Bike.M.paint.color.lerp(paintGoal, 1 - Math.exp(-dt * 5));
      if (st.honkT > 0) { st.honkT += dt; const u = st.honkT; st.jawT = 0.5 * (bump(u, 0.12, 0.08) + 0.9 * bump(u, 0.42, 0.1)); if (u > 0.62) st.ruffleT = 0; if (u > 0.85) { st.honkT = 0; st.jawT = 0; } }
      if (st.flapTimer > 0) { st.flapTimer -= dt; if (st.flapTimer <= 0) st.flapWant = 0; } // 先扑几下再滑翔
      if (st.spreadT > 0.5 && st.flapTimer <= 0 && Math.sin(st.t * 0.9) > 0.93) { st.flapWant = 0.8; st.flapTimer = 0.9; }
    },
  };
  return A;
})();

const RideControl = (() => {
  const st=Rider.st, sources=new Map();
  let pulse=0, pulseTime=0, drivePulse=0, driveTime=0;
  let keyboardTap = false;
  function axis(source,turn,drive) {
    if (!Number.isFinite(turn) || !Number.isFinite(drive)) { sources.delete(source); return; }
    if (!turn && !drive) { sources.delete(source); return; }
    sources.set(source,{turn:clamp(turn,-1,1),drive:clamp(drive,-1,1)});
  }
  function release(source) { sources.delete(source); }
  function clear() { sources.clear(); pulse=pulseTime=drivePulse=driveTime=0; st.inputTurn=st.inputDrive=st.brake=0; }
  function tapTurn(d) {
    if (!d) { pulse=pulseTime=0; return; }
    if (st.mode==='route') Act.lane(d*.25);
    else { pulse=d; pulseTime=.17; keyboardTap=true; }
  }
  function effort(v) {
    st.effort=clamp(v); if (st.effort>0) st.parked=false;
    Fx.emit('effort',st.effort);
  }
  function action(name) {
    switch(name) {
      case 'left': case 'right': {
        const d=name==='left' ? -1 : 1;
        if (st.mode==='route') Act.lane(d*.66);
        else { pulse=d; pulseTime=.45; keyboardTap=false; }
        break;
      }
      case 'faster': effort(st.effort+.25); drivePulse=.65; driveTime=.55; break;
      case 'slower': effort(st.effort-.25); drivePulse=-.40; driveTime=.48; break;
      case 'brake': Fx.emit('explicitBrake'); driveTime=0; effort(0); st.parked=true; st.brake=1; break;
      case 'ride': effort(Math.max(.55,st.effort)); if (Act.paused) Act.pause(false); break;
      case 'center': pulse=pulseTime=0; st.laneTarget=0; break;
      case 'turnaround': pulse=pulseTime=0; Rider.turnAround(); break;
      default: return false;
    }
    return true;
  }
  function update(dt) {
    const keyboard=sources.get('keyboard'), touch=sources.get('touch');
    let turn=0, drive=0;
    for (const input of sources.values()) {
      if (Math.abs(input.turn)>Math.abs(turn)) turn=input.turn;
      if (Math.abs(input.drive)>Math.abs(drive)) drive=input.drive;
    }
    // A held physical control overrides the same camera-driven axis independently.
    turn=keyboard?.turn || touch?.turn || turn; drive=keyboard?.drive || touch?.drive || drive;
    // A quick press should turn equally whether it straddles a render frame or not.
    if (turn && !(keyboardTap && keyboard?.turn === pulse && turn === pulse)) pulseTime=0;
    st.inputTurn=turn || pulse*Math.min(1,pulseTime/Math.max(dt,1e-6));
    pulseTime=Math.max(0,pulseTime-dt);
    if (drive) effort(st.effort+dt*drive*(drive>0 ? 1.15 : 1.65));
    if (drive) driveTime=0;
    st.inputDrive=drive || (driveTime>0 ? drivePulse : 0);
    driveTime=Math.max(0,driveTime-dt);
    st.brake=damp(st.brake,st.parked ? 1 : Math.max(0,-st.inputDrive),22,dt);
  }
  addEventListener('blur',clear);
  sceneActivity.addEventListener('change', () => { if (!sceneAvailable()) clear(); });
  Fx.on('pause',clear);
  Fx.on('rideMode', () => { pulseTime = 0; });
  return {setMode:Rider.setMode, get mode(){return st.mode;}, action, axis, release, clear, update, effort, tapTurn};
})();

const Input = (() => {
  const el = renderer.domElement, ptr = new Map(), keys = new Set();
  const ray = new THREE.Ray(), L = new THREE.Ray(), v1 = V(), v2 = V(), v3 = V(), inv = new Matrix4();
  const hoverPoint = { x: 0, y: 0 };
  let hover = null, ownsWings = false;
  const ready = () => sceneAvailable() && document.body.classList.contains('ready');
  el.style.touchAction = 'none';
  const sphere = (c, r) => { v1.subVectors(c, L.origin); const b = v1.dot(L.direction), d = v1.lengthSq() - b * b; return d < r * r && b > 0 ? b - Math.sqrt(r * r - d) : Infinity; };
  const capsule = (a, b, r) => { const p = v2, s = L.distanceSqToSegment(a, b, p, v3); return s < r * r ? L.origin.distanceTo(p) - r * 0.5 : Infinity; };
  /** 解析拾取：返回 {id, d, point} */
  function pick(x, y) {
    const w = innerWidth, h = innerHeight;
    ray.origin.copy(camera.position); ray.direction.set((x / w) * 2 - 1, -(y / h) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    inv.copy(Rider.leanG.matrixWorld).invert(); L.copy(ray).applyMatrix4(inv);
    const T = PEL.torso, H = PEL.head, hits = [], add = (id, d) => { if (d < Infinity) hits.push({ id, d }); };
    const a = V(), b = V();
    add('pelican', capsule(a.copy(T.p).addScaledVector(T.x, -0.24), b.copy(T.p).addScaledVector(T.x, 0.16), 0.2));
    add('pelican', capsule(a.copy(T.p).addScaledVector(T.x, 0.26), b.copy(H.p), 0.085)); add('pelican', sphere(H.p, 0.1));
    add('pelican', capsule(a.copy(H.p).addScaledVector(H.x, 0.08), b.copy(H.p).addScaledVector(H.x, 0.54).addScaledVector(H.y, -0.03), 0.06));
    const bell = Bike.bellG.getWorldPosition(V()).applyMatrix4(inv), bk = Bike.basket.getWorldPosition(V()).applyMatrix4(inv); bk.y += 0.12;
    add('bell', sphere(bell, 0.062)); add('basket', sphere(bk, 0.175));
    for (const ax of [Bike.AR, Bike.AF]) { const t = -(L.origin.z) / L.direction.z; if (t > 0) { v1.copy(L.origin).addScaledVector(L.direction, t).sub(ax); const r = Math.hypot(v1.x, v1.y); if (r < 0.34 && r > 0.2) add('bike', t); } }
    for (const [p, q] of [[V(0, 0.285, 0), V(0.42, 0.72, 0)], [V(0, 0.285, 0), V(-0.15, 0.75, 0)], [V(-0.15, 0.75, 0), V(0.4, 0.8, 0)], [V(0.43, 0.7, 0), V(0.6, 0.32, 0)], [V(0, 0.285, 0), V(-0.43, 0.32, 0)], [V(-0.15, 0.74, 0), V(-0.43, 0.32, 0)]]) add('bike', capsule(p, q, 0.045));
    hits.sort((m, n) => m.d - n.d);
    if (hits.length) return hits[0];
    if (ray.direction.y < -0.002) { const t = -camera.position.y / ray.direction.y, x2 = camera.position.x + ray.direction.x * t, z2 = camera.position.z + ray.direction.z * t; if (t < 260 && Terrain.groundY(x2, z2) < -0.4) return { id: 'sea', d: t, point: V(x2, 0, z2) }; }
    return null;
  }
  const LABEL = { pelican: '逗一逗鹈鹕', bell: '按铃', basket: '抛一条小鱼', bike: '换个车漆', sea: '唤一条鱼跃出海面' };
  function click(x, y) {
    const h = pick(x, y); if (!h) return;
    if (h.id === 'pelican') Act.honk(); else if (h.id === 'bell') Act.bell(); else if (h.id === 'basket') Act.feed(); else if (h.id === 'bike') Act.paint(); else if (h.id === 'sea') Fx.leap(h.point.x, h.point.z, h.d > 60 ? 1.6 : 1);
  }
  const cursor = id => { el.style.cursor = ptr.size ? 'grabbing' : id ? 'pointer' : 'grab'; };
  el.addEventListener('pointerdown', e => {
    if (!ready() || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2)) return;
    const p = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
      down: performance.now(), button: e.button, tap: ptr.size === 0 && e.button === 0, dragged: false };
    ptr.set(e.pointerId, p);
    if (ptr.size > 1) for (const active of ptr.values()) { active.tap = false; active.dragged = true; }
    el.setPointerCapture(e.pointerId);
    hover = null; Cam.st.drag = true; cursor(null); Fx.emit('grab');
  });
  el.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId);
    if (!p) {
      hoverPoint.x = e.clientX; hoverPoint.y = e.clientY;
      hover = e.pointerType === 'mouse' && !ptr.size ? hoverPoint : null;
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    const prevX = p.x, prevY = p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptr.size === 2) {
      const other = [...ptr.values()].find(q => q !== p);
      const before = Math.hypot(prevX - other.x, prevY - other.y);
      const after = Math.hypot(p.x - other.x, p.y - other.y);
      if (before >= 4 && after >= 4) Cam.zoom(before / after);
      if (dx || dy) Cam.pan(dx * 0.5, dy * 0.5);
    } else if (ptr.size === 1) {
      const fromX = p.x - p.startX, fromY = p.y - p.startY;
      if (!p.dragged && Math.hypot(fromX, fromY) <= 6) return;
      const move = p.button === 2 || e.shiftKey ? Cam.pan : Cam.orbit;
      move(p.dragged ? dx : fromX, p.dragged ? dy : fromY);
      p.tap = false; p.dragged = true;
    }
  });
  function releasePointer(e) {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    ptr.delete(e.pointerId);
    Cam.st.drag = ptr.size > 0; cursor(null);
    if (e.type === 'pointerup' && p.tap && !ptr.size && performance.now() - p.down < 420 &&
        Math.hypot(e.clientX - p.startX, e.clientY - p.startY) <= 6) click(e.clientX, e.clientY);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, releasePointer);
  el.addEventListener('pointerleave', () => { hover = null; });
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('wheel', e => {
    if (!ready()) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    Cam.zoom(Math.exp(clamp(e.deltaY * unit, -120, 120) * 0.0016));
  }, { passive: false });
  const camKeys = Object.keys(Cam.PRESET);
  const moves = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  const actions = {
    KeyB: Act.bell, KeyF: Act.feed, KeyG: Act.honk, KeyV: Act.paint, KeyT: Act.slow, KeyP: Act.pause,
    KeyR: () => RideControl.setMode('route'), KeyU: () => RideControl.action('turnaround'), KeyX: () => RideControl.action('brake'),
    KeyQ: () => Fx.emit('quality'), KeyH: () => Fx.emit('toggleUI'), KeyM: () => Fx.emit('toggleSound'),
    KeyC: () => Cam.set(camKeys[(camKeys.indexOf(Cam.st.mode) + 1) % camKeys.length])
  };
  function releaseKeys() {
    keys.clear(); RideControl.release('keyboard');
    if (ownsWings) { ownsWings = false; Act.spread(false); }
    Rider.st.brake = 0;
  }
  function resetInput() {
    releaseKeys();
    const ids = [...ptr.keys()]; ptr.clear();
    for (const id of ids) if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    hover = null; Cam.st.drag = false; cursor(null); Fx.emit('hover', null);
  }
  addEventListener('keydown', e => {
    if (!ready() || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target, k = e.code;
    if (target?.isContentEditable || target?.closest?.('textarea,select,dialog[open],[role="dialog"]') ||
        (target?.tagName === 'INPUT' && target.type !== 'range')) return;
    if (target?.type === 'range' && /^(Arrow|Home|End|Page|Space)/.test(k)) return;
    if (k === 'Space' && target?.closest?.('button,a[href],summary,[role="button"]')) return;
    if (e.shiftKey && k.startsWith('Arrow')) {
      e.preventDefault();
      Cam.orbit(k === 'ArrowLeft' ? -14 : k === 'ArrowRight' ? 14 : 0,
        k === 'ArrowUp' ? 12 : k === 'ArrowDown' ? -12 : 0);
      return;
    }
    if (['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(k)) {
      e.preventDefault(); Cam.zoom(k === 'Equal' || k === 'NumpadAdd' ? 0.92 : 1 / 0.92); return;
    }
    const digit = /^Digit[1-8]$/.test(k);
    if (!moves.has(k) && !actions[k] && k !== 'Space' && !digit) return;
    e.preventDefault();
    if (e.repeat || keys.has(k)) return;
    keys.add(k);
    if (k === 'Space') {
      ownsWings = Rider.st.spreadT < 0.5;
      if (ownsWings) Act.spread(true);
    } else if (actions[k]) actions[k]();
    else if (digit) Cam.set(camKeys[Number(k[5]) - 1]);
    else if (moves.has(k)) {
      const turn = readKeyboard();
      if (k==='KeyA' || k==='ArrowLeft' || k==='KeyD' || k==='ArrowRight') RideControl.tapTurn(turn);
    }
  });
  addEventListener('keyup', e => {
    if (keys.delete(e.code)) {
      if (e.code==='Space' && ownsWings) { ownsWings=false; Act.spread(false); }
      if (moves.has(e.code)) readKeyboard();
    }
  });
  addEventListener('blur', resetInput);
  sceneActivity.addEventListener('change', () => { if (!sceneAvailable()) resetInput(); });
  function readKeyboard() {
    const held=(a,b) => Number(keys.has(a)||keys.has(b));
    const turn = held('KeyD','ArrowRight') - held('KeyA','ArrowLeft');
    RideControl.axis('keyboard',turn,held('KeyW','ArrowUp')-held('KeyS','ArrowDown'));
    return turn;
  }
  let hT = 0;
  function update(dt) {
    if (!Act.paused) RideControl.update(dt);
    hT += dt;
    if (hT > 0.09) { hT = 0; const h = hover && !Cam.st.drag ? pick(hover.x, hover.y) : null, id = h ? h.id : null; cursor(id); Fx.emit('hover', id ? { text: LABEL[id], x: hover.x, y: hover.y } : null); }

  }
  return { update, pick, click, keys };
})();
