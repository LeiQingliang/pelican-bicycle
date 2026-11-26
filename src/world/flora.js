const Flora = (() => {
  const R = rng(1208), f = {}, o = {}, n = V();
  const quality = { grass: 1, meshes: [], flowers: [] };
  // 与地形着色器同一套噪声的 CPU 版，让草色和地面色斑对得上，又不必在每个草顶点上算噪声
  const fr = x => x - Math.floor(x);
  const gh = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
  const gn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return lerp(lerp(gh(i, j), gh(i + 1, j), u), lerp(gh(i, j + 1), gh(i + 1, j + 1), u), v); };
  const gf = (x, y) => { let s = 0, a = 0.5; for (let k = 0; k < 3; k++) { s += a * gn(x, y); const nx = 1.6 * x - 1.2 * y + 17.3; y = 1.2 * x + 1.6 * y + 17.3; x = nx; a *= 0.5; } return s; };
  const grassTint = (x, z, out) => { const k = smooth(0.28, 0.72, gf(x * 0.12 + 40, z * 0.12 + 40) + (gn(x * 6.5, z * 6.5) - 0.5) * 0.3), d = smooth(0.55, 0.8, gf(x * 0.23 - 13, z * 0.23 - 13)) * 0.55; return out.setRGB(lerp(lerp(0.105, 0.235, k), 0.3, d), lerp(lerp(0.155, 0.265, k), 0.27, d), lerp(lerp(0.038, 0.075, k), 0.1, d)); };
  const WIND = /* glsl */`
    vec2 gust(vec2 p,float t){ float a=sin(p.x*.31+p.y*.17+t*1.7)+.5*sin(p.x*.13-p.y*.37+t*2.9); float b=.5+.5*sin(p.x*.083-t*.6+1.7*sin(p.y*.061+t*.27)); return vec2(.55+.45*a*.6+b*.9,.35*sin(p.y*.4+t*1.3)); }`;
  /** 公路坐标 → 世界点；返回 false 表示不适合长草 */
  function spot(s, d, out) {
    Path.at(s, f); out.set(f.x + f.nx * d, 0, f.z + f.nz * d); out.y = Terrain.groundY(out.x, out.z);
    return out;
  }
  const blocked = [];
  const isBlocked = (x, z, r = 0) => blocked.some(b => Math.hypot(x - b.x, z - b.z) < b.r + r);

  /* —— 草：每株 6 叶，顶点着色器做风 —— */
  function grass() {
    const pos = [], nor = [], uv = [], idx = [];
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * TAU + R() * 0.8, r = 0.03 + R() * 0.24, h = 0.55 + R() * 0.55, lean = 0.3 + R() * 0.6, w = 0.026 + R() * 0.014, base = pos.length / 3;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r, dx = Math.cos(a + 0.6 * (R() - 0.5)), dz = Math.sin(a + 0.6 * (R() - 0.5));
      for (let i = 0; i <= 3; i++) {
        const t = i / 3, ww = w * (1 - t * t * 0.96), cx = bx + dx * lean * t * t * 0.5, cz = bz + dz * lean * t * t * 0.5, y = h * (t - 0.16 * lean * t * t);
        for (const s of i === 3 ? [0] : [-1, 1]) { pos.push(cx - dz * ww * s, y, cz + dx * ww * s); nor.push(dx * 0.35, 0.94, dz * 0.35); uv.push(s * 0.5 + 0.5, t); }
      }
      for (let i = 0; i < 2; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      idx.push(base + 4, base + 5, base + 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide }), {
      decl: 'varying vec2 vFuv; uniform float uTime; uniform vec3 uSunDir,uSunCol; uniform float uNight;',
      vsPars: WIND,
      vsPos: /* glsl */`
        vec3 ip=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float gh=length(instanceMatrix[1].xyz);
        vec2 gw=gust(ip.xz,uTime)*uv.y*uv.y*.21; mat3 im3=mat3(instanceMatrix); vec3 lw=vec3(gw.x,-length(gw)*.28,gw.y);
        transformed+=vec3(dot(im3[0],lw),dot(im3[1],lw),dot(im3[2],lw))/(gh*gh)*gh*.55;`,
      vsEnd: 'vFuv=uv;',
      fsColor: 'if(length(vViewPosition)<2.2 && hash12(gl_FragCoord.xy*.71)>sst(.7,2.2,length(vViewPosition))) discard; diffuseColor.rgb*=mix(.78,1.42,vFuv.y*vFuv.y*.6+vFuv.y*.4);',
      fsNormal: 'normal=normalize(mix(normal*faceDirection,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,.72));',
      fsEmissive: '{ vec3 Vw=normalize((vec4(normalize(-vViewPosition),0.)*viewMatrix).xyz); totalEmissiveRadiance+=vColor.rgb*uSunCol*pow(max(dot(Vw,uSunDir),0.),4.)*vFuv.y*.65*(1.-uNight); }',
    });
    const CH = 40, seg = Path.L / CH, p = V(), m = new Matrix4(), q = new Quaternion(), e = new THREE.Euler(), tc = new Color();
    for (let c = 0; c < CH; c++) {
      const list = [];
      for (let k = 0; k < 2300; k++) {
        const u = R(), d = (R() < 0.5 ? -1 : 1) * (2.28 + Math.pow(R(), 1.75) * 6.4), s = (c + u) * seg;
        spot(s, d, p);
        const ad = Math.abs(d), cl = Terrain.cliffK(Path.degAt(p.x, p.z));
        if (p.y < 0.95 && d < 0 && cl < 0.6) continue;
        if (vnoise(p.x * 0.9, p.z * 0.9) < 0.08 + 0.5 * smooth(2.9, 2.25, ad)) continue;
        Terrain.normalAt(p.x, p.z, n); if (n.y < 0.74 || isBlocked(p.x, p.z)) continue;
        list.push([p.x, p.y - 0.03, p.z, (0.13 + Math.pow(R(), 1.6) * 0.22) * (1 - 0.3 * smooth(3, 2.3, ad)) * (0.65 + 0.75 * vnoise(p.x * 0.35, p.z * 0.35))]);
      }
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((v, i) => { e.set((R() - 0.5) * 0.2, R() * TAU, (R() - 0.5) * 0.2); m.compose(_va.set(v[0], v[1], v[2]), q.setFromEuler(e), _vb.set(v[3] * 1.15, v[3], v[3] * 1.15)); im.setMatrixAt(i, m); im.setColorAt(i, grassTint(v[0], v[2], tc)); });
      im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
      im.userData.full = list.length; quality.meshes.push(im);
    }
  }

  /* —— 花 —— */
  function flowers() {
    const petal = (n, r, w, up, col, cc) => {
      const gs = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, g = new THREE.CircleGeometry(1, 6).scale(r * 0.5, w, 1).rotateX(-PI / 2).translate(r * 0.55, 0, 0).rotateZ(up).rotateY(a); gs.push(paint(g, col)); }
      gs.push(paint(new THREE.SphereGeometry(r * 0.32, 8, 5).scale(1, 0.6, 1), cc));
      return gs;
    };
    const stem = h => paint(rod(V(0, 0, 0), V(0.01, h, 0.006), 0.0045, 0.003, 4, false), C('#4d6a26'));
    const kinds = [
      merge([stem(0.26), ...petal(9, 0.036, 0.011, 0.25, C('#fbf6e6'), C('#eeb41f')).map(g => at(g, 0.01, 0.265, 0.006))]),
      merge([stem(0.3), ...petal(4, 0.042, 0.03, 0.55, C('#e0301c'), C('#2a1a1a')).map(g => at(g, 0.01, 0.3, 0.006))]),
      merge([stem(0.34), ...[...Array(9)].map((_, i) => paint(new THREE.IcosahedronGeometry(0.0145 - i * 0.0007, 0).translate(Math.cos(i * 2.4) * 0.009 + 0.01, 0.2 + i * 0.02, Math.sin(i * 2.4) * 0.009), C('#8a6ad0').lerp(C('#5b45a8'), (i % 3) / 3)))]),
      merge([stem(0.2), ...petal(6, 0.03, 0.013, 0.4, C('#f6c63a'), C('#b5741a')).map(g => at(g, 0.01, 0.205, 0.006))]),
    ];
    const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), {
      decl: 'uniform float uTime;', vsPars: WIND, fsColor: 'if(length(vViewPosition)<3.2 && hash12(gl_FragCoord.xy*.71)>sst(1.,3.2,length(vViewPosition))) discard;',
      vsPos: 'vec3 ip=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; vec2 gw=gust(ip.xz,uTime)*position.y*.16; transformed.x+=gw.x*cos(ip.x*9.); transformed.z+=gw.x*sin(ip.x*9.)+gw.y;',
    });
    const lists = kinds.map(() => []), p = V();
    for (let c = 0; c < 190; c++) { // 成片生长
      const s0 = R() * Path.L, d0 = (R() < 0.42 ? -1 : 1) * (2.9 + R() * 5.5), k = Math.floor(R() * 4), cnt = 6 + R() * 16;
      for (let i = 0; i < cnt; i++) {
        spot(s0 + (R() - 0.5) * 3.4, d0 + (R() - 0.5) * 2.2, p);
        Path.near(p.x, p.z, o); if (Math.abs(o.d) < 2.6 || (p.y < 1.05 && o.d < 0) || isBlocked(p.x, p.z)) continue;
        Terrain.normalAt(p.x, p.z, n); if (n.y < 0.8) continue;
        lists[R() < 0.86 ? k : Math.floor(R() * 4)].push([p.x, p.y - 0.01, p.z, 0.8 + R() * 0.65]);
      }
    }
    const m = new Matrix4(), q = new Quaternion(), e = new THREE.Euler(), SEC = 14;
    lists.forEach((l, k) => {
      for (let s = 0; s < SEC; s++) { // 分扇区成块，出画即剔除
        const part = l.filter(v => Math.floor((Path.degAt(v[0], v[2]) / 360) * SEC) === s); if (!part.length) continue;
        const im = new THREE.InstancedMesh(kinds[k], mat, part.length);
        part.forEach((v, i) => { q.setFromEuler(e.set((R() - 0.5) * 0.35, R() * TAU, (R() - 0.5) * 0.35)); im.setMatrixAt(i, m.compose(_va.set(v[0], v[1], v[2]), q, _vb.setScalar(v[3]))); });
        im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); quality.flowers.push(im);
      }
    });
  }

  /* —— 叶片卡片：片元里用解析椭圆画一簇叶子，alphaToCoverage 抗锯齿 —— */
  const leafAlpha = kind => kind === 'needle' ? /* glsl */`
      float lr=length(q), lth=atan(q.y,q.x); float la=sst(.09,-.09,lr-(.74+.15*sin(lth*9.+hs*40.)+.10*sin(lth*17.-hs*23.)));` : /* glsl */`
      float la=0.; for(int i=0;i<8;i++){ float a=float(i)*2.4+hs*6.3, r=.12+.52*fract(float(i)*.618+hs); vec2 cc=vec2(cos(a),sin(a))*r; float b=a+.7+hs*3.; vec2 u=q-cc; u=mat2(cos(b),-sin(b),sin(b),cos(b))*u; la=max(la,sst(1.06,.86,length(u/vec2(.42,.24)))); }`;
  function foliageMat(kind, sway) {
    const opt = {
      decl: 'varying vec2 vFuv; varying vec4 vTint; varying vec3 vOP; uniform float uTime;',
      vsPars: 'attribute vec4 aLeaf;' + WIND,
      vsPos: `vec3 ip=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; vec2 gw=gust(ip.xz*.6,uTime)*${sway.toFixed(3)}; transformed+=vec3(gw.x,sin(uTime*3.+ip.x*2.+aLeaf.w*9.)*.12*${sway.toFixed(3)}*8.,gw.y)*(.25+aLeaf.w*.5);`,
      vsEnd: 'vFuv=uv; vTint=aLeaf; vOP=position;',
    };
    const alpha = 'vec2 q=vFuv*2.-1.; float hs=vTint.w;' + leafAlpha(kind);
    const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true }), {
      ...opt, see: true,
      fsPars: 'uniform vec3 uSunDir,uSunCol; uniform float uNight;',
      fsColor: `${alpha} { float fd=length(vViewPosition); if(fd<5.2 && hash12(gl_FragCoord.xy*.73)>sst(1.6,5.2,fd)) discard; } diffuseColor.a=la; diffuseColor.rgb*=vTint.rgb*(.78+.44*vFuv.y);`,
      fsNormal: 'normal=normalize(vNormal);',
      fsEmissive: '{ vec3 Vw=normalize((vec4(normalize(-vViewPosition),0.)*viewMatrix).xyz); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*pow(max(dot(Vw,uSunDir),0.),3.)*.55*(1.-uNight); }',
    });
    const d = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }), { ...opt, vsPos: opt.vsPos + ' vFuv=uv; vTint=aLeaf;' });
    const base = d.onBeforeCompile;
    d.onBeforeCompile = sh => { base(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `{ ${alpha} if(la<.5) discard; }`); };
    const key = kind + sway; d.customProgramCacheKey = () => 'leafdepth' + key;
    return { m, d };
  }
  /** blobs: {c, r:[x,y,z], n, size, col:[dark, light]} → 叶片卡片几何 */
  function foliageGeo(blobs) {
    const pos = [], nor = [], uv = [], leaf = [], idx = [], c = new Color(), d = V(), x = V(), y = V(), z = V();
    for (const b of blobs) for (let i = 0; i < b.n; i++) {
      const u = R() * 2 - 1, a = R() * TAU, s = Math.sqrt(1 - u * u); d.set(Math.cos(a) * s, u, Math.sin(a) * s);
      const k = 0.72 + 0.32 * R(), px = b.c.x + d.x * b.r[0] * k, py = b.c.y + d.y * b.r[1] * k, pz = b.c.z + d.z * b.r[2] * k;
      z.set(d.x / b.r[0], d.y / b.r[1], d.z / b.r[2]).normalize();
      x.set(R() - 0.5, R() - 0.5, R() - 0.5); x.addScaledVector(z, -x.dot(z) * 0.75).normalize(); y.crossVectors(z, x).normalize();
      const sz = b.size * (0.7 + R() * 0.6), base = pos.length / 3, hs = R();
      const lite = clamp(0.5 + 0.5 * d.y + (R() - 0.5) * 0.4) * (0.55 + 0.45 * smooth(0.72, 1.0, k));
      c.copy(b.col[0]).lerp(b.col[1], lite);
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(px + (x.x * su + y.x * sv) * sz * 0.5, py + (x.y * su + y.y * sv) * sz * 0.5, pz + (x.z * su + y.z * sv) * sz * 0.5);
        nor.push(z.x * 0.8 + 0, z.y * 0.8 + 0.2, z.z * 0.8); uv.push(su * 0.5 + 0.5, sv * 0.5 + 0.5); leaf.push(c.r, c.g, c.b, hs);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 4)); g.setIndex(idx);
    return g;
  }
  const barkMat = patch(new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }), {
    see: true,
    decl: 'varying vec2 vFuv;', vsEnd: 'vFuv=uv;', fsPars: BUMP_FN,
    fsColor: 'float bk=fbm3(vec2(vFuv.y*11.,vFuv.x*17.)); diffuseColor.rgb*=.6+.75*bk;', fsNormal: 'normal=bumpN(normal,-vViewPosition,bk,.05);',
  });
  const _e = new THREE.Euler();
  /** 批量放置：items=[x,y,z,yaw,scale,tintColor?] */
  function place(parts, items, cast = true) {
    const m = new Matrix4(), q = new Quaternion(), SEC = 10;
    for (const { geo, mat, depth, recv = true } of parts) {
      // 面数大的批次按扇区拆块，主画面与两级阴影各自剔除
      const heavy = ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * items.length > 16000, groups = heavy ? [...Array(SEC)].map(() => []) : [items];
      if (heavy) for (const v of items) groups[Math.floor((mod(Math.atan2(v[2], v[0]), TAU) / TAU) * SEC) % SEC].push(v);
      for (const list of groups) {
        if (!list.length) continue;
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((v, i) => { q.setFromEuler(_e.set((v[6] || 0), v[3], (v[7] || 0))); im.setMatrixAt(i, m.compose(_va.set(v[0], v[1], v[2]), q, _vb.set(v[4], v[4] * (v[8] || 1), v[4]))); if (v[5]) im.setColorAt(i, v[5]); });
        im.castShadow = cast; im.receiveShadow = recv; if (depth) im.customDepthMaterial = depth;
        im.computeBoundingSphere(); scene.add(im);
      }
    }
  }
  const trees = [];
  function scatter(n, gen, minGap) {
    const out = []; let tries = 0;
    while (out.length < n && tries++ < n * 60) {
      const v = gen(); if (!v) continue;
      if (isBlocked(v[0], v[2], 0.6) || trees.some(t => Math.hypot(t[0] - v[0], t[2] - v[2]) < Math.max(minGap, t.gap || 0)) || out.some(t => Math.hypot(t[0] - v[0], t[2] - v[2]) < minGap)) continue;
      v.gap = minGap * 0.6; out.push(v);
    }
    trees.push(...out);
    return out;
  }
  const tint = (h = 0.03, l = 0.12) => new Color().setHSL(0, 0, 1).offsetHSL((R() - 0.5) * h, 0, 0).multiplyScalar(0.86 + R() * l * 2);

  function pines() {
    const bark = C('#8a6248'), dk = C('#2c4a20'), lt = C('#86a046');
    const variants = [0, 1].map(() => {
      const h = 3.5 + R() * 0.7, bend = 0.4 + R() * 0.5, tops = [], gs = [];
      const trunk = spline([V(0, -0.4, 0), V(bend * 0.25, h * 0.3, 0.1), V(bend * 0.8, h * 0.62, 0.05), V(bend * 0.9, h * 0.8, 0)], 12);
      gs.push(paint(loft(trunk, t => lerp(0.27, 0.16, t) * (1 + 0.5 * Math.pow(1 - t, 6)), { seg: 9 }), bark));
      const top = trunk[11];
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + R() * 0.6, r = 1.5 + R() * 0.8, e = V(top.x + Math.cos(a) * r, h + 0.1 + R() * 0.4, top.z + Math.sin(a) * r); tops.push(e); gs.push(paint(loft(spline([top.clone(), top.clone().lerp(e, 0.5).add(V(0, -0.14, 0)), e], 5), t => lerp(0.12, 0.05, t), { seg: 5, cap: false }), bark)); }
      const blobs = [{ c: V(top.x, h + 0.75, top.z), r: [2.1, 0.72, 2.1], n: 110, size: 0.95, col: [dk, lt] }, ...tops.map(e => ({ c: V(e.x, e.y + 0.45, e.z), r: [1.15, 0.52, 1.15], n: 46, size: 0.8, col: [dk, lt] }))];
      for (const b of blobs) gs.push(paint(new THREE.SphereGeometry(1, 10, 6).scale(b.r[0] * 0.86, b.r[1] * 0.8, b.r[2] * 0.86).translate(b.c.x, b.c.y, b.c.z), C('#3b5729')));
      return { wood: merge(gs), leaf: foliageGeo(blobs) };
    });
    const fm = foliageMat('needle', 0.05);
    const items = scatter(74, () => {
      const deg = R() * 360, d = 9 + Math.pow(R(), 1.3) * 34; const p = spot(Path.sAtDeg(deg), d, V()); Path.near(p.x, p.z, o);
      if (o.d < 8.5 || (deg > 350 || deg < 60 ? R() < 0.35 : false)) return null;
      Terrain.normalAt(p.x, p.z, n); if (n.y < 0.75) return null;
      return [p.x, p.y, p.z, R() * TAU, 0.72 + R() * 0.5, tint()];
    }, 4.2);
    // 海岬与崖边几株斜松
    for (const [deg, d] of [[132, -7.2], [148, -8], [196, -7.5], [222, -6.2], [246, -6.4], [276, -7]]) { const p = spot(Path.sAtDeg(deg), d, V()); items.push([p.x, p.y, p.z, R() * TAU, 0.78 + R() * 0.2, tint()]); trees.push([p.x, p.y, p.z]); }
    variants.forEach((v, k) => place([{ geo: v.wood, mat: barkMat }, { geo: v.leaf, mat: fm.m, depth: fm.d }], items.filter((_, i) => i % 2 === k)));
  }
  function cypresses(spots) {
    const dk = C('#1d3a22'), lt = C('#557a40'), gs = merge([paint(rod(V(0, -0.3, 0), V(0, 1.2, 0), 0.12, 0.09, 8), C('#6a4d38')), paint(new THREE.LatheGeometry([...Array(13)].map((_, i) => new Vector2(0.5 * Math.sin(PI * Math.pow(0.08 + (i / 12) * 0.92, 0.75)), 0.4 + (i / 12) * 5.1)), 12), C('#1c3320'))]);
    const blobs = [...Array(8)].map((_, i) => { const t = i / 7, r = 0.62 * Math.sin(PI * Math.pow(0.12 + t * 0.84, 0.75)) + 0.06; return { c: V(0, 0.75 + t * 4.6, 0), r: [r, 0.62, r], n: 56, size: 0.46, col: [dk, lt] }; });
    const fm = foliageMat('needle', 0.02);
    place([{ geo: gs, mat: barkMat }, { geo: foliageGeo(blobs), mat: fm.m, depth: fm.d }], spots.map(p => [p.x, p.y, p.z, R() * TAU, 0.75 + R() * 0.45, tint()]));
  }
  function palms() {
    const trunk = spline([V(0, -0.4, 0), V(0.25, 1.4, 0), V(0.75, 3.1, 0.1), V(1.05, 4.7, 0.1)], 34), top = trunk[33];
    const wood = paint(loft(trunk, (t, i) => lerp(0.2, 0.125, t) * (1 + 0.1 * (i % 2)) * (1 + 0.5 * Math.pow(1 - t, 8)), { seg: 10 }), (x, y) => C('#a08260').lerp(C('#75593f'), vnoise(y * 4, 2)));
    const pos = [], uv = [], col = [], idx = [], c = new Color(), dk = C('#2f5a22'), lt = C('#8fae3e'), dry = C('#b99a4c');
    for (let k = 0; k < 15; k++) {
      const a = (k / 15) * TAU * 2.0 + R() * 0.5, up = lerp(0.95, -0.35, k / 14) + R() * 0.15, L = 2.1 + R() * 0.5, seg = 27, old = k > 11 ? 0.6 : 0, cd = V(Math.cos(a), 0, Math.sin(a)), side = V(-cd.z, 0, cd.x);
      const pt = t => V(top.x + cd.x * L * t * 0.94, top.y + 0.1 + L * (up * t - (0.62 + up * 0.35) * t * t), top.z + cd.z * L * t * 0.94);
      for (let i = 1; i <= seg; i++) for (const s of [-1, 1]) {
        const t = i / seg, p = pt(t), p2 = pt(Math.min(1, t + 0.035)), ll = 0.68 * Math.sin(PI * (0.1 + t * 0.84)) + 0.06, w = 0.034, base = pos.length / 3;
        const tipV = p.clone().addScaledVector(side, s * ll * 0.8).addScaledVector(cd, ll * 0.45).add(V(0, -ll * (0.3 + 0.25 * R()), 0)), md = p.clone().lerp(tipV, 0.5).add(V(0, ll * 0.09, 0)), wv = p2.clone().sub(p).normalize().multiplyScalar(w);
        c.copy(dk).lerp(lt, 0.25 + 0.6 * t + R() * 0.15).lerp(dry, old * (0.5 + R() * 0.5));
        for (const [q, kk] of [[p, 0.6], [md, 1], [tipV, 0.05]]) for (const sg of [-1, 1]) { pos.push(q.x + wv.x * kk * sg, q.y + wv.y * kk * sg, q.z + wv.z * kk * sg); uv.push(t, 0); col.push(c.r, c.g, c.b); }
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
      }
    }
    const fr = rawGeo(pos, idx, uv); fr.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const nuts = merge([0, 1, 2, 3].map(i => paint(new THREE.SphereGeometry(0.13, 10, 8).translate(top.x + Math.cos(i * 1.7) * 0.17, top.y - 0.12, top.z + Math.sin(i * 1.7) * 0.17), C('#6b4a26'))));
    const o2 = { decl: 'uniform float uTime; varying vec3 vOP;', vsPars: WIND, vsPos: `vec3 ip=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; float rr=length(position.xz-vec2(${top.x.toFixed(3)},${top.z.toFixed(3)})); vec2 gw=gust(ip.xz*.5,uTime)*rr*rr*.045; transformed+=vec3(gw.x,-abs(gw.x)*.4+sin(uTime*4.+ip.x*1.5+rr*2.)*.02*rr,gw.y);`, vsEnd: 'vOP=position;' };
    const fm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { ...o2, see: true, fsPars: 'uniform vec3 uSunDir,uSunCol; uniform float uNight;', fsEmissive: '{ vec3 Vw=normalize((vec4(normalize(-vViewPosition),0.)*viewMatrix).xyz); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*pow(max(dot(Vw,uSunDir),0.),3.)*.5*(1.-uNight); }' });
    const items = [];
    for (const [deg, d] of [[352, -6.4], [3, -7.6], [12, -5.9], [30, -6.8], [41, -8.2], [54, -6.2], [67, -7.2], [300, -6.6], [313, -8], [324, -6.1], [338, -7.8], [84, -6.4], [20, 8.2], [46, 9.5], [330, 9.2]]) { const p = spot(Path.sAtDeg(deg), d, V()); items.push([p.x, p.y, p.z, R() * TAU, 0.85 + R() * 0.45, tint(0.02)]); trees.push([p.x, p.y, p.z]); }
    place([{ geo: merge([wood, nuts]), mat: barkMat }, { geo: fr, mat: fm, depth: depthTwin(fm, o2), recv: false }], items);
  }
  function bushes() {
    const mk = (dk, lt, kind, fl) => {
      const blobs = [{ c: V(0, 0.36, 0), r: [0.62, 0.42, 0.58], n: 130, size: 0.3, col: [dk, lt] }, { c: V(0.45, 0.26, 0.2), r: [0.4, 0.3, 0.4], n: 60, size: 0.27, col: [dk, lt] }, { c: V(-0.4, 0.24, -0.22), r: [0.42, 0.28, 0.4], n: 60, size: 0.27, col: [dk, lt] }];
      if (fl) blobs.push({ c: V(0, 0.42, 0), r: [0.72, 0.46, 0.68], n: 40, size: 0.16, col: [fl, fl] });
      return { geo: foliageGeo(blobs), ...foliageMat(kind, 0.03), core: merge(blobs.slice(0, 3).map(b => paint(new THREE.SphereGeometry(1, 10, 7).scale(b.r[0] * 0.78, b.r[1] * 0.76, b.r[2] * 0.78).translate(b.c.x, b.c.y, b.c.z), dk.clone().lerp(lt, 0.22)))) };
    };
    const kinds = [mk(C('#334f22'), C('#8fa650'), 'leaf'), mk(C('#2b4d2a'), C('#6d9247'), 'leaf', C('#e0568f')), mk(C('#4d5f44'), C('#b3bd8a'), 'leaf')];
    const items = scatter(150, () => {
      const deg = R() * 360, inland = R() < 0.72, d = inland ? 6.2 + Math.pow(R(), 1.6) * 26 : -(4.6 + R() * 3.2); const p = spot(Path.sAtDeg(deg), d, V()); Path.near(p.x, p.z, o);
      if (Math.abs(o.d) < 4.4 || (!inland && p.y < 1.05)) return null;
      Terrain.normalAt(p.x, p.z, n); if (n.y < 0.7) return null;
      return [p.x, p.y - 0.05, p.z, R() * TAU, 0.6 + R() * 0.8, tint(0.04), 0, 0, 0.8 + R() * 0.4];
    }, 1.5);
    kinds.forEach((k, i) => place([{ geo: k.geo, mat: k.m, depth: k.d }, { geo: k.core, mat: barkMat }], items.filter((_, j) => j % 3 === i)));
  }
  function rocks() {
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), {
      decl: 'varying vec3 vWP;', vsEnd: 'vWP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;',
      fsColor: 'float rn=fbm3(vWP.xz*1.7+vWP.y*2.3); diffuseColor.rgb*=.62+.7*rn; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.07,.045),sst(.45,-.1,vWP.y)*.75); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.32,.16),sst(.55,.75,rn)*.4*sst(.6,1.4,vWP.y));',
    });
    const shapes = [0, 1, 2].map(k => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { _va.fromBufferAttribute(p, i); const q = 0.72 + 0.5 * vnoise(_va.x * 1.6 + k * 9 + 5, _va.y * 1.6 + _va.z * 1.3 + 7) + 0.14 * vnoise(_va.x * 4 + 3, _va.z * 4 + _va.y * 3); _va.multiplyScalar(q); p.setXYZ(i, _va.x, _va.y * 0.72, _va.z); } g.computeVertexNormals(); return g; });
    const items = [];
    for (let i = 0; i < 250; i++) {
      const deg = R() * 360, cl = Terrain.cliffK(deg); if (R() > 0.16 + cl) continue;
      const sh = Terrain.shoreK(deg), e = sh + (R() - 0.55) * (cl > 0.5 ? 7 : 4) + (cl > 0.5 ? 0.5 : 0), p = spot(Path.sAtDeg(deg), -e, V());
      Path.near(p.x, p.z, o); if (Math.abs(o.d) < 5.5 || p.y > 4.2) continue;
      const s = cl > 0.5 ? 0.3 + Math.pow(R(), 2.2) * 1.6 : 0.12 + Math.pow(R(), 2) * 0.5;
      items.push([p.x, p.y - s * 0.15, p.z, R() * TAU, s, C('#8d7f6d').lerp(C('#6d665c'), R()), (R() - 0.5) * 0.7, (R() - 0.5) * 0.7]);
    }
    for (let i = 0; i < 46; i++) { const deg = R() * 360, p = spot(Path.sAtDeg(deg), 5 + R() * 22, V()); if (isBlocked(p.x, p.z, 1)) continue; const s = 0.1 + Math.pow(R(), 2.4) * 0.7; items.push([p.x, p.y - s * 0.2, p.z, R() * TAU, s, C('#9c8f7c').lerp(C('#77705f'), R()), (R() - 0.5) * 0.5, (R() - 0.5) * 0.5]); }
    shapes.forEach((g, k) => place([{ geo: g, mat }], items.filter((_, i) => i % 3 === k)));
  }
  /** 草按镜头距离减密（实例顺序本就随机，减数量等于均匀抽稀） */
  function update() {
    for (const m of quality.meshes) {
      const d = camera.position.distanceTo(m.boundingSphere.center) - m.boundingSphere.radius;
      m.count = Math.max(1, Math.floor(m.userData.full * quality.grass * lerp(1, 0.34, smooth(14, 58, d))));
    }
  }
  return { update, grass, flowers, pines, cypresses, palms, bushes, rocks, blocked, quality, spot, scatter, place, foliageGeo, foliageMat, barkMat, trees };
})();
