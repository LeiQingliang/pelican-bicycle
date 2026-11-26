function reportSensorFailure(reason) {
  if (!document.hidden && document.getElementById('sensorPanel').hidden) UI.say(reason);
}
const VoiceControl = (() => {
  const toggle = document.getElementById('voiceToggle');
  const status = document.getElementById('voiceState');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const commands = new Map();
  let enabled = false;
  let session = null;
  let restartTimer = 0;
  let shortSessions = 0;
  let lastResult = null;

  function command(label, aliases, run) {
    const item = {label, run};
    for (const phrase of [label, ...aliases]) commands.set(phrase, item);
  }
  function driving(label, aliases, action) {
    command(label, aliases, () => RideControl.action(action));
  }
  driving('左转', ['向左', '往左', '向左转', '左移', '向左换道'], 'left');
  driving('右转', ['向右', '往右', '向右转', '右移', '向右换道'], 'right');
  driving('加速', ['快一点', '快点', '加速骑行'], 'faster');
  driving('减速', ['慢一点', '慢点', '减速骑行'], 'slower');
  driving('刹车', ['停车', '停下', '停下自行车'], 'brake');
  driving('起步', ['出发', '开始骑行'], 'ride');
  driving('掉头', ['调头', '转身', '掉头骑行'], 'turnaround');
  driving('回正', ['方向回正', '回到路中间'], 'center');
  command('自由骑行', ['自由模式', '自由探索', '进入自由模式'], () => RideControl.setMode('free'));
  command('回到公路', ['回公路', '回到环岛公路', '环岛巡航', '巡航模式'], () => RideControl.setMode('route'));
  command('暂停', ['暂停骑行', '暂停游戏'], () => Act.pause(true));
  command('继续', ['继续骑行', '继续游戏', '恢复骑行'], () => Act.pause(false));
  command('按铃', ['打铃', '响铃', '按车铃'], () => Act.bell());
  command('展翅', ['张开翅膀', '展开翅膀'], () => Act.spread(true));
  command('收翅', ['收起翅膀', '收拢翅膀'], () => Act.spread(false));
  command('抛鱼', ['投鱼', '扔鱼', '喂鱼'], () => Act.feed());
  command('切换机位', ['切换镜头', '切换视角', '换个视角', '下个机位'], () => {
    const presets = Object.keys(Cam.PRESET);
    const index = Cam.st.free ? -1 : presets.indexOf(Cam.st.mode);
    Cam.set(presets[(index + 1) % presets.length]);
  });
  for (const [key,preset] of Object.entries(Cam.PRESET)) {
    command(preset.name + '机位', [preset.name + '视角', '切换到' + preset.name], () => Cam.set(key));
  }
  command('关闭语音', ['停止监听', '关闭语音控制'], () => stop('语音已关闭。'));

  const errorMessages = {
    'not-allowed': '麦克风权限未获准。请检查浏览器的网站权限后再开启。',
    'service-not-allowed': '浏览器限制了语音识别服务。可换用支持语音识别的浏览器。',
    'network': '语音服务连接失败。请检查网络后重新开启。',
    'audio-capture': '未能访问麦克风。请检查设备连接和麦克风权限。',
    'language-not-supported': '当前识别服务不支持中文。可改用键盘、触控或手势。',
    'aborted': '本次监听已中止。可以重新开启语音。'
  };
  function render(message) {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.textContent = enabled ? '关闭语音' : '开启语音';
    status.textContent = message;
  }
  function stop(message = '语音已关闭。') {
    enabled = false;
    clearTimeout(restartTimer);
    restartTimer = 0;
    const previous = session;
    session = null;
    if (previous) {
      previous.onstart = previous.onresult = previous.onerror = previous.onend = null;
      try { previous.abort(); } catch { /* The browser may already have ended the session. */ }
    }
    Sound.muteForVoice(false);
    render(message);
  }
  function fail(reason) {
    stop(reason);
    reportSensorFailure(reason);
  }
  function recognize(transcript) {
    // Match a complete command so a question, negation or surrounding conversation cannot trigger it.
    const phrase = transcript.trim().replace(/\s+/g, '').replace(/[。！!，,、.]+$/u, '')
      .replace(/^(?:小鹈鹕|鹈鹕)[，,、]?/u, '').replace(/^请(?:帮我)?/u, '');
    return commands.get(phrase);
  }
  function listen() {
    if (!enabled) return;
    if (document.hidden) { stop('页面已隐藏，语音已关闭。'); return; }
    let instance;
    try {
      instance = new Recognition();
      instance.lang = 'zh-CN';
      instance.continuous = true;
      instance.interimResults = false;
      instance.maxAlternatives = 1;
    } catch { fail('浏览器未能创建语音识别服务。可改用键盘、触控或手势。'); return; }
    session = instance;
    const finalized = new Set();
    const openedAt = performance.now();
    instance.onstart = () => {
      if (session === instance) render('正在听中文口令，试试说“左转”或“按铃”。');
    };
    instance.onresult = event => {
      if (session !== instance || !enabled || document.hidden) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result.isFinal || finalized.has(i)) continue;
        finalized.add(i);
        const match = recognize(result[0]?.transcript || '');
        if (!match) { render('未匹配到口令。一次说一个动作，例如“加速”。'); continue; }
        const now = performance.now();
        // A few mobile engines replay the last final result when a continuous session reconnects.
        if (lastResult && lastResult.session !== instance && lastResult.label === match.label && now - lastResult.at < 1050) continue;
        lastResult = {session: instance, label: match.label, at: now};
        match.run();
        if (!enabled) break;
        render('已执行“' + match.label + '”，正在监听。');
        if (document.getElementById('sensorPanel').hidden) UI.say('语音 · ' + match.label);
      }
    };
    instance.onerror = event => {
      if (session !== instance || event.error === 'no-speech') return;
      fail(errorMessages[event.error] || '语音识别出现问题，请重新开启。');
    };
    instance.onend = () => {
      if (session !== instance || !enabled) return;
      session = null;
      // Recognizers can end a healthy session after a spoken command or a stretch of silence.
      shortSessions = finalized.size || performance.now() - openedAt > 4000 ? 0 : shortSessions + 1;
      if (shortSessions >= 3) { fail('语音服务多次中断，请稍后重新开启。'); return; }
      render('正在重新连接语音服务…');
      restartTimer = setTimeout(listen, shortSessions ? 500 * shortSessions : 220);
    };
    try { instance.start(); }
    catch (error) { fail(error.name === 'NotAllowedError' ? errorMessages['not-allowed'] : '语音服务未能启动，请重新开启。'); }
  }
  if (!Recognition || !window.isSecureContext) {
    toggle.disabled = true;
    render(!window.isSecureContext ? '请通过 HTTPS 或本机 localhost 开启语音。' : '当前浏览器未提供语音识别，可使用键盘、触控或手势。');
  } else {
    render('未开启。一次说一个中文口令。');
    toggle.addEventListener('click', () => {
      if (enabled) { stop(); return; }
      enabled = true;
      Sound.muteForVoice(true);
      shortSessions = 0;
      lastResult = null;
      render('等待浏览器启动麦克风，可再次点击取消。');
      listen();
    });
  }
  function stopForPage() { if (enabled) stop('已离开骑行画面，语音已关闭。'); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopForPage(); });
  window.addEventListener('pagehide', stopForPage);
  document.querySelector('#stage canvas')?.addEventListener('webglcontextlost', stopForPage);
  return {stop, get active() { return enabled; }};
})();
