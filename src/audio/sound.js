const Sound = (() => {
  let ac = null, master, noise, sea, wind, tyre, night, on = false, tickAcc = 0, pedalPrev = 0, gullT = 4;
  let voiceMuted = false, effects;
  function resetEffects() {
    if (effects) effects.disconnect();
    effects = ac.createGain();
    effects.connect(master);
  }
  function boot() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0;
    const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
    resetEffects();
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const layer = (type, f, q, g) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = ac.createGain(); gn.gain.value = g; s.connect(fl); fl.connect(gn); gn.connect(master); s.start(0, Math.random() * 2); return { fl, gn }; };
    sea = layer('lowpass', 520, 0.4, 0.0); sea.hi = layer('bandpass', 2600, 0.5, 0.0); wind = layer('bandpass', 480, 0.6, 0); tyre = layer('bandpass', 1700, 0.8, 0); night = layer('bandpass', 4300, 22, 0);
  }
  const enabled = () => on && !voiceMuted;
  const audible = () => enabled() && !Act.paused && sceneAvailable() && ac?.state === 'running';
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  function tone(type, f0, f1, dur, peak, t = 0, filt) {
    if (!audible()) return; const now = ac.currentTime + t, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur); env(g, now, 0.006, peak, dur);
    if (filt) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = filt; b.Q.value = 2.2; o.connect(b); b.connect(g); } else o.connect(g);
    g.connect(effects); o.start(now); o.stop(now + dur + 0.1);
  }
  function burst(f, q, dur, peak, t = 0, f1) {
    if (!audible()) return; const now = ac.currentTime + t, s = ac.createBufferSource(); s.buffer = noise; const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, now); if (f1) b.frequency.exponentialRampToValueAtTime(f1, now + dur); const g = ac.createGain(); env(g, now, 0.003, peak, dur); s.connect(b); b.connect(g); g.connect(effects); s.start(now, Math.random() * 2.5); s.stop(now + dur + 0.05);
  }
  const bell = () => { for (const t of [0, 0.13, 0.5, 0.63]) { tone('sine', 2093, 2088, 0.9, 0.16, t); tone('sine', 3322, 3318, 0.6, 0.09, t); tone('sine', 5233, 5230, 0.32, 0.05, t); } };
  const honk = () => { for (const [t, f] of [[0, 150], [0.28, 128]]) { tone('sawtooth', f * 1.25, f, 0.26, 0.5, t, 520); tone('square', f * 1.26, f * 0.98, 0.24, 0.16, t, 900); burst(700, 1.4, 0.2, 0.16, t); } };
  const gulp = () => { tone('sine', 320, 95, 0.22, 0.4); tone('sine', 240, 80, 0.2, 0.3, 0.2); };
  const splash = k => { burst(900, 0.6, 0.42, 0.22 * k, 0, 2600); burst(400, 0.8, 0.25, 0.14 * k); };
  const gull = k => { for (let i = 0; i < 3; i++) { tone('triangle', 1500 + Math.random() * 200, 980, 0.26, 0.05 * k, i * 0.34); tone('sawtooth', 1520, 1000, 0.22, 0.018 * k, i * 0.34, 1900); } };
  Fx.on('bell', bell); Fx.on('honk', honk); Fx.on('gulp', gulp); Fx.on('catch', () => burst(1200, 1, 0.12, 0.2)); Fx.on('splash', p => splash(clamp(1.4 - camera.position.distanceTo(_vd.set(p.x, 0, p.z)) / 50, 0.1, 1)));
  Fx.on('throw', () => burst(600, 0.7, 0.35, 0.1, 0, 1500)); Fx.on('happy', () => { tone('triangle', 420, 640, 0.14, 0.14, 0, 900); tone('triangle', 520, 780, 0.16, 0.14, 0.16, 1000); }); Fx.on('spread', v => burst(v ? 300 : 500, 0.6, 0.4, 0.22, 0, v ? 900 : 240));
  let audioChange = 0, suspendTimer;
  function failed() {
    on = false; Fx.emit('sound', false); Fx.emit('soundError', '当前设备无法播放声音');
  }
  function sync() {
    clearTimeout(suspendTimer);
    if (!ac || !master) return;
    const version = ++audioChange, available = sceneAvailable(), play = enabled() && available && !Act.paused;
    const volume = master.gain;
    volume.cancelScheduledValues(ac.currentTime);
    if (voiceMuted || !available) volume.setValueAtTime(0, ac.currentTime);
    else volume.setTargetAtTime(play ? 0.85 : 0, ac.currentTime, 0.015);
    if (play) {
      ac.resume().catch(() => { if (version === audioChange) failed(); });
    } else {
      const suspend = () => {
        if (version === audioChange) ac.suspend().catch(() => {});
      };
      if (!available || voiceMuted) suspend();
      else suspendTimer = setTimeout(suspend, 85);
    }
  }
  function toggle(v = !on) {
    if (voiceMuted) return;
    if (v && !ac) {
      try { boot(); }
      catch {
        if (ac) ac.close().catch(() => {});
        ac = null; master = null; effects = null; failed(); return;
      }
    }
    on = v; sync(); Fx.emit('sound', on);
  }
  function muteForVoice(value) {
    if (voiceMuted === value) return;
    voiceMuted = value;
    // Disconnect queued effects so a bell cannot resume mid-ring after listening.
    if (voiceMuted && effects) resetEffects();
    sync();
    Fx.emit('sound', enabled());
  }
  Fx.on('toggleSound', () => toggle());
  Fx.on('pause', sync);
  sceneActivity.addEventListener('change', sync);
  function update(dt, t) {
    if (!audible()) return;
    if (Act.slowmo) dt *= 0.25;
    const s = Rider.st, now = ac.currentTime, d = Math.max(0, Terrain.shoreK(Path.degAt(camera.position.x, camera.position.z)) - 8), k = clamp(1.15 - d / 30, 0.45, 1), swell = 0.55 + 0.45 * Math.sin(t * 0.62) * Math.sin(t * 0.23 + 1);
    sea.gn.gain.setTargetAtTime(0.2 * k * (0.6 + 0.6 * swell), now, 0.3); sea.hi.gn.gain.setTargetAtTime(0.025 * k * swell * swell, now, 0.3);
    wind.gn.gain.setTargetAtTime(0.01 + 0.0045 * s.v * s.v + s.spread * 0.09, now, 0.2); wind.fl.frequency.setTargetAtTime(340 + s.v * 60 + 60 * Math.sin(t * 1.7), now, 0.3);
    tyre.gn.gain.setTargetAtTime(0.0075 * s.v, now, 0.1); night.gn.gain.setTargetAtTime(Atmos.st.lamp * 0.05 * (Math.sin(t * 21) > 0.2 ? 1 : 0.1), now, 0.02);
    if (s.coast) { tickAcc += (s.v / Bike.R / TAU) * 18 * dt; let n = 0; while (tickAcc > 1 && n < 5) { tickAcc--; burst(3400 + Math.random() * 300, 5, 0.014, 0.12, n * 0.012); n++; } } // 飞轮棘爪
    else { const ph = Math.floor(s.theta / PI); if (ph !== pedalPrev) { pedalPrev = ph; burst(1300, 2.4, 0.05, 0.02 + 0.05 * s.effort); } }
    if ((gullT -= dt) < 0) { gullT = 5 + Math.random() * 9; if (Atmos.st.night < 0.5) gull(0.5 + Math.random() * 0.6); }
  }
  return {toggle, update, muteForVoice, get on() { return enabled(); }, get voiceMuted() { return voiceMuted; }};
})();
