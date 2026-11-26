// Static road furniture contributes collision circles in world metres.
const rideFixtures = [];
const Props = (() => {
  const R = rng(5150), anim = [];
  const solid = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), {
    see: true,
    decl: 'varying vec3 vWP;', vsEnd: 'vWP=(modelMatrix*vec4(transformed,1.)).xyz;',
    fsColor: 'diffuseColor.rgb*=.88+.2*fbm3(vWP.xz*1.3+vWP.y*1.9);',
  });
  const glow = new THREE.MeshStandardMaterial({ color: '#54707e', emissive: '#ffc67a', emissiveIntensity: 0, roughness: 0.15, metalness: 0.2 });
  const bulb = patch(new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffcf8a', emissiveIntensity: 0.05, roughness: 0.4 }), { see: true });
  const put = (geos, mat, cast = true) => { const m = new Mesh(merge(geos.flat(3)), mat); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  const box = (w, h, d, x, y, z, col, r = 0.03) => paint((Math.min(w, h, d) > 0.35 ? roundBox(w, h, d, r, 2) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z), C(col));
  const frame = (deg, d, out = V()) => { const f = Path.at(Path.sAtDeg(deg), {}); out.set(f.x + f.nx * d, 0, f.z + f.nz * d); out.y = Terrain.groundY(out.x, out.z); out.f = f; return out; };
  const spotsC = [];

  /* —— 白屋小村 —— */
  function houses() {
    const list = [ // 角度, 横距, 宽, 高, 深, 屋顶, 门窗色
      [62, 15, 4.6, 3.1, 4.2, 'gable', '#2f6fa8'], [72, 22, 4.2, 3.4, 3.8, 'flat', '#2f6fa8'], [80, 13.5, 5.2, 3, 4.4, 'gable', '#3f8f7a'],
      [90, 20.5, 4.4, 4.6, 4, 'flat', '#2f6fa8'], [99, 13, 4.2, 3, 4.6, 'gable', '#c0563a'], [108, 21, 5, 3.3, 4.2, 'dome', '#2f6fa8'], [292, 15.5, 4.8, 3, 4.2, 'gable', '#3f8f7a'],
    ];
    const pads = list.map(([deg, d, w, , dd]) => Terrain.addPad(deg, d, Math.max(w, dd) * 0.75, 0.05));
    return () => {
      const walls = [], panes = [];
      list.forEach(([deg, , w, h, d, roof, accent], i) => {
        const p = pads[i], f = Path.at(Path.sAtDeg(deg), {}), yaw = Math.atan2(-f.nx, -f.nz) + (R() - 0.5) * 0.5; // 正面朝路
        const g = [], wh = R() < 0.5 ? '#f3ece0' : '#efe4d2', local = new Matrix4().makeRotationY(yaw).setPosition(p.x, p.y, p.z), gl = [];
        g.push(box(w, h + 0.8, d, 0, h / 2 - 0.4, 0, wh, 0.07), box(w + 0.3, 0.4, d + 0.3, 0, 0.05, 0, '#c9bda8', 0.05));
        if (roof === 'gable') {
          const rh = 1.35, ov = 0.28, n = 9, tile = C('#b5573a'), t2 = C('#cf7a52');
          for (const s of [1, -1]) for (let k = 0; k < n; k++) for (let q = 0; q < Math.round(w / 0.32); q++) { // 筒瓦
            const t0 = k / n, t1 = (k + 1.25) / n, y0 = h + rh * (1 - t0) + 0.06, y1 = h + rh * (1 - Math.min(t1, 1.04)), z0 = s * (d / 2 + ov) * t0, z1 = s * (d / 2 + ov) * Math.min(t1, 1.04), x = -w / 2 - 0.1 + (q + 0.5) * ((w + 0.2) / Math.round(w / 0.32));
            g.push(paint(rod(V(x, y0, z0), V(x, y1, z1), 0.155, 0.175, 5, false), tile.clone().lerp(t2, R())));
          }
          g.push(paint(rod(V(-w / 2 - 0.2, h + rh + 0.1, 0), V(w / 2 + 0.2, h + rh + 0.1, 0), 0.16, 0.16, 8), tile));
          for (const s of [1, -1]) g.push(paint(rawGeo([s * (w / 2 + 0.012), h - 0.42, -d / 2 + 0.03, s * (w / 2 + 0.012), h - 0.42, d / 2 - 0.03, s * (w / 2 + 0.012), h - 0.04, d / 2 - 0.03, s * (w / 2 + 0.012), h + rh, 0, s * (w / 2 + 0.012), h - 0.04, -d / 2 + 0.03], s > 0 ? [0, 2, 1, 0, 3, 2, 0, 4, 3] : [0, 1, 2, 0, 2, 3, 0, 3, 4]), C(wh)));
          g.push(box(0.55, 1.1, 0.55, w * 0.28, h + rh * 0.85, -d * 0.18, wh, 0.04), box(0.68, 0.12, 0.68, w * 0.28, h + rh * 0.85 + 0.58, -d * 0.18, '#b5573a', 0.03));
        } else {
          g.push(box(w + 0.12, 0.3, d + 0.12, 0, h + 0.1, 0, wh, 0.06), box(w - 0.4, 0.24, d - 0.4, 0, h + 0.18, 0, '#d8cbb6', 0.04));
          if (roof === 'dome') { g.push(paint(new THREE.CylinderGeometry(1.35, 1.4, 0.6, 28).translate(0, h + 0.4, 0), C(wh)), paint(new THREE.SphereGeometry(1.32, 30, 16, 0, TAU, 0, PI / 2).translate(0, h + 0.68, 0), C('#2f6fb0')), paint(rod(V(0, h + 1.95, 0), V(0, h + 2.5, 0), 0.05, 0.03, 8), C('#e8dcc0'))); }
          else g.push(box(1.5, 1.5, 1.4, -w * 0.2, h + 0.8, -d * 0.2, wh, 0.06));
        }
        const win = (x, y, z, ry, ww = 0.8, hh = 1.05) => {
          const m = new Matrix4().makeRotationY(ry).setPosition(x, y, z), add = q => g.push(q.applyMatrix4(m));
          gl.push(new THREE.PlaneGeometry(ww, hh).translate(0, 0, 0.035).applyMatrix4(m));
          add(box(ww + 0.16, 0.09, 0.1, 0, hh / 2 + 0.05, 0.04, '#e6dac6', 0.02)); add(box(ww + 0.26, 0.1, 0.2, 0, -hh / 2 - 0.05, 0.08, '#e6dac6', 0.02));
          add(box(0.05, hh, 0.06, 0, 0, 0.05, '#f5efe4', 0.01)); add(box(ww, 0.05, 0.06, 0, 0, 0.05, '#f5efe4', 0.01));
          for (const s of [-1, 1]) for (let k = 0; k < 6; k++) add(box(ww * 0.42, hh / 6 * 0.8, 0.05, s * (ww / 2 + ww * 0.24), -hh / 2 + (k + 0.5) * hh / 6, 0.05, accent, 0.01));
        };
        win(-w * 0.28, 1.55, d / 2, 0); win(w * 0.3, 1.55, d / 2, 0); win(w / 2, 1.6, 0, PI / 2); win(-w / 2, 1.6, -0.3, -PI / 2);
        if (h > 4) { win(-w * 0.22, 3.5, d / 2, 0, 0.7, 0.9); win(w * 0.22, 3.5, d / 2, 0, 0.7, 0.9); }
        g.push(box(0.95, 2.05, 0.1, 0, 0.98, d / 2 + 0.03, accent, 0.03), box(1.15, 0.12, 0.2, 0, 2.08, d / 2 + 0.06, '#e6dac6', 0.02), box(1.5, 0.16, 0.8, 0, 0.0, d / 2 + 0.4, '#cbbfa9', 0.03), paint(new THREE.SphereGeometry(0.04, 8, 6).translate(0.34, 1, d / 2 + 0.1), C('#d9b45a')));
        for (const x of [-0.85, 0.85]) g.push(paint(new THREE.CylinderGeometry(0.2, 0.14, 0.36, 12).translate(x, 0.2, d / 2 + 0.55), C('#b5573a')), paint(new THREE.IcosahedronGeometry(0.28, 1).translate(x, 0.52, d / 2 + 0.55), C('#56803a')), paint(new THREE.IcosahedronGeometry(0.12, 0).translate(x + 0.1, 0.7, d / 2 + 0.6), C('#d8436b')));
        g.forEach(q => q.applyMatrix4(local)); gl.forEach(q => q.applyMatrix4(local));
        walls.push(g); panes.push(gl);
        for (const s of [1, -1]) if (R() < 0.75) spotsC.push(V(w * 0.8 * s + (R() - 0.5), 0, -d * 0.45).applyMatrix4(local).setY(p.y));
        const roofHeight = roof === 'dome' ? 2.5 : roof === 'gable' ? 1.8 : 1.55;
        Flora.blocked.push({ x:p.x, z:p.z, r:Math.max(w,d)*.8, building:true, top:p.y+h+roofHeight });
      });
      put(walls, solid); put(panes, glow, false);
    };
  }
  /* —— 灯塔 —— */
  let beams = null, lampRoom = null;
  function lighthouse() {
    const pad = Terrain.addPad(166, -15.5, 5.5, 0.35);
    return () => {
      const { x, y, z } = pad, H = 12.5, g = [];
      const prof = t => lerp(1.75, 1.08, Math.pow(t, 0.85));
      const tower = new THREE.LatheGeometry([...Array(41)].map((_, i) => new Vector2(prof(i / 40), (i / 40) * H)), 40);
      const red = C('#c23a2c'), wh = C('#f2eade');
      paint(tower, (a, b) => (Math.floor((b / H) * 5) % 2 ? red : wh));
      g.push(tower.translate(x, y, z), paint(new THREE.CylinderGeometry(2.2, 2.4, 0.9, 40).translate(x, y - 0.1, z), C('#b9ab95')));
      g.push(paint(new THREE.CylinderGeometry(1.75, 1.5, 0.28, 40).translate(x, y + H + 0.1, z), C('#2d3238')));
      for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU; g.push(paint(rod(V(x + Math.cos(a) * 1.66, y + H + 0.2, z + Math.sin(a) * 1.66), V(x + Math.cos(a) * 1.66, y + H + 1.0, z + Math.sin(a) * 1.66), 0.022, 0.022, 5), C('#2d3238'))); }
      for (const h of [0.62, 1.0]) g.push(paint(new THREE.TorusGeometry(1.66, 0.03, 6, 48).rotateX(PI / 2).translate(x, y + H + h, z), C('#2d3238')));
      g.push(paint(new THREE.CylinderGeometry(1.2, 1.2, 0.14, 30).translate(x, y + H + 2.25, z), C('#2d3238')), paint(new THREE.SphereGeometry(1.18, 30, 12, 0, TAU, 0, PI / 2).scale(1, 0.75, 1).translate(x, y + H + 2.3, z), red), paint(rod(V(x, y + H + 3.1, z), V(x, y + H + 3.9, z), 0.05, 0.03, 6), C('#2d3238')));
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; g.push(paint(rod(V(x + Math.cos(a) * 1.02, y + H + 0.2, z + Math.sin(a) * 1.02), V(x + Math.cos(a) * 1.02, y + H + 2.25, z + Math.sin(a) * 1.02), 0.03, 0.03, 5), C('#2d3238'))); }
      g.push(box(1.05, 2.1, 0.4, x - 0.2, y + 1.0, z + 1.72, '#2f6fa8', 0.04));
      for (const [h, a] of [[4, 0.4], [7, 2.4], [9.6, 4.2]]) { const r = prof(h / H) - 0.02; g.push(paint(roundBox(0.5, 0.75, 0.14, 0.04, 2).rotateY(-a + PI / 2).translate(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r), C('#31424e'))); }
      // 看守小屋
      const hx = x - 4.4, hz = z + 1.5; g.push(box(3.6, 2.7, 3.2, hx, y + 1.0, hz, '#f2eade', 0.06), paint(new THREE.ConeGeometry(2.9, 1.3, 4).rotateY(PI / 4).scale(1.0, 1, 0.9).translate(hx, y + 3.0, hz), C('#b5573a')), box(0.8, 1.9, 0.1, hx + 1.82, y + 0.85, hz, '#2f6fa8', 0.02));
      put(g, solid);
      lampRoom = new Mesh(new THREE.CylinderGeometry(0.98, 0.98, 2, 30, 1, true).translate(x, y + H + 1.25, z), new THREE.MeshStandardMaterial({ color: '#cfe6ee', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide })); scene.add(lampRoom);
      const core = new Mesh(new THREE.SphereGeometry(0.42, 16, 12), bulb); core.position.set(x, y + H + 1.25, z); scene.add(core);
      const beamMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec3 vP; varying vec3 vN2; varying vec3 vV; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vN2=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: 'varying vec3 vP; varying vec3 vN2; varying vec3 vV; uniform float uK; void main(){ float d=vP.x/70.; float e=pow(min(abs(dot(normalize(vN2),normalize(vV))),1.),2.2); gl_FragColor=vec4(vec3(1.,.88,.62)*uK*e*pow(clamp(1.-d,0.,1.),2.2)*.5,1.); }',
      });
      beams = new Group(); beams.position.set(x, y + H + 1.25, z);
      for (const s of [0, PI]) { const b = new Mesh(new THREE.CylinderGeometry(5.2, 0.4, 70, 30, 1, true).rotateZ(-PI / 2).translate(35, 0, 0), beamMat); b.rotation.y = s; beams.add(b); }
      beams.userData.k = beamMat.uniforms.uK; scene.add(beams);
      Flora.blocked.push({x,z,r:4.5,building:true,top:y+H+3.9,cameraRadius:1.85},
        {x:hx,z:hz,r:3.2,building:true,top:y+3.65});
      anim.push(t => { beams.rotation.y = t * 0.55; beams.userData.k.value = Atmos.st.lamp; beams.visible = Atmos.st.lamp > 0.02; });
    };
  }
  /* —— 路灯（海侧），夜里只点亮离骑手最近的三盏真光源 —— */
  const lamps = [], pool = [];
  function streetLamps() {
    const n = 16, g = [], b = [], dk = C('#2b3836');
    for (let i = 0; i < n; i++) {
      const s = (i / n) * Path.L + 6, f = Path.at(s, {}), d = -2.95, x = f.x + f.nx * d, z = f.z + f.nz * d, y = Terrain.groundY(x, z), lx = x + f.nx * 0.62, lz = z + f.nz * 0.62;
      g.push(paint(latheY([[0.16, 0], [0.16, 0.1], [0.1, 0.2], [0.075, 0.5], [0.05, 0.62], [0.042, 2.6], [0.05, 2.66], [0.034, 2.75], [0.03, 3.2], [0, 3.24]], 14).translate(x, y - 0.05, z), dk));
      g.push(paint(tube([V(x, y + 2.9, z), V(x + f.nx * 0.2, y + 3.25, z + f.nz * 0.2), V(x + f.nx * 0.5, y + 3.3, z + f.nz * 0.5), V(lx, y + 3.08, lz)], 0.018, 16, 7), dk));
      g.push(paint(latheY([[0.02, 0.14], [0.06, 0.1], [0.19, 0.0], [0.2, -0.02]], 18).translate(lx, y + 2.98, lz), dk));
      b.push(new THREE.SphereGeometry(0.095, 16, 12).translate(lx, y + 2.92, lz));
      lamps.push(V(lx, y + 2.85, lz));
      rideFixtures.push({x,z,r:0.16});
    }
    const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide }), { see: true });
    put(g, m); put(b, bulb, false);
    for (let i = 0; i < 3; i++) { const L = new THREE.PointLight('#ffc27a', 0, 13, 1.7); L.userData = { idx: -1, k: 0 }; scene.add(L); pool.push(L); }
    anim.push((t, dt) => {
      const r = Rider.root.position, want = lamps.map((p, i) => [p.distanceToSquared(r), i]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(a => a[1]);
      for (const L of pool) {
        const u = L.userData;
        if (u.idx < 0 || !want.includes(u.idx)) { u.k = Math.max(0, u.k - dt * 2.4); if (u.k <= 0) { const free = want.find(w => !pool.some(q => q.userData.idx === w)); if (free !== undefined) { u.idx = free; L.position.copy(lamps[free]); } } }
        else u.k = Math.min(1, u.k + dt * 1.6);
        L.intensity = 17 * u.k * Atmos.st.lamp;
      }
    });
  }
  const latheY = (prof, seg) => new THREE.LatheGeometry(prof.map(p => new Vector2(p[0], p[1])), seg);
  /* —— 崖边木护栏 —— */
  function fence() {
    const g = [], s0 = Path.sAtDeg(118), s1 = Path.sAtDeg(262), n = Math.round((s1 - s0) / 2.3), P = [];
    for (let i = 0; i <= n; i++) { const f = Path.at(lerp(s0, s1, i / n), {}), d = -3.35 - 0.15 * vnoise(i * 0.4, 2), x = f.x + f.nx * d, z = f.z + f.nz * d; P.push(V(x, Terrain.groundY(x, z), z)); }
    const c = () => C('#e9dfcc').lerp(C('#b9aa90'), R() * 0.6);
    P.forEach((p, i) => {
      if (Math.abs(Path.degAt(p.x, p.z) - 166) < 2.4) return; // 给灯塔小路留口
      g.push(paint(rod(V(p.x, p.y - 0.25, p.z), V(p.x + (R() - 0.5) * 0.03, p.y + 0.98, p.z + (R() - 0.5) * 0.03), 0.062, 0.052, 8), c()));
      const q = P[i + 1]; if (!q || Math.abs(Path.degAt(q.x, q.z) - 166) < 2.4) return;
      const pieces = Math.ceil(p.distanceTo(q) / 0.45);
      for (let j = 0; j <= pieces; j++) {
        const t = j / pieces;
        rideFixtures.push({x:lerp(p.x,q.x,t),z:lerp(p.z,q.z,t),r:0.17});
      }
      for (const h of [0.45, 0.85]) g.push(paint(rod(V(p.x, p.y + h, p.z), V(q.x, q.y + h + (R() - 0.5) * 0.03, q.z), 0.036, 0.034, 6, false), c()));
    });
    put(g, solid);
  }
  /* —— 鹈鹕过街（pelican crossing）信号柱 —— */
  let walkMat;
  function crossing() {
    const g = [], gl = []; walkMat = patch(new THREE.MeshStandardMaterial({ color: '#16361f', emissive: '#35ff7a', emissiveIntensity: 0.6, roughness: 0.3 }), { see: true });
    for (const [ds, d] of [[-0.6, 2.75], [3.8, -2.75]]) {
      const f = Path.at(Road.zebraS + ds, {}), x = f.x + f.nx * d, z = f.z + f.nz * d, y = Terrain.groundY(x, z), q = new Matrix4().makeRotationY(Math.atan2(f.tx * (d > 0 ? 1 : -1), f.tz * (d > 0 ? 1 : -1))).setPosition(x, y, z), L = [];
      rideFixtures.push({x,z,r:0.18});
      for (let k = 0; k < 8; k++) L.push(paint(new THREE.CylinderGeometry(0.05, 0.05, 0.32, 14).translate(0, 0.16 + k * 0.32, 0), C(k % 2 ? '#f3efe6' : '#23272b')));
      L.push(box(0.3, 0.72, 0.2, 0, 2.95, 0, '#23272b', 0.03));
      for (const [k, col] of [[0.22, '#4a1410'], [0, '#4a3410']]) L.push(paint(new THREE.CylinderGeometry(0.088, 0.088, 0.04, 22).rotateX(PI / 2).translate(0, 2.95 + k, 0.1), C(col)));
      const gg = new THREE.CylinderGeometry(0.088, 0.088, 0.04, 22).rotateX(PI / 2).translate(0, 2.73, 0.1); gl.push(gg.applyMatrix4(q));
      L.push(box(0.16, 0.24, 0.1, 0, 1.15, 0.07, '#f0b429', 0.02)); L.forEach(a => a.applyMatrix4(q)); g.push(L);
    }
    put(g, solid); put(gl, walkMat, false);
    anim.push(t => { walkMat.emissiveIntensity = 1.2 + 0.9 * Math.sin(t * 5); });
  }
  /* —— 沙滩 —— */
  function beach() {
    const g = [], pal = [['#e8513a', '#f6ead2'], ['#2f7f9a', '#f6ead2'], ['#f0b03a', '#fbf3e2'], ['#3f9a78', '#f6ead2'], ['#d9568a', '#f9e9e2']];
    [[2, 10.5], [10, 12.5], [17, 10], [34, 11.5], [44, 12], [52, 9.8], [318, 10.4], [328, 11.6], [342, 11.2]].forEach(([deg, e], i) => {
      const p = frame(deg, -e); if (p.y < 0.3) return;
      rideFixtures.push({x:p.x,z:p.z,r:0.21});
      if (i % 2 === 0) rideFixtures.push({x:p.x+p.f.tx*.9,z:p.z+p.f.tz*.9,r:0.58});
      const [c1, c2] = pal[i % pal.length], A = C(c1), B = C(c2), tilt = new Matrix4().makeRotationFromEuler(new THREE.Euler((R() - 0.5) * 0.3, R() * TAU, 0.14 + R() * 0.16)).setPosition(p.x, p.y, p.z), L = [];
      const cone = new THREE.ConeGeometry(1.25, 0.5, 40, 6, true).translate(0, 2.1, 0), cp = cone.attributes.position; // 伞面：分瓣下垂
      for (let k = 0; k < cp.count; k++) { const x = cp.getX(k), z = cp.getZ(k), r = Math.hypot(x, z), a = Math.atan2(z, x); cp.setY(k, cp.getY(k) + 0.14 * Math.sin((r / 1.25) * PI * 0.9) - 0.05 * Math.pow(r / 1.25, 3) * (0.5 + 0.5 * Math.cos(a * 8))); }
      cone.computeVertexNormals();
      const cg = cone.toNonIndexed(); const np = cg.attributes.position, col = new Float32Array(np.count * 3);
      for (let k = 0; k < np.count; k += 3) { const ax = (np.getX(k) + np.getX(k + 1) + np.getX(k + 2)) / 3, az = (np.getZ(k) + np.getZ(k + 1) + np.getZ(k + 2)) / 3, cc = Math.floor(mod(Math.atan2(az, ax), TAU) / TAU * 8) % 2 ? A : B; for (let q = 0; q < 3; q++) col.set([cc.r, cc.g, cc.b], (k + q) * 3); }
      cg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      L.push(cg, paint(rod(V(0, -0.4, 0), V(0, 2.42, 0), 0.028, 0.024, 8), C('#efe6d6')), paint(new THREE.SphereGeometry(0.05, 10, 8).translate(0, 2.42, 0), A));
      L.forEach(q => q.applyMatrix4(tilt)); g.push(L);
      if (i % 2 === 0) { // 躺椅
        const yaw = Math.atan2(p.f.nx, p.f.nz) + (R() - 0.5) * 0.4, m = new Matrix4().makeRotationY(yaw).setPosition(p.x + p.f.tx * 0.9, p.y, p.z + p.f.tz * 0.9), q = [box(0.58, 0.05, 1.15, 0, 0.3, -0.25, c1, 0.02), box(0.58, 0.05, 0.72, 0, 0, 0, c1, 0.02).rotateX(-0.75).translate(0, 0.52, 0.55)];
        for (const s of [-1, 1]) { q.push(box(0.04, 0.05, 1.9, s * 0.31, 0.28, 0, '#c9a878', 0.01)); for (const zz of [-0.75, 0.35]) q.push(box(0.04, 0.3, 0.04, s * 0.3, 0.14, zz, '#c9a878', 0.01)); }
        q.forEach(a => a.applyMatrix4(m)); g.push(q);
      } else { const t = new THREE.PlaneGeometry(0.85, 1.7, 10, 14).rotateX(-PI / 2), tp = t.attributes.position; for (let k = 0; k < tp.count; k++) { const X = p.x + p.f.tx * 1.1 + tp.getX(k), Z = p.z + p.f.tz * 1.1 + tp.getZ(k); tp.setXYZ(k, X, Terrain.groundY(X, Z) + 0.03 + 0.015 * vnoise(X * 6, Z * 6), Z); } t.computeVertexNormals(); g.push(paint(t, (x, y, z) => (Math.floor((z + x) * 4) % 2 ? A : B))); }
    });
    // 沙滩球、沙堡、冲浪板
    const ball = (deg, e, r) => { const p = frame(deg, -e), s = new THREE.SphereGeometry(r, 24, 16); const cs = ['#e8513a', '#f6ead2', '#2f7f9a', '#f6ead2', '#f0b03a', '#f6ead2'].map(C); paint(s, (x, y, z) => cs[Math.floor(mod(Math.atan2(z, x), TAU) / TAU * 6) % 6]); g.push(s.rotateZ(0.5).translate(p.x, p.y + r * 0.9, p.z)); };
    ball(13.5, 11.2, 0.2); ball(37, 13, 0.18); ball(330.6, 12.6, 0.2);
    { const p = frame(20.5, -13.2); for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU, r = k ? 0.42 : 0, h = k ? 0.4 : 0.62; g.push(paint(new THREE.CylinderGeometry(0.13, 0.18, h, 14).translate(p.x + Math.cos(a) * r, p.y + h / 2, p.z + Math.sin(a) * r), C('#c9a873')), paint(new THREE.ConeGeometry(0.15, 0.16, 14).translate(p.x + Math.cos(a) * r, p.y + h + 0.08, p.z + Math.sin(a) * r), C('#b9925c'))); } }
    [['#f0b03a', 0], ['#2f7f9a', 0.6], ['#e8513a', 1.2]].forEach(([col, k]) => { const p = frame(26 + k * 0.6, -8.6), b = new THREE.SphereGeometry(1, 22, 14).scale(0.26, 1.02, 0.045).rotateX(-0.14).rotateY(0.5 + k).translate(p.x, p.y + 0.92, p.z); g.push(paint(b, (x, y) => (Math.abs(y - p.y - 1.0) < 0.1 || Math.abs(y - p.y - 1.25) < 0.04 ? C('#fbf3e2') : C(col)))); });
    const m = solid.clone(); m.onBeforeCompile = solid.onBeforeCompile; m.customProgramCacheKey = () => solid.customProgramCacheKey() + 'ds'; m.side = THREE.DoubleSide;
    put(g, m);
  }
  /* —— 栈桥与小船 —— */
  const bobbers = [];
  function pier() {
    const f = Path.at(Path.sAtDeg(60), {}), dx = -f.nx, dz = -f.nz, g = [], a0 = 10.5, a1 = 33, w = 1.1, yTop = 0.95;
    const at2 = (a, b) => [f.x + dx * a + f.tx * b, f.z + dz * a + f.tz * b];
    for (let a = a0; a < a1; a += 0.24) { const [x, z] = at2(a, 0), pl = roundBox(w * 2 + (R() - 0.5) * 0.12, 0.06, 0.21, 0.012, 1).rotateY(Math.atan2(dx, dz)).translate(x, yTop + (R() - 0.5) * 0.012, z); g.push(paint(pl, C('#a98a63').lerp(C('#7f6748'), R()))); }
    for (let a = a0 + 0.4; a < a1; a += 2.6) for (const s of [-1, 1]) { const [x, z] = at2(a, s * (w + 0.06)), y0 = Math.min(-0.4, Terrain.groundY(x, z) - 0.3); g.push(paint(rod(V(x, y0, z), V(x, yTop + (a > a1 - 3 ? 0.9 : 0.42), z), 0.1, 0.09, 9), C('#6f5a42').lerp(C('#57483a'), R()))); }
    for (const s of [-1, 1]) { const [x0, z0] = at2(a0, s * w * 0.9), [x1, z1] = at2(a1, s * w * 0.9); g.push(paint(rod(V(x0, yTop - 0.1, z0), V(x1, yTop - 0.1, z1), 0.07, 0.07, 6), C('#6f5a42'))); }
    put(g, solid);
    const hull = (L, B, D, c1, c2) => {
      const U = 20, Vn = 12, pos = [], idx = []; // 参数化船壳
      for (let i = 0; i <= U; i++) for (let j = 0; j <= Vn; j++) { const u = i / U, v = (j / Vn) * 2 - 1, b = B * Math.pow(Math.sin(PI * (0.1 + 0.83 * Math.pow(u, 1.25))), 0.75), sheer = 0.16 * Math.pow(u * 2 - 0.8, 2); pos.push((u - 0.45) * L, D * (Math.pow(Math.abs(v), 2.6) - 0.6) + sheer * Math.abs(v), b * 0.5 * Math.sign(v) * Math.pow(Math.abs(v), 0.7)); }
      for (let i = 0; i < U; i++) for (let j = 0; j < Vn; j++) { const a = i * (Vn + 1) + j, b = a + 1, c = a + Vn + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      return paint(rawGeo(pos, idx), (x, y) => (y > D * 0.22 ? c2 : c1));
    };
    const ds = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    const row = (a, b, yaw, c1, c2) => { const G1 = new Group(), [x, z] = at2(a, b), m = new Mesh(merge([hull(3, 1.2, 0.5, c1, c2), box(0.22, 0.04, 0.95, 0.3, 0.02, 0, '#b08a5a', 0.01), box(0.22, 0.04, 0.85, -0.6, 0.02, 0, '#b08a5a', 0.01)]), ds); m.castShadow = m.receiveShadow = true; G1.add(m); G1.position.set(x, 0.12, z); G1.rotation.y = yaw; scene.add(G1); bobbers.push({ g: G1, y: 0.12, a: 0.05, p: R() * 9 }); };
    const yaw = Math.atan2(-dz, dx);
    row(22, 2.3, yaw + 0.1, C('#2f7f9a'), C('#f3ead8')); row(27, -2.4, yaw - 0.15, C('#c9482f'), C('#f3ead8'));
    // 帆船
    const sailGeo = (h, b, belly, s) => { const pos = [], idx = [], N = 12; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const t = i / N, u = (j / N) * (1 - t * 0.97); pos.push(s * u * b, t * h, belly * Math.sin(u * PI) * Math.sin(t * PI * 0.8 + 0.4)); } for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, c = a + 1, d = a + N + 1, e = d + 1; idx.push(a, c, d, c, e, d); } return rawGeo(pos, idx); };
    const sailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.06 });
    [[0.35, 150, 0.6, '#f6efe0', '#c9482f'], [-0.25, 215, -0.4, '#fbf6ea', '#2f5f8a'], [1.2, 185, 0.5, '#f3dcc0', '#24424f'], [2.6, 170, -0.5, '#f6efe0', '#2f7f6a'], [3.9, 230, 0.35, '#f3dcc0', '#c9482f'], [5.2, 190, -0.45, '#fbf6ea', '#24424f']].forEach(([ang, rad, sp, sc, hc], i) => {
      const G1 = new Group(), m = new Mesh(merge([hull(7.5, 2.1, 1.0, C(hc), C('#f3ead8')), paint(rod(V(0.4, 0, 0), V(0.4, 8.4, 0), 0.07, 0.045, 8), C('#d8c7a4')), paint(rod(V(0.4, 1.1, 0), V(-2.7, 1.05, 0.2), 0.05, 0.04, 6), C('#d8c7a4')), box(1.7, 0.45, 1.1, -0.4, 0.42, 0, '#f3ead8', 0.08)]), ds);
      const s1 = new Mesh(merge([paint(sailGeo(6.8, 2.9, 0.5, -1).translate(0.3, 1.2, 0.05), C(sc)), paint(sailGeo(6.0, 2.7, 0.42, 1).translate(0.55, 0.9, 0.05), C(sc).multiplyScalar(0.96))]), sailMat);
      G1.add(m, s1); G1.scale.setScalar(1.25); scene.add(G1);
      anim.push(t => { const a = ang + (t * sp * 0.9) / rad; G1.position.set(Math.cos(a) * rad, 0.25 + 0.12 * Math.sin(t * 0.8 + i * 2), Math.sin(a) * rad); G1.rotation.set(0.1 * Math.sin(t * 0.7 + i), -a - Math.sign(sp) * PI / 2, 0.05 * Math.sin(t * 0.9 + i * 3)); });
    });
    // 浮标
    [[58, 48, '#d83a2c'], [75, 52, '#2f8a5a'], [150, 58, '#d83a2c'], [345, 50, '#f0b03a']].forEach(([deg, e, col]) => { const ff = Path.at(Path.sAtDeg(deg), {}), G1 = new Group(), m = new Mesh(merge([paint(latheY([[0.0, -0.5], [0.5, -0.35], [0.55, 0.1], [0.3, 0.25], [0.14, 1.2], [0, 1.25]], 20), (x, y) => (y > 0.45 && y < 0.8 ? C('#f6efe0') : C(col))), paint(new THREE.SphereGeometry(0.16, 12, 10).translate(0, 1.4, 0), C(col))]), ds); G1.add(m); G1.position.set(ff.x - ff.nx * e, 0, ff.z - ff.nz * e); scene.add(G1); bobbers.push({ g: G1, y: 0.05, a: 0.14, p: deg }); });
    anim.push(t => bobbers.forEach(b => { b.g.position.y = b.y + Math.sin(t * 0.9 + b.p) * b.a * 0.7; b.g.rotation.x = Math.sin(t * 0.8 + b.p) * b.a; b.g.rotation.z = Math.cos(t * 0.65 + b.p * 2) * b.a; }));
  }
  /* —— 远岛 —— */
  function islands() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    [[0.2, 900, 150, 70], [0.55, 1250, 260, 120], [1.5, 760, 110, 46], [2.3, 1150, 230, 100], [3.4, 980, 170, 74], [4.4, 1300, 280, 130], [5.4, 820, 130, 58], [5.9, 1350, 220, 90]].forEach(([a, r, w, h], k) => {
      const N = 46, pos = [], idx = [];
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1, q = Math.hypot(u, v), m = Math.max(0, 1 - q), e = Math.pow(m, 0.8) * (0.25 + 1.1 * fbm(u * 2.3 + k * 7.1, v * 2.3 - k * 3.3, 5)) - 0.03; pos.push(u * w, e * h, v * w * 0.7); }
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const p = i * (N + 1) + j; idx.push(p, p + 1, p + N + 1, p + 1, p + N + 2, p + N + 1); }
      const g = paint(rawGeo(pos, idx), (x, y, z, nx, ny) => C('#6f7a4a').lerp(C('#8a7b68'), smooth(0.85, 0.55, ny)).lerp(C('#c9b48e'), smooth(h * 0.07, 0, y)));
      const m = new Mesh(g, mat); m.position.set(Math.cos(a) * r, -2, Math.sin(a) * r); m.rotation.y = -a; scene.add(m);
    });
  }
  /* —— 热气球 —— */
  function balloons() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, emissive: '#ff9a4a', emissiveIntensity: 0 });
    const pals = [['#e8513a', '#f6d38a', '#f6ead2'], ['#2f6f8f', '#f6ead2', '#f0b03a'], ['#b8446a', '#f6ead2', '#f0a03a']];
    [[0.05, 170, 46, 0], [0.62, 250, 70, 1], [2.9, 210, 58, 2], [4.6, 190, 52, 1], [5.5, 280, 84, 0]].forEach(([a, r, h, p], i) => {
      const prof = [...Array(31)].map((_, k) => { const t = k / 30, y = lerp(-5.6, 5.6, t); const rad = t < 0.46 ? lerp(0.95, 5.5, Math.sin((t / 0.46) * PI * 0.5)) : 5.5 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.46) / 0.54, 2))); return new Vector2(rad, y); });
      const env = new THREE.LatheGeometry(prof, 64), cs = pals[p].map(C), q = env.attributes.position;
      for (let k = 0; k < q.count; k++) { const an = Math.atan2(q.getZ(k), q.getX(k)), b = 1 + 0.018 * Math.abs(Math.sin(an * 8)); q.setXYZ(k, q.getX(k) * b, q.getY(k), q.getZ(k) * b); }
      paint(env, (x, y, z) => { const s = Math.floor(mod(Math.atan2(z, x), TAU) / TAU * 16); return Math.abs(y - 0.4) < 0.75 ? cs[1] : s % 2 ? cs[0] : cs[2]; });
      const bk = [paint(roundBox(1.5, 1.1, 1.5, 0.12, 2).translate(0, -8.4, 0), C('#8a5d34'))]; for (const s of [-1, 1]) for (const u of [-1, 1]) bk.push(paint(rod(V(s * 0.68, -7.9, u * 0.68), V(s * 0.75, -5.5, u * 0.75), 0.03, 0.03, 5), C('#4a3a2a')));
      const m = new Mesh(merge([env, ...bk]), mat); scene.add(m);
      anim.push(t => { const aa = a + t * 0.0022; m.position.set(Math.cos(aa) * r, h + Math.sin(t * 0.16 + i * 2) * 3.5, Math.sin(aa) * r); m.rotation.y = t * 0.03 + i; });
    });
    anim.push(t => { mat.emissiveIntensity = Atmos.st.lamp * (0.16 + 0.1 * Math.max(0, Math.sin(t * 1.3)) * Math.max(0, Math.sin(t * 7))); });
  }
  /* —— 海鸥：翼由顶点着色器扇动 —— */
  let scareK = 0;
  const scare = () => { scareK = 1; };                                       // 铃声惊起海鸥
  function gulls() {
    const pos = [], flex = [], col = [], idx = [], wh = C('#f7f4ee'), gr = C('#9aa6b0'), bk = C('#22252a'), or = C('#e8952f');
    const pushGeo = (g, c, fx) => { const p = g.attributes.position, b = pos.length / 3; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); flex.push(fx ? fx(p.getX(i), p.getZ(i)) : 0); const q = typeof c === 'function' ? c(p.getX(i), p.getZ(i)) : c; col.push(q.r, q.g, q.b); } const ix = g.index ? [...g.index.array] : [...Array(p.count).keys()]; idx.push(...ix.map(k => k + b)); };
    pushGeo(new THREE.SphereGeometry(1, 14, 10).scale(0.3, 0.085, 0.09), wh); pushGeo(new THREE.SphereGeometry(0.075, 10, 8).scale(1.2, 1, 1).translate(0.3, 0.035, 0), wh); pushGeo(new THREE.ConeGeometry(0.022, 0.1, 6).rotateZ(-PI / 2).translate(0.43, 0.02, 0), or); pushGeo(new THREE.ConeGeometry(0.1, 0.22, 5).rotateZ(PI / 2).scale(1, 0.25, 1).translate(-0.36, 0.0, 0), wh);
    for (const s of [1, -1]) { const P = [], I = [], U = 9; for (let i = 0; i <= U; i++) { const u = i / U, z = s * u * 0.95, sw = -0.1 * Math.pow(u, 1.8) + 0.05 * Math.sin(u * PI), c = lerp(0.2, 0.03, Math.pow(u, 1.5)); P.push(0.1 + sw, 0.04, z, 0.1 + sw - c, 0.035, z); } for (let i = 0; i < U; i++) { const a = i * 2; s > 0 ? I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } pushGeo(rawGeo(P, I), (x, z) => (Math.abs(z) > 0.76 ? bk : gr), (x, z) => z); }
    const g = rawGeo(pos, idx); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aFlex', new THREE.Float32BufferAttribute(flex, 1));
    const N = 16, ph = new Float32Array(N).map(() => R() * 10); g.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
    const opt = { decl: 'uniform float uTime;', vsPars: 'attribute float aFlex,aPh;', vsPos: 'float fl=sin(uTime*(6.+sin(aPh)*1.2)+aPh*3.)*(.35+.65*sst(-.3,.6,sin(uTime*.35+aPh))); float az=abs(aFlex); transformed.y+=fl*(az*.42+az*az*.22)+.1*az; transformed.z*=1.-.12*abs(fl)*az;' };
    const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), opt), im = new THREE.InstancedMesh(g, mat, N); im.frustumCulled = false; im.castShadow = true; im.customDepthMaterial = depthTwin(mat, opt); scene.add(im);
    const b = [...Array(N)].map((_, i) => ({ c: V(), r: 5 + R() * 14, h: 4.5 + R() * 8, w: (0.16 + R() * 0.16) * (R() < 0.5 ? -1 : 1), p: R() * TAU, follow: i < 7, ang: R() * TAU, rad: 50 + R() * 60, s: 0.85 + R() * 0.45 })), q = new Quaternion(), e = new THREE.Euler(), m = new Matrix4();
    anim.push((t, dt) => {
      scareK = Math.max(0, scareK - dt * 0.28); const fl = smooth(0, 1, scareK);
      b.forEach((x, i) => {
        if (x.follow) x.c.lerp(_vb.copy(Rider.root.position), 1 - Math.exp(-dt * 0.35)); else x.c.set(Math.cos(x.ang) * x.rad, 0, Math.sin(x.ang) * x.rad);
        const a = x.p + t * x.w * (x.follow ? 1.3 : 1), rr = x.r * (1 + 1.1 * fl), px = x.c.x + Math.cos(a) * rr, pz = x.c.z + Math.sin(a) * rr, s = Math.sign(x.w); let py = Math.max(0, x.c.y) + x.h + fl * 5 + Math.sin(t * 0.5 + x.p) * 1.2;
        const near = Math.hypot(px - camera.position.x, py - camera.position.y, pz - camera.position.z); if (near < 7) py += (7 - near) * 1.4; // 别贴着镜头飞
        e.set(s * 0.42, -a - s * PI / 2, 0.06 * Math.cos(t * 0.5 + x.p), 'YXZ');
        im.setMatrixAt(i, m.compose(_va.set(px, py, pz), q.setFromEuler(e), _vb.setScalar(x.s)));
      });
      im.instanceMatrix.needsUpdate = true;
    });
  }
  /* —— 薰衣草田垄 —— */
  function lavender() {
    const col = [C('#8468cc'), C('#a58be0'), C('#6f55b4')], dk = C('#6b7a52');
    const geo = merge([paint(new THREE.IcosahedronGeometry(0.2, 1).scale(1.2, 0.72, 1.2).translate(0, 0.12, 0), (x, y) => dk.clone().multiplyScalar(0.6 + y * 2)), ...[...Array(20)].flatMap((_, i) => {
      const a = i * 2.4, r = Math.sqrt((i + 0.5) / 20), tilt = r * 0.62, dir = V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)), b0 = V(Math.cos(a) * r * 0.12, 0.16, Math.sin(a) * r * 0.12), L = 0.34 + 0.1 * Math.sin(i * 7.1), m = b0.clone().addScaledVector(dir, L * 0.5), e = b0.clone().addScaledVector(dir, L);
      return [paint(rod(b0, m, 0.006, 0.006, 3, false), dk), paint(rod(m, e, 0.033, 0.006, 4, false), col[i % 3])];
    })]);
    const items = [], p = V();
    for (let row = 0; row < 13; row++) for (let i = 0; i < 46; i++) {
      const deg = 268 + i * 0.86 + (row % 2) * 0.3; if (deg > 290 && deg < 295 && row > 2 && row < 12) continue;
      const f = Path.at(Path.sAtDeg(deg), {}); p.set(f.x + f.nx * (8.5 + row * 1.25), 0, f.z + f.nz * (8.5 + row * 1.25)); p.y = Terrain.groundY(p.x, p.z);
      if (Flora.blocked.some(b => Math.hypot(p.x - b.x, p.z - b.z) < b.r + 1)) continue;
      items.push([p.x, p.y, p.z, R() * TAU, 0.85 + R() * 0.4]);
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: false });
    Flora.place([{ geo, mat }], items, false);
    const f = Path.at(Path.sAtDeg(286), {}); Flora.blocked.push({ x: f.x + f.nx * 15, z: f.z + f.nz * 15, r: 10 });
  }
  function update(t, dt) {
    for (const fn of anim) fn(t, dt);
    glow.emissiveIntensity = 2.4 * Atmos.st.lamp; bulb.emissiveIntensity = 0.05 + 9 * Atmos.st.lamp;
  }
  return { houses, lighthouse, streetLamps, fence, crossing, beach, pier, islands, balloons, gulls, lavender, update, scare, spotsC, lamps };
})();
