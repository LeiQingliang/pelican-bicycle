const stage = document.getElementById('stage');
const canvas = document.createElement('canvas');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
if (!gl) {
  showRenderIssue('三维骑行需要 WebGL 2。请启用浏览器的图形加速，或在支持 WebGL 2 的浏览器中打开。');
  return;
}
const hdr = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuName = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
const softwareGPU = /SwiftShader|llvmpipe|Basic Render/i.test(gpuName);
const touchDevice = matchMedia('(pointer: coarse)').matches;
const sampleCounts = hdr ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) : null;
const useMSAA = !softwareGPU && !touchDevice && sampleCounts && sampleCounts.includes(4);
const options = { canvas, context: gl, antialias: Boolean(useMSAA) };
if (hdr) options.outputBufferType = THREE.HalfFloatType;
const renderer = new THREE.WebGLRenderer(options);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
stage.appendChild(renderer.domElement);
let contextLost = false, started = false, pageAway = false;
const sceneActivity = new EventTarget();
const sceneAvailable = () => !contextLost && !pageAway && !document.hidden;
const notifySceneActivity = () => sceneActivity.dispatchEvent(new Event('change'));
document.addEventListener('visibilitychange', notifySceneActivity);
window.addEventListener('pagehide', () => { pageAway = true; notifySceneActivity(); });
window.addEventListener('pageshow', () => { pageAway = false; notifySceneActivity(); });
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
  renderer.setAnimationLoop(null);
  showRenderIssue('图形连接已中断。恢复连接后将继续本次骑行。');
  notifySceneActivity();
});
canvas.addEventListener('webglcontextrestored', () => {
  if (!started) { location.reload(); return; }
  contextLost = false;
  try {
    // The browser released these GPU handles with the old context.
    // Dropping this wrapper also avoids disposing its stale framebuffer in the new one.
    envRT = null;
    scene.environment = null;
    Atmos.st.lastEnv = -Infinity;
    Atmos.refreshEnvironment(true);
    Quality.resize();
    // Restore GPU resources without advancing the ride or resetting its controls.
    renderer.render(scene, camera);
    showScene();
    notifySceneActivity();
  } catch (error) {
    contextLost = true;
    console.error(error);
    showRenderIssue('图形连接已恢复，但场景需要重新载入。');
  }
});
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.08, 4200);
scene.fog = new THREE.FogExp2('#ffffff', 0.0016);

