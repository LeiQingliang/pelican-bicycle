const { Vector2, Vector3, Vector4, Matrix4, Quaternion, Color, Group, Mesh } = THREE;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const C = hex => new Color(hex);
const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const mod = (x, m) => ((x % m) + m) % m;
const wrapPi = a => mod(a + PI, TAU) - PI;
const bump = (x, c, w) => Math.exp(-((x - c) * (x - c)) / (w * w));
/** 可复现的伪随机数（mulberry32），保证每次打开场景布局一致 */
const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash2 = (x, y) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y);
  let f = x - i, g = y - j;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), f), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), f), g);
};
const fbm = (x, y, oct = 4) => {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x, y);
    const nx = 1.6 * x + 1.2 * y + 17.3;
    y = -1.2 * x + 1.6 * y + 9.1; x = nx; a *= 0.5;
  }
  return s;
};
/** 分段关键帧：keys = [[x, v], ...]，平滑插值；period 给出时按周期处理 */
const track = (keys, period) => x => {
  const n = keys.length;
  if (period) x = mod(x - keys[0][0], period) + keys[0][0];
  let i = 0;
  while (i < n - 1 && keys[i + 1][0] <= x) i++;
  const a = keys[i], b = i < n - 1 ? keys[i + 1] : period ? [keys[0][0] + period, keys[0][1]] : a;
  return a === b ? a[1] : lerp(a[1], b[1], smooth(a[0], b[0], x));
};
/** 二阶弹簧（半隐式欧拉，自动细分步长） */
class Spring {
  constructor(value = 0, freq = 3, damping = 0.35) { this.x = value; this.v = 0; this.freq = freq; this.damping = damping; }
  step(target, dt, force = 0) {
    const w = TAU * this.freq, n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (w * w * (target - this.x) - 2 * this.damping * w * this.v + force) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/* —— 全局共享 uniform：所有自定义着色器引用同一份 —— */
const G = {
  uTime: { value: 0 },
  uSunDir: { value: V(0.5, 0.5, 0.5) },
  uSunCol: { value: C('#ffffff') },
  uZenith: { value: C('#4080c0') },
  uMid: { value: C('#a0c4e0') },
  uHorizon: { value: C('#ffddaa') },
  uGlow: { value: C('#ffaa66') },
  uGround: { value: C('#556655') },
  uNight: { value: 0 },
  uMoonDir: { value: V(0, 0.6, -0.8) },
  uWind: { value: new Vector2(1, 0.3) },
  uRider: { value: V() },
  uCloud: { value: 0.5 },
};

/** 内置阶跃函数在 edge0 ≥ edge1 时结果未定义，这里用显式写法，正反两个方向都安全 */
const GLSL_SST = 'float sst(float a,float b,float x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }\n';
const GLSL_NOISE = GLSL_SST + /* glsl */`
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float vnoise3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return s; }
float fbm3(vec2 p){ float s=0.,a=.5; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return s; }
`;

/** 视线穿透：处在镜头与骑手连线锥体内的片元按点阵淡出，主角永远不会被树或灯柱挡死 */
const GLSL_SEE = /* glsl */`{
  vec3 pv=-vViewPosition, rv=(viewMatrix*vec4(uRider+vec3(0.,1.,0.),1.)).xyz; float st=dot(pv,rv)/max(dot(rv,rv),1e-3);
  if(st>.01 && st<.93){ float sr=mix(.3,1.2,st); if(hash12(gl_FragCoord.xy*.71)>sst(sr*.7,sr*1.3,length(pv-rv*st))+sst(.86,.93,st)) discard; }
}`;
/**
 * 给内置材质注入代码。可选片段：
 *  vsPars/vsNormal/vsPos/vsEnd（顶点），fsPars/fsColor/fsRough/fsNormal/fsEmissive/fsLight/fsOut（片元）；see 开启视线穿透
 */
function patch(mat, o) {
  mat.onBeforeCompile = sh => {
    for (const k in G) sh.uniforms[k] = G[k];
    if (o.uniforms) Object.assign(sh.uniforms, o.uniforms);
    const decl = o.decl || '';
    let vs = sh.vertexShader, fs = sh.fragmentShader;
    vs = vs.replace('#include <common>', `#include <common>\n${decl}\n${GLSL_NOISE}\n${o.vsPars || ''}`);
    fs = fs.replace('#include <common>', `#include <common>\n${decl}\n${GLSL_NOISE}\n${o.fsPars || ''}`);
    if (o.see) fs = fs.replace('#include <common>', '#include <common>\nuniform vec3 uRider;').replace('#include <color_fragment>', `${GLSL_SEE}\n#include <color_fragment>`);
    if (o.vsNormal) vs = vs.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vsNormal}`);
    if (o.vsPos) vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vsPos}`);
    if (o.vsEnd) vs = vs.replace('#include <fog_vertex>', `#include <fog_vertex>\n${o.vsEnd}`);
    if (o.fsColor) fs = fs.replace('#include <color_fragment>', `#include <color_fragment>\n${o.fsColor}`);
    if (o.fsRough) fs = fs.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.fsRough}`);
    if (o.fsNormal) fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.fsNormal}`);
    if (o.fsEmissive) fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.fsEmissive}`);
    if (o.fsLight) fs = fs.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${o.fsLight}`);
    if (o.fsOut) fs = fs.replace('#include <opaque_fragment>', `${o.fsOut}\n#include <opaque_fragment>`);
    sh.vertexShader = vs; sh.fragmentShader = fs;
  };
  const key = JSON.stringify([o.see, o.decl, o.vsPars, o.vsNormal, o.vsPos, o.vsEnd, o.fsPars, o.fsColor, o.fsRough, o.fsNormal, o.fsEmissive, o.fsLight, o.fsOut]);
  mat.customProgramCacheKey = () => key;
  return mat;
}
/** 让阴影深度材质与主材质使用相同的顶点动画 */
function depthTwin(mat, o, extra = {}) {
  const d = new THREE.MeshDepthMaterial({ side: mat.side, ...extra });
  return patch(d, { uniforms: o.uniforms, decl: o.decl, vsPars: o.vsPars, vsPos: o.vsPos, fsPars: o.fsDepthPars, fsColor: o.fsDepth });
}
/** 以高度场函数做凹凸：代码里给出 float 高度 h，按屏幕空间导数扰动法线 */
const BUMP_FN = /* glsl */`
vec3 bumpN(vec3 N, vec3 P, float h, float k){
  vec3 dpx=dFdx(P), dpy=dFdy(P); float hx=dFdx(h)*k, hy=dFdy(h)*k;
  vec3 r1=cross(dpy,N), r2=cross(N,dpx); float det=dot(dpx,r1);
  vec3 g=sign(det)*(hx*r1+hy*r2); return normalize(abs(det)*N-g);
}`;

