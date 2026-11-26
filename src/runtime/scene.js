const loadBar = document.getElementById('loadBar'), loadTxt = document.getElementById('loadTxt');
const steps = [
  ['正在生成海岛地形…', async () => { const h = Props.houses(), l = Props.lighthouse(); await Terrain.build(); Road.build(); Water.build(); Atmos.update(UI.tod); Atmos.refreshEnvironment(true); h(); l(); }],
  ['正在布置海岸公路…', () => { Props.streetLamps(); Props.fence(); Props.crossing(); Props.beach(); }],
  ['正在布置码头和帆船…', () => { Props.pier(); Props.islands(); Props.balloons(); Props.gulls(); Props.lavender(); }],
  ['正在载入沿岸树林…', () => { Flora.pines(); Flora.cypresses(Props.spotsC); Flora.palms(); Flora.bushes(); Flora.rocks(); }],
  ['正在载入草地与野花…', () => { Flora.grass(); Flora.flowers(); }],
  ['正在准备鹈鹕和自行车…', () => { Rider.init(); Cam.init(); }],
];
for (let i = 0; i < steps.length; i++) {
  loadTxt.textContent = steps[i][0]; loadBar.style.setProperty('--p', (0.3 * i) / steps.length);
  await new Promise(resolve => requestAnimationFrame(resolve));
  await nextFrame();
  if (contextLost) return;
  await steps[i][1]();
}
/* —— 后期：调色暗角 → 泛光（HDR 线性空间，随后由渲染器做 ACES）—— */
const bloom = new THREE.UnrealBloomPass(new Vector2(innerWidth, innerHeight), 0.2, 0.5, 2.1);
class GradePass extends THREE.Pass {
  constructor() {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uTime: G.uTime, uSat: { value: 1.1 }, uVig: { value: 0.3 }, uAsp: { value: 1.7 } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse; uniform float uTime,uSat,uVig,uAsp; varying vec2 vUv; ${GLSL_SST}
        float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        void main(){
          vec3 c=texture2D(tDiffuse,vUv).rgb;
          c=vec3(c.r>=0.&&c.r<200.?c.r:0.,c.g>=0.&&c.g<200.?c.g:0.,c.b>=0.&&c.b<200.?c.b:0.); // 净化非数，避免被泛光扩散
          float l=dot(c,vec3(.2126,.7152,.0722));
          c=max(mix(vec3(l),c,uSat),0.);
          c*=mix(vec3(.985,.995,1.03),vec3(1.02,1.0,.975),sst(.05,.9,l));        // 暗部偏冷、亮部偏暖
          vec2 q=(vUv-.5)*vec2(mix(1.,uAsp,.55),1.); c*=1.-uVig*sst(.28,.95,length(q)*1.12);
          c+=(h(gl_FragCoord.xy+fract(uTime*7.)*91.)-.5)*.012*(.25+l);
          gl_FragColor=vec4(c,1.);
        }`,
    });
    this.q = new THREE.FullScreenQuad(this.material);
  }
  render(r, w, rd) { this.material.uniforms.tDiffuse.value = rd.texture; r.setRenderTarget(w); this.q.render(r); }
  setSize(w, h) { this.material.uniforms.uAsp.value = w / h; }
}
Fx.on('bell', Props.scare);
const grade = new GradePass();
if (hdr) {
  renderer.setEffects([grade, bloom]);
} else {
  // Custom scene materials normally write linear HDR into the offscreen buffer.
  // Direct drawing needs an output transform in each of those fragment shaders.
  const converted = new Set();
  scene.traverse(object => {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material?.isShaderMaterial || converted.has(material)) continue;
      converted.add(material);
      material.toneMapped = true;
      material.fragmentShader = material.fragmentShader.replace(/}\s*$/, '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}');
      material.needsUpdate = true;
    }
  });
}

/* —— 画质：按显卡给初始像素上限，再按实测帧耗时自适应（分辨率 → 草量 / 花 → 远级阴影 / 泛光）—— */
const Quality = (() => {
  const coarse = touchDevice, gpu = gpuName, soft = softwareGPU;
  const strong = /NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Arc\(TM\)/i.test(gpu);
  const capMP = soft ? 0.5 : coarse ? 2.2 : strong ? 8.4 : 3.7;
  const autoTier = soft ? 2 : coarse ? 1 : 0;
  const MODE = ['自动', '高', '中', '低'];
  let scale = 1, tier = 0, mode = 0, acc = 0, n = 0, hold = 1.5, fails = 0, locked = false, prev = null;
  let fastTime = 0;
  const currentSize = new Vector2();
  const apply = () => {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const base = Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2, Math.sqrt(capMP * 1e6 / (w * h)));
    const ratio = Math.max(1 / Math.min(w, h), base * scale);
    renderer.getSize(currentSize);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (currentSize.x !== w || currentSize.y !== h) renderer.setSize(w, h, false);
  };
  const setTier = t => {
    tier = t;
    Flora.quality.grass = [1, 0.55, 0.25][t];
    for (const m of Flora.quality.flowers) m.visible = t < 2;
    sun.shadow.mapSize.setScalar([2048, 2048, 1024][t]); sun.shadow.cascades = t < 2 ? 2 : 1;
    bloom.enabled = hdr && t < 2;
  };
  function resize() {
    locked = false; prev = null; acc = n = fails = fastTime = 0; hold = 1.5;
    camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix(); apply();
    const p = Cam.PRESET[Cam.st.mode]; if (p.dist && !Cam.st.free) Cam.goal.dist = p.dist * Cam.portrait();
  }
  addEventListener('resize', resize);
  /** 每约 0.8 秒评估一次平均帧间隔 */
  function tick(ms) {
    if (mode || document.hidden) { acc = n = 0; return; }
    ms = Math.min(ms, 400);
    if (hold > 0) { hold -= ms / 1000; return; }
    acc += ms; n++;
    if (n < 4 || acc < 800) return;
    const windowMs = acc, a = acc / n; acc = n = 0;
    fastTime = a < 18.8 ? fastTime + windowMs : 0;
    if (locked) {
      if (fastTime < 4200 && a < 55) return;
      locked = false; fails = 0;
    }
    if (prev) { // 上一次降档没有带来改善 → 瓶颈不在这里（例如显示器限帧），恢复并停止
      if (a > prev.a * 0.93) fails++; else fails = 0;
      if (fails >= 2 && a < 60) { scale = prev.s0; setTier(prev.t0); apply(); prev = null; locked = true; return; }
    }
    const s0 = prev ? prev.s0 : scale, t0 = prev ? prev.t0 : tier;
    if (a > 22 && (scale > 0.5 || tier < 2)) {
      prev = { a, s0, t0 };
      scale = Math.max(0.5, scale * (a > 40 ? 0.7 : 0.85));
      const want = a > 40 ? tier + 1 : scale < 0.62 ? 2 : scale < 0.78 ? 1 : tier;
      if (want > tier && tier < 2) setTier(Math.min(2, want));
      apply(); hold = 0.5;
    } else if (fastTime >= 4200 && (scale < 1 || tier > autoTier)) {
      prev = null; fails = 0; fastTime = 0;
      if (scale < 1) scale = Math.min(1, scale + 0.1);
      else setTier(tier - 1);
      apply(); hold = 1.5;
    }
    else prev = null;
  }
  function setMode(m) { mode = mod(m, 4); acc = n = fastTime = fails = 0; prev = null; locked = false; hold = 1; scale = [1, 1, 0.8, 0.6][mode]; setTier([autoTier, 0, 1, 2][mode]); apply(); return MODE[mode]; }
  setTier(autoTier);
  return { resize, tick, setMode, setTier, get scale() { return scale; }, get tier() { return tier; }, get mode() { return mode; }, get locked() { return locked; }, gpu, capMP };
})();
Fx.on('quality', () => Fx.emit('qualityChanged', Quality.setMode(Quality.mode + 1)));
Quality.resize();

/* —— 主循环 —— */
let last = performance.now(), simT = 0;
function advanceScene(dt) {
  const sim = Act.paused ? 0 : dt * (Act.slowmo ? 0.25 : 1);
  simT += sim; G.uTime.value = simT;
  Input.update(dt); Act.update(sim);
  if (sim > 0) Rider.update(sim);
  Rider.root.updateMatrixWorld(true);
  Props.update(simT, sim); if (sim > 0) Fx.update(simT, sim);
  Cam.update(dt, simT);
}
function frame(dt) {
  // Keep the ride on time during a slow frame without drawing intermediate poses.
  const steps = Math.max(1, Math.ceil(dt / .05));
  for (let i = 0; i < steps; i++) advanceScene(dt / steps);
  camera.updateMatrixWorld();
  sun.shadow.focus.copy(Rider.root.position).y += 0.85;
  sky.position.copy(camera.position);
  Water.update(); Flora.update(); UI.update(dt); Atmos.refreshEnvironment(); Sound.update(dt, simT);
  renderer.render(scene, camera);
}
loadTxt.textContent = '正在准备光照与阴影…';
await nextFrame();
Cam.set('side',true);
{
  const probe = hdr ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: useMSAA ? 4 : 0 }) : null;
  let progress;
  try {
    renderer.setRenderTarget(probe);
    const compiling = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    progress = setInterval(() => {
      if (contextLost) return;
      const programs = renderer.info.programs;
      const ready = programs.filter(p => p.isReady()).length;
      loadBar.style.setProperty('--p', 0.3 + 0.65 * ready / Math.max(1, programs.length));
    }, 160);
    await compiling;
  } finally {
    clearInterval(progress);
    renderer.setRenderTarget(null);
    if (probe) probe.dispose();
  }
}
if (contextLost) return;
frame(1 / 60);
let manual = false, hideLoaderTimer;
function showScene() {
  const loader = document.getElementById('loader');
  document.body.classList.add('ready');
  loader.setAttribute('aria-hidden', 'true');
  document.getElementById('ui').inert = false;
  clearTimeout(hideLoaderTimer);
  hideLoaderTimer = setTimeout(() => { if (!contextLost && document.body.classList.contains('ready')) loader.style.display = 'none'; }, 1400);
}
let idleTimer = 0, awakeUntil = 0;
function syncLoop() {
  clearTimeout(idleTimer);
  idleTimer = 0;
  last = performance.now();
  const visible = started && !manual && sceneAvailable();
  renderer.setAnimationLoop(visible ? animate : null);
}
function wakePaused() {
  if (!Act.paused) return;
  // Give the orbit camera time to settle after the last drag, zoom or preset change.
  awakeUntil = performance.now() + 1500;
  if (idleTimer) syncLoop();
}
function animate(now) {
  const raw = now - last; last = now;
  if (manual || !sceneAvailable()) { syncLoop(); return; }
  if (!Act.paused) Quality.tick(raw);
  frame(clamp(raw / 1000, 0, Act.paused ? .05 : .15));
  if (Act.paused && now >= awakeUntil) {
    renderer.setAnimationLoop(null);
    // A low-frequency frame still picks up direct edits made through window.APP.
    idleTimer = setTimeout(syncLoop, 1000);
  }
}
for (const type of ['pointerdown', 'pointerup', 'pointermove', 'wheel', 'input', 'click', 'keydown', 'keyup', 'resize']) {
  window.addEventListener(type, wakePaused, { capture: true, passive: true });
}
Fx.on('cam', wakePaused);
Fx.on('pause', () => { awakeUntil = performance.now() + 1500; syncLoop(); });
sceneActivity.addEventListener('change', syncLoop);
if (matchMedia('(prefers-reduced-motion: reduce)').matches && !Act.paused) {
  Act.pause();
  awakeUntil = 0;
}
started = true;
loadBar.style.setProperty('--p', 1);
showScene();
syncLoop();
function step(seconds, interval = 1 / 60) {
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(interval) || interval <= 0) {
    throw new RangeError('Expected a nonnegative duration and a positive frame interval.');
  }
  for (let remaining = seconds; remaining > 1e-9; remaining -= interval) {
    frame(Math.min(interval, remaining));
  }
}
window.APP = {
  THREE, scene, camera, renderer, Atmos, Path, Terrain, G, sun, bloom, grade,
  Bike, Rider, PEL, Body, Legs, Wings, Head, Plumage, plume, quill, Flora, Props,
  Fx, Cam, Act, Input, UI, Quality, Sound, RideControl,
  pause: value => { manual = Boolean(value); syncLoop(); }, step,
};
