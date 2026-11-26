const Terrain = (() => {
  const SIZE = 252, HN = 421, STEP = SIZE / (HN - 1), HALF = SIZE / 2;
  // 岸距与崖度随极角变化：崖度 0 为沙滩缓坡，1 为海崖
  const shoreK = track([[0, 19], [40, 20], [75, 15], [105, 12.5], [135, 13.5], [156, 24], [170, 27], [186, 21], [212, 12.5], [245, 11.5], [275, 13], [305, 16], [335, 19]], 360);
  const cliffK = track([[0, 0], [65, 0.02], [95, 0.25], [122, 0.75], [146, 1], [204, 1], [236, 0.8], [268, 0.35], [300, 0.06], [340, 0]], 360);
  const nr = {};
  const pads = []; // 需要整平的建筑地基 {x,z,r,y}
  function raw(x, z, o) {
    Path.near(x, z, nr);
    const deg = Path.degAt(x, z), d = nr.d, ry = nr.y, cl = cliffK(deg), shore = shoreK(deg) + (vnoise(x * 0.11 + 7, z * 0.11) - 0.5) * 3.4;
    if (o) { o.d = d; o.cliff = cl; o.s = nr.s; o.ry = ry; o.shore = shore; o.deg = deg; }
    const ad = Math.abs(d);
    let y;
    if (d > 0) { // 内陆：从路肩抬升成山丘
      const t = smooth(4.2, 46, d), hill = 10.5 + (fbm(x * 0.021 + 3, z * 0.021 - 5, 4) - 0.45) * 17;
      y = lerp(ry, Math.max(hill, ry + 1.5), t) + (fbm(x * 0.085, z * 0.085, 3) - 0.44) * 2.1 * smooth(4.5, 16, d);
      y += 0.35 * smooth(2.6, 5.5, d) * smooth(0.35, 0.65, vnoise(x * 0.16, z * 0.16));
    } else {
      const e = -d, tb = clamp((e - 3) / (shore - 3));
      let yb = lerp(ry - 0.05, 0, tb * tb * (1.9 - 0.9 * tb) * 0.6 + tb * 0.4);
      yb += (fbm(x * 0.17 + 11, z * 0.17, 3) - 0.42) * 0.75 * smooth(0, 0.3, tb) * smooth(1, 0.55, tb);
      const e0 = 5.2 + 2.2 * vnoise(x * 0.14 - 3, z * 0.14), tc = smooth(e0, Math.max(e0 + 4, shore - 0.8), e);
      let yc = lerp(ry + 0.3 * smooth(3, 6, e), 0.1, tc * tc * 0.35 + tc * 0.65);
      yc += (fbm(x * 0.42, z * 0.42, 4) - 0.46) * 3.1 * smooth(0, 0.25, tc) * smooth(1.05, 0.75, tc);
      if (e > shore) { yb = -(e - shore) * 0.085; yc = 0.1 - (e - shore) * 0.34 + (fbm(x * 0.4, z * 0.4, 3) - 0.46) * 1.6 * smooth(12, 0, e - shore); }
      y = lerp(yb, yc, cl);
    }
    y -= 0.05 * smooth(ROAD.half + 0.9, ROAD.half + 0.2, ad) ;
    for (const p of pads) { const q = Math.hypot(x - p.x, z - p.z); if (q < p.r + 5) y = lerp(p.y, y, smooth(p.r, p.r + 5, q)); }
    return Math.max(y, -6);
  }
  /** 在公路坐标 (角度, 横距) 处登记一块地基 */
  function addPad(deg, d, r, lift = 0) {
    const f = Path.at(Path.sAtDeg(deg), {}), x = f.x + f.nx * d, z = f.z + f.nz * d;
    const p = { x, z, r, y: raw(x, z) + lift, deg, d };
    pads.push(p);
    return p;
  }
  let H = null;
  const groundY = (x, z) => {
    const u = (x + HALF) / STEP, v = (z + HALF) / STEP;
    if (u < 0 || v < 0 || u >= HN - 1 || v >= HN - 1) return -6;
    const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * HN + i;
    return (H[k] * (1 - f) + H[k + 1] * f) * (1 - g) + (H[k + HN] * (1 - f) + H[k + HN + 1] * f) * g;
  };
  const normalAt = (x, z, out, e = 0.45) => out.set(groundY(x - e, z) - groundY(x + e, z), 2 * e, groundY(x, z - e) - groundY(x, z + e)).normalize();

  const terrDecl = 'varying vec3 vWP; varying vec3 vWN; varying vec2 vInfo;';
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 }), {
    decl: terrDecl,
    vsPars: 'attribute vec2 aInfo;',
    vsEnd: 'vWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normal; vInfo=aInfo;',
    fsPars: BUMP_FN,
    fsColor: /* glsl */`
      vec2 p=vWP.xz; float ad=abs(vInfo.x);
      float n1=fbm3(p*.9), n2=fbm3(p*.12+40.), n3=vnoise(p*6.5), n4=vnoise(p*23.);
      float yy=vWP.y+(n1-.45)*.6;
      float wSand=sst(1.32,.72,yy)*(1.-vInfo.y*.75)*step(vInfo.x,0.);
      float wRock=sst(.83,.62,vWN.y+(n1-.45)*.28)*sst(3.4,5.5,ad);
      float wDirt=sst(3.0,2.15,ad+(n1-.45)*1.5);
      vec3 grass=mix(vec3(.105,.155,.038),vec3(.235,.265,.075),sst(.28,.72,n2+(n3-.5)*.3));
      grass=mix(grass,vec3(.36,.31,.13),sst(.55,.8,fbm3(p*.23-13.))*.55);
      grass*=.82+.36*n4;
      vec3 sand=mix(vec3(.60,.47,.30),vec3(.74,.62,.43),n1)*(.93+.14*n4);
      float wet=sst(.34,.02,vWP.y+(n1-.5)*.18); sand=mix(sand,sand*vec3(.52,.49,.46),wet);
      float strata=fbm3(vec2(vWP.y*1.7+n1*1.6,(p.x+p.y)*.22));
      vec3 rock=mix(vec3(.20,.17,.14),vec3(.50,.43,.34),strata)*(.8+.4*n3);
      rock=mix(rock,vec3(.11,.12,.09),sst(.9,.1,vWP.y)*.65);
      vec3 dirt=mix(vec3(.34,.27,.18),vec3(.47,.39,.27),n3)*(.85+.3*n4);
      vec3 col=mix(grass,dirt,wDirt*.85); col=mix(col,sand,wSand); col=mix(col,rock,wRock);
      float gk=(1.-wSand)*(1.-wRock);
      diffuseColor.rgb=col;`,
    fsRough: 'roughnessFactor=mix(roughnessFactor,.42,wet*wSand);',
    fsNormal: 'float tf=fwidth(p.x)+fwidth(p.y); normal=bumpN(normal,-vViewPosition,mix(.5,n3,sst(.5,.06,tf))*.5+mix(.5,n4,sst(.14,.015,tf))*.3+strata*wRock*2.4,mix(.028,.16,wRock));',
  });
  const build = async () => {
    H = new Float32Array(HN * HN);
    for (let j = 0; j < HN; j++) {
      for (let i = 0; i < HN; i++) H[j * HN + i] = raw(-HALF + i * STEP, -HALF + j * STEP);
      if (j % 32 === 31) await nextFrame();
    }
    // 主网格（公路走廊内压低，由专用条带补上）
    const G0 = 211, st = SIZE / (G0 - 1), pos = [], nor = [], info = [], idx = [], o = {}, nn = V();
    const below = [];
    for (let j = 0; j < G0; j++) for (let i = 0; i < G0; i++) {
      const x = -HALF + i * st, z = -HALF + j * st;
      const y = raw(x, z, o), ad = Math.abs(o.d);
      normalAt(x, z, nn, 0.8);
      pos.push(x, y - 0.55 * smooth(9, 7, ad), z); nor.push(nn.x, nn.y, nn.z); info.push(o.d, o.cliff);
      below.push(y < -3.6 || ad < 5.2);
    }
    for (let j = 0; j < G0 - 1; j++) for (let i = 0; i < G0 - 1; i++) {
      const a = j * G0 + i, b = a + 1, c = a + G0, d = c + 1;
      if (below[a] && below[b] && below[c] && below[d]) continue; // 路面下方与深海省略
      idx.push(a, c, b, b, c, d);
    }
    // 走廊条带：|d| ∈ [1.9, 9.2]
    const cols = [1.9, 2.15, 2.5, 3, 3.6, 4.3, 5.1, 6, 7, 8, 9.2], S = 960, f = {};
    for (const sd of [-1, 1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= S; i++) {
        Path.at((i / S) * Path.L, f);
        for (const c of cols) {
          const d = c * sd, x = f.x + f.nx * d, z = f.z + f.nz * d, y = raw(x, z, o);
          normalAt(x, z, nn, 0.4);
          pos.push(x, c < 2 ? f.y - 0.12 : y, z); nor.push(nn.x, nn.y, nn.z); info.push(d, o.cliff);
        }
      }
      const W = cols.length;
      for (let i = 0; i < S; i++) for (let k = 0; k < W - 1; k++) {
        const a = base + i * W + k, b = a + 1, c = a + W, d = c + 1;
        sd > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2));
    g.setIndex(idx);
    const m = new Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
  };
  /** 高度图纹理：供海面着色器求水深 */
  const heightTexture = () => {
    const d = new Uint16Array(HN * HN);
    for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(H[i]);
    const t = new THREE.DataTexture(d, HN, HN, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };
  return { raw, addPad, build, groundY, normalAt, heightTexture, SIZE, shoreK, cliffK };
})();