/* —— 天空着色：天穹、海面反射、雾色共用同一函数，保证海天衔接无缝 —— */
const GLSL_SKY_DECL = /* glsl */`
uniform vec3 uSunDir,uSunCol,uZenith,uMid,uHorizon,uGlow,uGround,uMoonDir; uniform float uNight,uTime,uCloud;
`;
const GLSL_SKY = /* glsl */`
vec3 skyBase(vec3 d){
  float h=max(d.y,0.);
  vec3 c=mix(uHorizon,uMid,sst(0.,.20,h)); c=mix(c,uZenith,1.-exp(-max(h-.02,0.)*2.5));
  float sd=max(dot(d,uSunDir),0.), hz=exp(-h*5.);
  float az=max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz+1e-5)),0.);
  c+=uGlow*(pow(az,6.)*hz*.30+pow(sd,10.)*.2+pow(sd,70.)*.5)*(1.-uNight);
  c+=vec3(.2,.27,.42)*pow(max(dot(d,uMoonDir),0.),24.)*.32*uNight;
  return c;
}
`;
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  uniforms: { ...G, uEnv: { value: 0 } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir=(modelMatrix*vec4(position,0.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.999999; }',
  fragmentShader: /* glsl */`
    varying vec3 vDir; uniform float uEnv; ${GLSL_SKY_DECL}${GLSL_NOISE}${GLSL_SKY}
    float cloudD(vec2 p){
      vec2 w=vec2(fbm3(p*.7+3.1),fbm3(p*.7-7.7))-.5;
      return fbm(p+w*.9);
    }
    float stars(vec3 d){
      vec3 q=d*150.; vec3 i=floor(q), f=fract(q)-.5; float h=hash13(i);
      if(h<.972) return 0.;
      vec3 o=(vec3(hash13(i+3.),hash13(i+5.),hash13(i+9.))-.5)*.5;
      float tw=.65+.35*sin(uTime*(1.+h*3.)+h*600.);
      return sst(.16,0.,length(f-o))*tw*(.3+1.6*pow(fract(h*331.),5.));
    }
    void main(){
      vec3 d=normalize(vDir); vec3 c=skyBase(d);
      if(d.y<0.){ c=mix(c,uGround,sst(0.,-.12,d.y)); }
      float sd=dot(d,uSunDir);
      if(d.y>-.02 && uEnv<.5){
        c+=stars(d)*uNight*sst(-.02,.25,d.y)*1.5;
        // 月亮：带月海斑驳的圆盘
        vec3 mr=normalize(cross(uMoonDir,vec3(0.,1.,0.))), mu=cross(mr,uMoonDir);
        vec2 m=vec2(dot(d,mr),dot(d,mu))/.03; float ml=length(m);
        if(dot(d,uMoonDir)>0.&&ml<1.2){ float disc=sst(1.02,.96,ml); float mare=.72+.5*fbm3(m*1.7+4.); c=mix(c,vec3(1.35,1.38,1.3)*mare,disc*uNight); }
        // 太阳圆盘
        c+=uSunCol*sst(.99955,.99985,sd)*26.*(1.-uNight);
      }
      // 云：两层域扭曲 fbm，向太阳方向偏移采样得到受光面
      float up=d.y+.06;
      if(up>0.){
        vec2 wind=vec2(uTime*.0042,uTime*.0016);
        vec2 p=d.xz/(d.y+.16)*.98; float cov=mix(.64,.42,uCloud);
        float n=cloudD(p+wind), a=sst(cov,cov+.24,n);
        vec2 sdir=normalize(uSunDir.xz+1e-4)*.16;
        float n2=cloudD(p+wind+sdir), lit=clamp((n-n2)*2.6+.55,0.,1.);
        float hi=sst(.52,.86,fbm(vec2(p.x*.5+9.,p.y*1.9)+wind*1.7))*.35;
        float fade=sst(.0,.16,d.y);
        vec3 shade=mix(uMid*.72,uHorizon*.62+uGlow*.14,.42);
        vec3 bright=mix(vec3(1.),uSunCol,.5)*1.22+uGlow*pow(max(sd,0.),6.)*.8;
        vec3 cc=mix(shade,bright,lit*lit*(1.-.3*a)+.1);
        cc=mix(cc,uZenith*.8+vec3(.015,.02,.035),uNight*.93);
        c=mix(c,cc,a*fade*.92);
        c=mix(c,mix(bright,uHorizon,.4)*(1.-uNight*.9),hi*fade*(1.-a));
        // 薄云逆光镶边
        c+=uSunCol*pow(max(sd,0.),40.)*a*(1.-a)*1.6*(1.-uNight);
      }
      gl_FragColor=vec4(c,1.);
    }`,
});
const sky = new Mesh(new THREE.SphereGeometry(3600, 48, 32), skyMat);
sky.frustumCulled = false; sky.renderOrder = 5; // 不透明物体之后再画，被遮挡的天空像素直接跳过
scene.add(sky);