/* —— 几何工具 —— */
const _m4 = new Matrix4(), _q = new Quaternion(), _qa = new Quaternion(), _va = V(), _vb = V(), _vc = V(), _vd = V(), _ve = V();
const UP = V(0, 1, 0);

/** 统一属性后合并；传入 [geo, ...]，缺少的 uv/color 自动补齐 */
function merge(list) {
  const geos = list.filter(Boolean);
  const hasColor = geos.some(g => g.attributes.color);
  for (const g of geos) {
    const n = g.attributes.position.count;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (hasColor && !g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (!g.index) g.setIndex([...Array(n).keys()]);
    g.morphAttributes = {};
  }
  return geos.length === 1 ? geos[0] : THREE.mergeGeometries(geos, false);
}
/** 给几何体刷顶点色：color 可以是 Color 或 (x,y,z,nx,ny,nz,i)=>Color */
function paint(g, color) {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 3), c = new Color();
  for (let i = 0; i < p.count; i++) {
    if (typeof color === 'function') c.copy(color(p.getX(i), p.getY(i), p.getZ(i), n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0, i));
    else c.copy(color);
    a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const at = (g, x = 0, y = 0, z = 0) => g.translate(x, y, z);
const rot = (g, x = 0, y = 0, z = 0) => { if (x) g.rotateX(x); if (y) g.rotateY(y); if (z) g.rotateZ(z); return g; };
/** 两点间圆柱 / 圆台 */
function rod(a, b, r0, r1 = r0, seg = 14, caps = true) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, !caps);
  g.translate(0, len / 2, 0);
  g.applyMatrix4(_m4.compose(a, _q.setFromUnitVectors(UP, _va.subVectors(b, a).normalize()), _vb.set(1, 1, 1)));
  return g;
}
/**
 * 沿曲线放样：pts 为折线采样点，rad(t,i) 返回半径或 [横向, 竖向] 半径。
 * 使用平行移动标架，避免 Frenet 翻转；两端自动收口。
 */
