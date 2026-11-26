const GestureControl = (() => {
  const button = document.getElementById('gestureToggle');
  const status = document.getElementById('gestureState');
  const video = document.getElementById('gestureVideo');
  const base = new URL('./gesture-assets/', document.baseURI);
  let active = null;
  function message(text, announce = true) {
    if (status.textContent === text) return;
    status.setAttribute('aria-live', announce ? 'polite' : 'off');
    status.textContent = text;
  }
  const stopTracks = stream => stream?.getTracks().forEach(track => track.stop());

  function release(s) {
    RideControl.release('gesture');
    s.candidate = ''; s.confirmed = ''; s.samples = 0; s.turn = 0;
  }
  function stop(reason = '摄像头已关闭') {
    const s = active;
    if (!s) return;
    active = null;
    release(s);
    s.abort.abort();
    clearInterval(s.timer);
    clearTimeout(s.loadTimeout);
    s.worker?.terminate();
    s.engine?.close();
    stopTracks(s.stream);
    video.pause(); video.srcObject = null; video.hidden = true;
    button.setAttribute('aria-pressed', 'false');
    button.textContent = '开启手势';
    message(reason);
  }
  function fail(reason) {
    stop(reason);
    reportSensorFailure(reason);
  }
  function observeRelease(s, time) {
    if (!s.waitForRelease) return;
    if (!s.releaseSince) s.releaseSince = time;
    if (time - s.releaseSince >= 160) s.waitForRelease = false;
  }
  function showHand(s, hand, time) {
    s.busy = false;
    if (s !== active || s.paused || time < s.freshAfter) return;
    if (!hand || s.track.muted || performance.now() - time > 650) {
      if (!hand && !s.track.muted && performance.now() - time <= 650) observeRelease(s, time);
      release(s);
      message(s.waitForRelease ? '正在确认松手' : '请在镜头前举起一只手');
      return;
    }
    const now = performance.now();
    const known = ['Open_Palm','Closed_Fist','Thumb_Up'].includes(hand.pose);
    if (!known || hand.score < (hand.pose === s.confirmed ? 0.47 : 0.59)) {
      release(s); message('请保持张掌、握拳或竖拇指'); return;
    }
    if (s.waitForRelease) {
      if (hand.pose === 'Thumb_Up') {
        s.releaseSince = 0; release(s); message('请先松开拇指，再重新加力'); return;
      }
      observeRelease(s, time);
    }
    s.lastSeen = now;
    if (s.candidate !== hand.pose) {
      release(s); s.candidate = hand.pose; s.since = time; s.samples = 1; return;
    }
    s.samples++;
    if (s.samples < 2 || time - s.since < 115) return;
    s.confirmed = hand.pose;
    // Wrist position steers independently of the pose used for throttle and braking.
    const offset = hand.x - 0.5;
    const raw = Math.sign(offset) * Math.min(1, Math.max(0, (Math.abs(offset) - 0.085) / 0.25));
    s.turn = raw === 0 ? 0 : s.turn + (raw - s.turn) * 0.65;
    const direction = s.turn < -0.10 ? '左转' : s.turn > 0.10 ? '右转' : '';
    const drive = hand.pose === 'Closed_Fist' ? -1 : hand.pose === 'Thumb_Up' ? 1 : 0;
    const hint = drive === 0 ? '张掌 · ' + (direction || '直行')
      : (drive < 0 ? '握拳 · 刹车' : '竖拇指 · 加力') + (direction ? '、' + direction : '');
    RideControl.axis('gesture', s.turn, drive); message(hint);
  }
  function loadProgress(s, event) {
    if (s !== active) return;
    clearTimeout(s.loadTimeout);
    s.loadTimeout = setTimeout(() => {
      if (s === active) fail('手势模型长时间没有进展，请检查网络后重试');
    }, 95000);
    if (event.stage === 'transfer') {
      const pct = Math.min(100,Math.floor(100*event.bytes/event.total));
      const received=(event.bytes/1048576).toFixed(1),total=(event.total/1048576).toFixed(1);
      message((event.retry ? '正在重试下载' : '正在加载手势')+' · '+received+' / '+total+' MiB（'+pct+'%）', false);
    } else if (event.stage === 'prepare') message('手势资源已下载，正在校验并启动识别');
    else message('正在连接手势资源…');
  }
  function workerReady(s) {
    return new Promise((resolve, reject) => {
      const worker = s.worker = new Worker(new URL('hand-worker.js?v=3', base));
      let ready = false;
      const workerError = reason => {
        if (s !== active) return;
        if (ready) fail('手势识别中断，请重新开启');
        else reject(new Error(reason || 'worker'));
      };
      s.abort.signal.addEventListener('abort', () => reject(new Error('cancelled')), {once:true});
      worker.onerror = e => { e.preventDefault(); workerError(); };
      worker.onmessage = ({data}) => {
        if (s !== active) return;
        if (data.type === 'ready') { ready = true; resolve(); }
        else if (data.type === 'progress') loadProgress(s,data.event);
        else if (data.type === 'error') workerError(data.reason);
        else if (data.type === 'result') showHand(s, data.hand, data.time);
      };
      worker.postMessage({type:'init'});
    });
  }
  async function loadEngine(s) {
    if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
      try { await workerReady(s); return; }
      catch(error) {
        s.worker?.terminate(); s.worker = null;
        if (s !== active) return;
        if (error.message === 'gesture-download') throw error;
      }
    }
    // Older browsers can run the same detector on a throttled main-thread loop.
    const {createHandEngine} = await import(new URL('hand-engine.mjs?v=3', base));
    if (s !== active) return;
    const engine = await createHandEngine(event=>loadProgress(s,event),s.abort.signal);
    if (s === active) s.engine = engine;
    else engine.close();
  }
  async function sample(s) {
    if (s !== active) return;
    const now = performance.now();
    if (s.confirmed && now - s.lastSeen > 430) {
      release(s); message('等待清晰的手部画面');
    }
    if (s.busy && now - s.busySince > 10000) { fail('手势识别没有响应，请重新开启'); return; }
    if (s.track.muted || s.busy || video.readyState < 2 || video.currentTime === s.videoTime) return;
    s.busySince = now;
    s.videoTime = video.currentTime; s.busy = true;
    try {
      if (s.worker) {
        const frame = await createImageBitmap(video);
        if (s !== active || s.paused || now < s.freshAfter) {
          frame.close(); s.busy = false; return;
        }
        s.worker.postMessage({type:'frame', time:now, frame}, [frame]);
      } else showHand(s, s.engine.read(video, now), now);
    } catch {
      if (s === active) fail('无法读取摄像画面，请关闭占用摄像头的应用后重试');
    }
  }
  function syncSampling(s) {
    if (!s.ready || s.paused === Act.paused) return;
    clearInterval(s.timer);
    release(s);
    s.freshAfter = s.busySince = performance.now();
    s.paused = Act.paused;
    s.track.enabled = !s.paused;
    if (s.paused) { message('骑行已暂停，摄像画面与识别已暂停'); return; }
    message('请在镜头前举起一只手');
    s.timer = setInterval(() => sample(s), s.worker ? 80 : 115);
  }
  Fx.on('pause', () => { if (active) syncSampling(active); });
  Fx.on('explicitBrake', () => {
    if (!active?.ready) return;
    active.freshAfter = performance.now();
    active.waitForRelease ||= active.candidate === 'Thumb_Up';
    active.releaseSince = 0;
    release(active);
  });
  function cameraError(error) {
    if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return '未获得摄像头权限，可在浏览器地址栏允许后重试';
    if (error?.name === 'NotFoundError') return '未找到摄像头，请连接设备后重试';
    if (error?.name === 'NotReadableError') return '摄像头无法读取，请检查是否被其他应用占用';
    return '无法开启摄像头，请检查设备后重试';
  }
  async function start() {
    if (active) return;
    if (location.protocol === 'file:') { message('请从在线游戏或本地 HTTP 服务开启手势'); return; }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      message('摄像头需要 HTTPS 或 localhost，请在支持的浏览器中打开'); return;
    }
    const s = active = {abort:new AbortController(), turn:0, candidate:'', confirmed:'', samples:0, videoTime:-1, lastSeen:0};
    button.textContent = '取消开启';
    button.setAttribute('aria-pressed','true'); message('请允许浏览器使用摄像头');
    let deviceReady = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio:false, video:{facingMode:{ideal:'user'},width:{ideal:480},height:{ideal:360},frameRate:{ideal:20,max:30}}
      });
      if (s !== active) { stopTracks(stream); return; }
      s.stream = stream; s.track = stream.getVideoTracks()[0];
      if (!s.track || s.track.readyState === 'ended') { stop('未找到可用摄像头'); return; }
      s.track.addEventListener('ended', () => { if (s === active) fail('摄像头已断开'); }, {signal:s.abort.signal});
      s.track.addEventListener('mute', () => {
        if (s === active && !s.paused) { release(s); message('摄像头暂时没有画面'); }
      }, {signal:s.abort.signal});
      video.muted = true; video.playsInline = true; video.hidden = false;
      video.srcObject = stream;
      // The permission prompt belongs to the browser; only bound playback once it was granted.
      s.loadTimeout = setTimeout(() => {
        if (s === active) fail('摄像头没有送出画面，请检查设备后重试');
      }, 12000);
      await video.play();
      if (s !== active) return;
      deviceReady = true; loadProgress(s,{stage:'connect'});
      await loadEngine(s);
      clearTimeout(s.loadTimeout);
      if (s !== active) return;
      button.textContent = '关闭手势';
      s.ready = true;
      syncSampling(s);
    } catch (error) {
      if (s === active) fail(deviceReady ? '手势模型载入失败，请检查网络并使用新版浏览器重试' : cameraError(error));
    }
  }
  button.addEventListener('click', () => { if (active) stop(); else start(); });
  if (location.protocol === 'file:' || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    button.disabled = true;
    message(location.protocol === 'file:' ? '请从在线游戏或本机 localhost 开启手势'
      : '当前环境无法使用摄像头，请使用 HTTPS 或 localhost 在支持的浏览器中打开');
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop('切到后台，摄像头已关闭'); });
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('webglcontextlost', () => stop('图形连接中断，摄像头已关闭'), true);
  return {stop, get active() { return Boolean(active); }};
})();