/* —— 双级太阳阴影：近级紧贴鹈鹕（约 0.5cm/纹素），远级覆盖周边树木房屋 —— */
{
  const k = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[k];
  const a = 'float viewDepth = vSunShadowWorldPosition.w;', b = 'if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {', c = 'sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition';
  const d = 'sunLightShadow.shadowBias,';
  for (const t of [a, b, c, d]) if (!src.includes(t)) throw new Error('阴影着色器结构与预期不符：' + t);
  THREE.ShaderChunk[k] = src.replace(a, '').replace(c, 'sc').replace(d, 'sunLightShadow.shadowBias * ( i == 0 ? 1.0 : 3.0 ),').replace(b, `
    vec4 sc = sunShadowMatrix[ cascadeOffset + i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias * ( i == 0 ? 1.0 : 11.0 ), 1.0 );
    vec2 lc = abs( vec2( sc.x * 2.0 - float( i ), sc.y ) * 2.0 - 1.0 );
    float viewDepth = max( lc.x, lc.y );
    if ( viewDepth < cascade.y ) {`);
}
/** 远级视锥：跳过只需近级阴影的物体（鹈鹕与自行车）；低画质下整级留空（深度全 1，即全部受光） */
class FarFrustum extends THREE.Frustum {
  off = false;
  intersectsObject(o) { return this.off || o.userData.nearShadow ? false : super.intersectsObject(o); }
}
class RiderSunShadow extends THREE.LightShadow {
  constructor() {
    super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 100));
    this.isSunLightShadow = true;
    this.mapSize.set(2048, 2048);
    this._viewportCount = 2;
    this._frameExtents.set(2, 1);
    this._viewports = [new Vector4(0, 0, 1, 1), new Vector4(1, 0, 1, 1)];
    this._cameras = [new THREE.OrthographicCamera(), new THREE.OrthographicCamera()];
    this._matrices = [new Matrix4(), new Matrix4()];
    this._frustums = [new THREE.Frustum(), new FarFrustum()];
    this._cascadeData = [new Vector4(0, 0.985, 0.84, 0), new Vector4(0, 0.985, 0.84, 0)];
    this.focus = V();
    this.half = [5.2, 58];
    this.depth = [34, 120];
  }
  /** 低画质只保留近级：级数须恒为 2（着色器数组长度固定），所以只让远级不收物体 */
  set cascades(n) { this._frustums[1].off = n < 2; }
  getCamera(i = 0) { return this._cameras[i]; }
  getMatrix(i = 0) { return this._matrices[i]; }
  getFrustum(i = 0) { return this._frustums[i]; }
  updateMatrices(light) {
    const dir = _va.setFromMatrixPosition(light.matrixWorld).normalize();
    _m4.lookAt(dir, _vb.set(0, 0, 0), UP);
    _q.setFromRotationMatrix(_m4); _qa.copy(_q).invert();
    for (let i = 0; i < 2; i++) {
      const cam = this._cameras[i], h = this.half[i], texel = (2 * h) / this.mapSize.x;
      const p = _vc.copy(this.focus).applyQuaternion(_qa); // 光空间对齐纹素网格，避免阴影游动
      p.x = Math.round(p.x / texel) * texel; p.y = Math.round(p.y / texel) * texel;
      p.z += this.depth[i];
      cam.position.copy(p.applyQuaternion(_q)); cam.quaternion.copy(_q);
      cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h; cam.near = 0.5; cam.far = this.depth[i] * 2;
      cam.coordinateSystem = this.camera.coordinateSystem; cam._reversedDepth = this.camera.reversedDepth;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
    }
  }
}
class RiderSun extends THREE.Light {
  constructor() {
    super('#ffffff', 3);
    this.isSunLight = true; this.type = 'SunLight';
    this.position.set(0, 1, 0);
    this.shadow = new RiderSunShadow();
    this.shadow.bias = -0.00022; this.shadow.normalBias = 0.011; this.shadow.radius = 2.1;
  }
}
const sun = new RiderSun();
sun.castShadow = true;
scene.add(sun);
const hemi = new THREE.HemisphereLight('#ffffff', '#777766', 0.25);
scene.add(hemi);

/* —— 环境反射：把天空单独渲到 PMREM —— */
const pmrem = hdr ? new THREE.PMREMGenerator(renderer) : null;
const envScene = new THREE.Scene();
const envSkyMat = skyMat.clone();
envSkyMat.uniforms = { ...G, uEnv: { value: 1 } };
envScene.add(new Mesh(new THREE.SphereGeometry(50, 32, 24), envSkyMat));
let envRT = null;