/* —— 公路 —— */
const Road = (() => {
  const zebraS = Path.sAtDeg(26); // “鹈鹕过街”斑马线（pelican crossing）
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), {
    uniforms: { uZebra: { value: zebraS } },
    decl: 'varying vec2 vRd; varying vec3 vWP;',
    vsEnd: 'vRd=uv; vWP=(modelMatrix*vec4(transformed,1.)).xyz;',
    fsPars: BUMP_FN + 'uniform float uZebra;',
    fsColor: /* glsl */`
      vec2 q=vWP.xz; float s=vRd.x, d=vRd.y, ad=abs(d), px=fwidth(d)+.004;
      float fw=fwidth(q.x)+fwidth(q.y), k1=sst(.035,.004,fw), k2=sst(.12,.015,fw);
      float g1=mix(.5,vnoise(q*90.),k1), g2=mix(.5,vnoise(q*27.),k2), g3=fbm3(q*.55);
      vec3 base=mix(vec3(.118,.112,.108),vec3(.175,.162,.15),g3)*(.8+.28*g1+.16*g2);
      // 轮迹磨亮与补丁
      float wt=(ad-.8)*2.6; base*=1.+.1*exp(-wt*wt);
      float pat=step(.79,vnoise(vec2(floor(s/6.5)*3.1,floor(d/1.1)*7.7)))*step(.15,fract(s/6.5))*step(fract(s/6.5),.72);
      base=mix(base,base*.8,pat);
      float crack=sst(.018,.0,abs(fbm3(q*.9+7.)-.5))*sst(.55,.75,fbm3(q*.2+3.)); base*=1.-.5*crack;
      float wear=sst(.18,.62,fbm3(q*2.3)+.22*g2);
      float edge=1.-sst(.055,.055+px,abs(ad-1.74));
      float dash=(1.-sst(.05,.05+px,ad))*sst(.0,.04,fract(s/3.6)-.02)*sst(.46,.42,fract(s/3.6));
      float zs=s-uZebra; float zeb=step(0.,zs)*step(zs,3.2)*step(ad,1.62)*sst(.5-px,.5+px,fract(d/.62+.25)+.12);
      float stopL=step(ad,1.62)*(step(abs(zs+.9),.11)+step(abs(zs-4.1),.11));
      dash*=1.-step(-1.2,zs)*step(zs,4.4);
      float line=clamp(edge+dash+zeb+stopL,0.,1.)*(.35+.65*wear);
      vec3 col=mix(base,vec3(.80,.76,.68)*(.9+.15*g1),line*.92);
      // 路缘积沙
      float sandy=sst(1.45,2.1,ad+(g3-.45)*.9)*(.45+.3*g2);
      col=mix(col,vec3(.46,.37,.25)*(.85+.3*g1),sandy*.8);
      diffuseColor.rgb=col;`,
    fsRough: 'roughnessFactor=mix(.93,.74,line)-.1*sst(.5,.8,g3);',
    fsNormal: 'normal=bumpN(normal,-vViewPosition,(g1*.5+g2*.5)*(1.-.7*line),.0042);',
  });
  const build = () => {
    const cols = [-2.05, -1.9, -1.3, -0.65, 0, 0.65, 1.3, 1.9, 2.05], S = 1200, pos = [], nor = [], uv = [], idx = [], f = {};
    for (let i = 0; i <= S; i++) {
      const s = (i / S) * Path.L; Path.at(s, f);
      for (const d of cols) {
        const ad = Math.abs(d);
        pos.push(f.x + f.nx * d, f.y - 0.012 * d * d * 0.35 - (ad > 2 ? 0.07 : 0), f.z + f.nz * d);
        _va.set(-f.slope * f.tx + f.nx * 0.0084 * d, 1, -f.slope * f.tz + f.nz * 0.0084 * d).normalize();
        nor.push(_va.x, _va.y, _va.z); uv.push(s, d);
      }
    }
    const W = cols.length;
    for (let i = 0; i < S; i++) for (let k = 0; k < W - 1; k++) { const a = i * W + k, b = a + 1, c = a + W, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
  };
  return { build, zebraS };
})();