function loft(pts, rad, { seg = 14, closed = false, cap = true, up = null } = {}) {
  const n = pts.length, rows = closed ? n + 1 : n, pos = [], nor = [], uv = [], idx = [];
  const T = [], N = [], B = [];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? mod(i - 1, n) : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    T.push(b.clone().sub(a).normalize());
  }
  const n0 = up ? up.clone() : Math.abs(T[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  N.push(n0.addScaledVector(T[0], -n0.dot(T[0])).normalize());
  for (let i = 1; i < n; i++) {
    const q = new Quaternion().setFromUnitVectors(T[i - 1], T[i]);
    const m = N[i - 1].clone().applyQuaternion(q);
    N.push(m.addScaledVector(T[i], -m.dot(T[i])).normalize());
  }
  if (closed) { // 摊平首尾扭转
    const q = new Quaternion().setFromUnitVectors(T[n - 1], T[0]), e = N[n - 1].clone().applyQuaternion(q);
    let tw = Math.acos(clamp(e.dot(N[0]), -1, 1)); if (e.clone().cross(N[0]).dot(T[0]) < 0) tw = -tw;
    for (let i = 1; i < n; i++) N[i].applyAxisAngle(T[i], (tw * i) / n);
  }
  for (let i = 0; i < n; i++) B.push(T[i].clone().cross(N[i]));
  for (let i = 0; i < rows; i++) {
    const k = closed ? i % n : i, t = i / (rows - 1), r = rad(t, k), rx = Array.isArray(r) ? r[0] : r, ry = Array.isArray(r) ? r[1] : r;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
      pos.push(pts[k].x + B[k].x * c * rx + N[k].x * s * ry, pts[k].y + B[k].y * c * rx + N[k].y * s * ry, pts[k].z + B[k].z * c * rx + N[k].z * s * ry);
      _va.copy(B[k]).multiplyScalar(c / Math.max(rx, 1e-4)).addScaledVector(N[k], s / Math.max(ry, 1e-4)).normalize();
      nor.push(_va.x, _va.y, _va.z); uv.push(t, j / seg);
    }
  }
  const W = seg + 1;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  if (cap && !closed) for (const e of [0, n - 1]) {
    const base = pos.length / 3, s = e ? 1 : -1;
    pos.push(pts[e].x, pts[e].y, pts[e].z); nor.push(T[e].x * s, T[e].y * s, T[e].z * s); uv.push(e ? 1 : 0, 0.5);
    for (let j = 0; j <= seg; j++) { const o = (e * W + j) * 3; pos.push(pos[o], pos[o + 1], pos[o + 2]); nor.push(T[e].x * s, T[e].y * s, T[e].z * s); uv.push(e ? 1 : 0, 0.5); }
    for (let j = 0; j < seg; j++) e ? idx.push(base, base + j + 2, base + j + 1) : idx.push(base, base + j + 1, base + j + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** Catmull-Rom 采样控制点 */
const spline = (ctrl, n = 32, closed = false) => {
  const c = new THREE.CatmullRomCurve3(ctrl, closed, 'centripetal');
  return closed ? [...Array(n)].map((_, i) => c.getPoint(i / n)) : c.getPoints(n - 1);
};
const tube = (ctrl, r, n = 24, seg = 10, closed = false) => loft(spline(ctrl, n, closed), typeof r === 'function' ? r : () => r, { seg, closed });
/** 旋转体（绕 Z 轴），profile = [[半径, z], ...] */
function latheZ(profile, seg = 64) {
  const g = new THREE.LatheGeometry(profile.map(p => new Vector2(Math.max(p[0], 0), p[1])), seg);
  return g.rotateX(PI / 2);
}
/** 圆角长方体：把分段盒子的边缘顶点投到圆角面上 */
function roundBox(w, h, d, r = 0.02, s = 3) {
  const k = 2 * s + 1, g = new THREE.BoxGeometry(w, h, d, k, k, k), p = g.attributes.position, n = g.attributes.normal;
  const half = [w / 2, h / 2, d / 2], remap = (x, hf) => { // 均匀网格 → 仅在圆角带内加密
    const i = Math.round(((x / hf + 1) / 2) * k);
    return i <= s ? -hf + (r * i) / s : hf - (r * (k - i)) / s;
  };
  for (let i = 0; i < p.count; i++) {
    const q = [p.getX(i), p.getY(i), p.getZ(i)].map((x, a) => remap(x, half[a]));
    const c = q.map((x, a) => clamp(x, -half[a] + r, half[a] - r));
    _va.set(q[0] - c[0], q[1] - c[1], q[2] - c[2]).normalize();
    n.setXYZ(i, _va.x, _va.y, _va.z);
    p.setXYZ(i, c[0] + _va.x * r, c[1] + _va.y * r, c[2] + _va.z * r);
  }
  return g;
}
/** 仅由位置 + 索引建几何并求法线 */
function rawGeo(pos, idx, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/**
 * 解析两骨 IK：已知 a→c 与两段长度、极向量，求中间关节。
 * 返回中间关节位置；目标超出长度时自动夹到可达范围（由 reach 反馈）。
 */
function ik2(a, c, l1, l2, pole, out) {
  _vc.subVectors(c, a);
  const raw = _vc.length(), d = clamp(raw, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  _vc.divideScalar(raw || 1);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _vd.copy(pole).addScaledVector(_vc, -pole.dot(_vc)).normalize();
  out.copy(a).addScaledVector(_vc, x).addScaledVector(_vd, h);
  return raw / (l1 + l2);
}
const nextFrame = () => new Promise(r => setTimeout(r, 0));