/* —— 昼夜关键帧 —— */
const Atmos = (() => {
  const K = [ // 时刻, 天顶, 中天, 地平, 日晕, 地面反弹, 主光色, 主光强, 环境强度, 雾密度, 曝光, 夜
    [0.0, '#060d20', '#0c1936', '#132447', '#000000', '#0a101c', '#a9c2ff', 0.85, 1.0, 0.0011, 1.38, 1],
    [4.6, '#0c1838', '#182550', '#2a3058', '#120810', '#10151f', '#a9c2ff', 0.75, 0.95, 0.0013, 1.3, 0.95],
    [5.5, '#2a3f78', '#7a7aa6', '#d98f7c', '#b8584a', '#2c2c33', '#ff9a70', 0.5, 0.85, 0.0017, 1.08, 0.35],
    [6.3, '#3f74bd', '#9dbbd8', '#ffbf8e', '#ff8f52', '#5a5348', '#ffb27c', 1.9, 0.82, 0.0019, 0.96, 0],
    [8.0, '#2f7fd2', '#86bbe6', '#d3e6ee', '#ffd8a8', '#6b6a58', '#ffe6c4', 3.0, 0.78, 0.0015, 0.86, 0],
    [12.0, '#1f70d0', '#72b2ea', '#c2e2f4', '#fff2dd', '#74765f', '#fff6e8', 3.5, 0.76, 0.0012, 0.8, 0],
    [15.5, '#2674cc', '#7cb6e4', '#d2e3e6', '#ffe6bd', '#7d7660', '#ffeccb', 3.7, 0.86, 0.0012, 0.86, 0],
    [17.2, '#2f74c4', '#8fbfe0', '#f2d5ab', '#ffc483', '#7c6f52', '#ffd6a0', 3.7, 0.92, 0.0013, 0.92, 0],
    [18.3, '#3f69b0', '#a9b7cc', '#ffb87c', '#ff9550', '#6b5844', '#ffae68', 3.1, 0.95, 0.0015, 0.98, 0],
    [19.0, '#3a5296', '#a98aa6', '#ff8f60', '#ff6a36', '#473b36', '#ff7f48', 1.5, 0.86, 0.0018, 1.02, 0.04],
    [19.8, '#22316b', '#5d4d85', '#c0648a', '#c8434a', '#262633', '#e0707a', 0.35, 0.9, 0.0016, 1.12, 0.35],
    [20.8, '#0f1c42', '#1f2856', '#3b3c6a', '#2a1020', '#141824', '#a9c2ff', 0.7, 1.0, 0.0013, 1.3, 0.9],
    [22.0, '#060d20', '#0c1936', '#132447', '#000000', '#0a101c', '#a9c2ff', 0.85, 1.0, 0.0011, 1.38, 1],
    [24.0, '#060d20', '#0c1936', '#132447', '#000000', '#0a101c', '#a9c2ff', 0.85, 1.0, 0.0011, 1.38, 1],
  ].map(k => ({ t: k[0], zen: C(k[1]), mid: C(k[2]), hor: C(k[3]), glow: C(k[4]), gnd: C(k[5]), sun: C(k[6]), sunI: k[7], env: k[8], fog: k[9], exp: k[10], night: k[11] }));
  const AZ0 = 0.42; // 正午太阳方位（世界 XZ 极角）
  const st = { tod: 17.2, elev: 0, night: 0, lamp: 0, lastEnv: -99, sunI: 3 };
  const dirOf = (el, az, out) => out.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  function update(tod) {
    st.tod = tod = mod(tod, 24);
    let i = 0;
    while (i < K.length - 2 && K[i + 1].t <= tod) i++;
    const a = K[i], b = K[i + 1], f = clamp((tod - a.t) / (b.t - a.t));
    G.uZenith.value.lerpColors(a.zen, b.zen, f); G.uMid.value.lerpColors(a.mid, b.mid, f); G.uHorizon.value.lerpColors(a.hor, b.hor, f);
    G.uGlow.value.lerpColors(a.glow, b.glow, f); G.uGround.value.lerpColors(a.gnd, b.gnd, f);
    sun.color.lerpColors(a.sun, b.sun, f); G.uSunCol.value.copy(sun.color);
    st.night = G.uNight.value = lerp(a.night, b.night, f);
    const day = (tod - 5.75) / 13.5;                       // 5:45 日出，19:15 日落
    st.elev = day >= 0 && day <= 1 ? Math.sin(day * PI) * 60 * DEG : -Math.sin(mod(day, 1) * PI) * 30 * DEG;
    const az = AZ0 + (tod - 12) * 0.215;
    dirOf(st.elev, az, G.uSunDir.value);
    dirOf(34 * DEG, AZ0 - 0.2 + (mod(tod - 18, 24) - 6) * 0.06, G.uMoonDir.value);
    const useMoon = st.elev < -0.5 * DEG, edge = smooth(-0.5 * DEG, 3 * DEG, Math.abs(st.elev + 0.5 * DEG));
    sun.position.copy(useMoon ? G.uMoonDir.value : G.uSunDir.value);
    if (!useMoon) { sun.position.y = Math.max(sun.position.y, 0.075); sun.position.normalize(); } // 贴地平时别让阴影无限长
    st.sunI = sun.intensity = lerp(a.sunI, b.sunI, f) * (0.12 + 0.88 * edge);
    if (useMoon) sun.color.lerp(C('#9db9ff'), 0.85);
    scene.environmentIntensity = lerp(a.env, b.env, f);
    hemi.color.copy(G.uZenith.value).lerp(C('#ffffff'), 0.35); hemi.groundColor.copy(G.uGround.value).lerp(sun.color, 0.12);
    hemi.intensity = (hdr ? 0.28 : 0.8) + 0.1 * st.night;
    scene.fog.density = lerp(a.fog, b.fog, f);
    scene.fog.color.copy(G.uHorizon.value).lerp(G.uMid.value, 0.3);
    renderer.toneMappingExposure = lerp(a.exp, b.exp, f);
    st.lamp = smooth(0.12, 0.6, st.night);
  }
  let lastBake = -Infinity;
  function refreshEnvironment(force = false) {
    if (!pmrem || contextLost) return;
    const now = performance.now();
    if (!force && (Math.abs(st.tod - st.lastEnv) <= 0.12 || now - lastBake < 350)) return;
    const rt = pmrem.fromScene(envScene, 0.02, 0.1, 100, { size: softwareGPU || touchDevice ? 64 : 128 });
    scene.environment = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
    st.lastEnv = st.tod;
    lastBake = now;
  }
  return { st, update, refreshEnvironment };
})();
