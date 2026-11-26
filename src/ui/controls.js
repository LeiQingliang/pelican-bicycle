(() => {
  const byId = id => document.getElementById(id);
  byId('playOnline').hidden = location.protocol !== 'file:';
  const route = byId('routeMode'), free = byId('freeMode');
  const stick = byId('rideStick');
  let firstFreeRide = true;
  function showMode(mode) {
    const exploring = mode === 'free';
    route.setAttribute('aria-pressed', String(!exploring));
    free.setAttribute('aria-pressed', String(exploring));
    document.body.classList.toggle('free-ride', exploring);
    if (exploring && firstFreeRide) {
      firstFreeRide = false;
      if (Cam.st.mode === 'side' && !Cam.st.free) Cam.set('chase');
    }
    if (exploring) UI.say('自由骑行 · 左右掌舵');
    else UI.say('已回到环岛公路');
  }
  Fx.on('rideMode', showMode);
  const boundaryHints = {
    shore:'到海边了，转向或掉头可继续骑行',
    slope:'前方坡面太陡，试试沿坡绕行',
    obstacle:'前方有障碍，转向或掉头可绕开'
  };
  Fx.on('rideBoundary', kind => UI.say(boundaryHints[kind]));
  route.addEventListener('click', () => RideControl.setMode('route'));
  free.addEventListener('click', () => RideControl.setMode('free'));
  byId('rideTurn').addEventListener('click', () => RideControl.action('turnaround'));

  let pointer = null;
  function steer(event) {
    const box = stick.getBoundingClientRect();
    const radius = Math.max(1, (box.width - byId('stickThumb').offsetWidth) / 2 - 3);
    const x = (event.clientX - box.left - box.width/2) / radius;
    const y = (event.clientY - box.top - box.height/2) / radius;
    const length = Math.hypot(x,y), extent = Math.max(1,length);
    stick.style.setProperty('--sx', (x/extent * radius) + 'px');
    stick.style.setProperty('--sy', (y/extent * radius) + 'px');
    const dead = 0.14;
    const axis = value => Math.sign(value) * Math.max(0,(Math.abs(value) - dead) / (1 - dead));
    RideControl.axis('touch', axis(x/extent), axis(-y/extent));
  }
  function releasePointer(event) {
    if (pointer === null || (event?.pointerId != null && pointer !== event.pointerId)) return;
    const id = pointer; pointer = null;
    RideControl.release('touch');
    stick.dataset.held = 'false';
    stick.style.setProperty('--sx','0px'); stick.style.setProperty('--sy','0px');
    if (stick.hasPointerCapture(id)) stick.releasePointerCapture(id);
  }
  // Consume the stick's native touchscreen sequence so the following button tap still clicks.
  stick.addEventListener('touchstart', event => event.preventDefault(), {passive:false});
  stick.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    event.preventDefault(); pointer = event.pointerId; stick.setPointerCapture(pointer);
    stick.dataset.held = 'true'; steer(event);
  });
  stick.addEventListener('pointermove', event => { if (pointer === event.pointerId) steer(event); });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) stick.addEventListener(name,releasePointer);
  window.addEventListener('blur', () => releasePointer());
  document.addEventListener('visibilitychange', () => { if (document.hidden) releasePointer(); });
  Fx.on('pause', () => releasePointer()); Fx.on('rideMode', () => releasePointer());

  const voice = byId('voiceToggle'), gesture = byId('gestureToggle'), video = byId('gestureVideo');
  const menu = byId('sensorMenu'), allOff = byId('stopSensors');
  const active = control => control.getAttribute('aria-pressed') === 'true';
  function showDevices() {
    const microphone = active(voice), camera = active(gesture);
    const labels = [microphone && '语音', camera && '手势'].filter(Boolean).join('、');
    menu.dataset.active = String(Boolean(labels));
    menu.setAttribute('aria-label',labels ? '语音与手势，已开启' + labels : '语音与手势');
    allOff.hidden = !labels; allOff.textContent = labels ? '关闭' + labels : '关闭语音与手势';
    byId('gesturePreview').hidden = video.hidden || !camera;
  }
  const display = new MutationObserver(showDevices);
  for (const control of [voice,gesture]) display.observe(control,{attributes:true,attributeFilter:['aria-pressed']});
  display.observe(video,{attributes:true,attributeFilter:['hidden']});
  const state = byId('gestureState');
  new MutationObserver(() => {
    const hint = state.textContent;
    const percent = hint.match(/\d+\s*%/);
    const loading = percent ? '载入 ' + percent[0] : '准备中';
    byId('liveGesture').textContent = /下载|加载|载入|校验/.test(hint) ? loading : hint.includes(' · ') ? hint : '手势镜像';
  }).observe(state,{childList:true,subtree:true,characterData:true});
  byId('closeGesture').addEventListener('click', () => {
    if (!active(gesture)) return;
    gesture.click();
    const focusTarget = document.body.classList.contains('bare') ? byId('bShow') : byId('sensorPanel').hidden ? menu : gesture;
    focusTarget.focus({preventScroll:true});
  });
  allOff.addEventListener('click', () => {
    if (active(voice)) voice.click();
    if (active(gesture)) gesture.click();
    byId('bShow').focus({preventScroll:true});
  });
  showDevices();
})();
