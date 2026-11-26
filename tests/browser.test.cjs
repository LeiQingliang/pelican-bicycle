const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const {startGame} = require('./browser-fixture.cjs');

test('a low frame rate advances real riding time and draws each frame once', async t => {
  const {page} = await openGame(t, {viewport:{width:720,height:480}});
  const result = await page.evaluate(() => {
    const {renderer,Rider} = APP;
    APP.pause(true);
    let animate, draws=0;
    renderer.setAnimationLoop = callback => { animate=callback; };
    renderer.render = () => { draws++; };
    APP.pause(false);
    const start=performance.now(), before=Rider.st.t;
    for (let i=1; i<=10; i++) animate(start+i*100);
    const elapsed=Rider.st.t-before, rendered=draws, previous=Rider.st.t;
    animate(start+5000);
    const afterStall=Rider.st.t-previous, startStep=Rider.st.t;
    APP.step(.025,.02);
    return {elapsed,rendered,afterStall,stepped:Rider.st.t-startStep};
  });
  assert.ok(Math.abs(result.elapsed-1)<.02, JSON.stringify(result));
  assert.equal(result.rendered,10);
  assert.ok(result.afterStall<=.151);
  assert.ok(Math.abs(result.stepped-.025)<1e-7);
});

let game;
before(async () => { game = await startGame(); });
after(() => game?.close());

test('a failed game download can be retried from the loading screen', async t => {
  const context = await game.browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  const bundle = /\/assets\/ride\.[0-9a-f]+\.js$/;
  await page.route(bundle, route => route.abort('failed'));
  await page.goto(game.address);
  const retry = page.getByRole('button', {name:'重新载入'});
  await retry.waitFor();
  assert.match(await page.locator('#loadTxt').innerText(), /下载中断/);
  await page.unroute(bundle);
  await retry.click();
  await page.waitForFunction(() => document.body.classList.contains('ready') && window.APP, null, {timeout:120000});
});

test('the standalone file starts offline without external requests', async t => {
  const {pathToFileURL} = require('node:url');
  const path = require('node:path');
  const context = await game.browser.newContext({offline:true});
  t.after(() => context.close());
  const page = await context.newPage(), external = [], errors = [];
  page.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
  await page.waitForFunction(() => document.body.classList.contains('ready') && window.APP, null, {timeout:120000});
  await page.locator('#freeMode').click();
  assert.equal(await page.evaluate(() => APP.RideControl.mode), 'free');
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
});

async function openGame(t, options, speech = 'denied') {
  const context = await game.browser.newContext({...options, reducedMotion: 'no-preference'});
  t.after(() => context.close());
  // Never request the runner's devices. Exercise the browser-facing permission paths.
  await context.addInitScript(mode => {
    window.sensorCalls = {voice: 0, camera: 0};
    class DeniedRecognition {
      start() {
        window.sensorCalls.voice++;
        queueMicrotask(() => this.onerror?.({error: 'not-allowed'}));
      }
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', {configurable: true, value: mode === 'denied' ? DeniedRecognition : undefined});
    Object.defineProperty(window, 'webkitSpeechRecognition', {configurable: true, value: undefined});
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {configurable: true, value: async () => {
      window.sensorCalls.camera++;
      throw new DOMException('Test permission denial', 'NotAllowedError');
    }});
  }, speech);
  const page = await context.newPage();
  const errors = [], gestureResources = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    if (new URL(request.url()).pathname.includes('/gesture-assets/')) gestureResources.push(request.url());
  });
  const response = await page.goto(game.address, {waitUntil: 'domcontentloaded'});
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => !!window.APP && document.body.classList.contains('ready'), null, {timeout: 120000});
  assert.deepEqual(await page.evaluate(() => window.sensorCalls), {voice: 0, camera: 0});
  assert.deepEqual(gestureResources, [], 'Ordinary riding should not download the hand recognizer');
  return {page, errors};
}

test('ride, pause, switch all eight camera presets and resume', async t => {
  const {page, errors} = await openGame(t, {viewport: {width: 1200, height: 800}});
  assert.equal(await page.locator('#stage canvas').count(), 1);
  const pause = page.locator('#bPause');
  await pause.click();
  assert.equal(await pause.getAttribute('aria-pressed'), 'true');
  const distance = await page.evaluate(() => APP.Rider.st.dist);
  const cameras = ['side', 'front', 'chase', 'pedal', 'face', 'drone', 'pov', 'auto'];
  for (const mode of cameras) {
    await page.locator('#bCamera').click();
    await page.locator('#cams [data-k="' + mode + '"]').click();
    assert.equal(await page.evaluate(() => APP.Cam.st.mode), mode);
  }
  assert.equal(await page.evaluate(() => APP.Rider.st.dist), distance);
  await pause.click();
  await page.waitForFunction(d => !APP.Act.paused && APP.Rider.st.dist > d, distance);
  assert.equal(await page.evaluate(() => APP.renderer.getContext().getError()), 0);
  assert.deepEqual(errors, []);
});

test('parking and short free-ride steering stay consistent across frame rates', async t => {
  const {page, errors} = await openGame(t, {viewport: {width: 900, height: 600}});
  const result = await page.evaluate(() => {
    APP.pause(true); // Deterministically step the real controls and rider simulation.
    const {Rider, Input, RideControl} = APP, state = Rider.st;
    const step = (frames, hz) => {
      for (let i = 0; i < frames; i++) { Input.update(1 / hz); Rider.update(1 / hz); }
    };
    const key = (type, code) => dispatchEvent(new KeyboardEvent(type, {code, bubbles: true, cancelable: true}));
    key('keydown', 'KeyX'); key('keyup', 'KeyX'); step(120, 60);
    const start = Rider.root.position.clone(), distance = state.dist;
    key('keydown', 'KeyD'); step(60, 60); key('keyup', 'KeyD'); step(60, 60);
    const parkedDrift = start.distanceTo(Rider.root.position), parkedDistance = state.dist - distance;
    RideControl.setMode('free');
    const taps = [];
    for (const [hz, held] of [[60, 0], [60, 1], [30, 1], [120, 1]]) {
      step(hz, hz);
      const heading = state.heading;
      key('keydown', 'KeyA'); step(held, hz); key('keyup', 'KeyA'); step(hz, hz);
      const angle = state.heading - heading;
      taps.push(Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))));
    }
    return {parkedDrift, parkedDistance, taps, pivotDistance: state.dist - distance};
  });
  assert.ok(result.parkedDrift < .0001 && result.parkedDistance < .0001, JSON.stringify(result));
  assert.ok(result.pivotDistance < .0001, JSON.stringify(result));
  assert.ok(Math.min(...result.taps) > .12 && Math.max(...result.taps) - Math.min(...result.taps) < .008, JSON.stringify(result));
  assert.deepEqual(errors, []);
});

for (const [width, height, speech] of [[390, 844, 'denied'], [667, 375, 'unsupported']]) {
  test('touch ' + width + '×' + height + ': permission fallback, steering and first tap after release', async t => {
    const {page, errors} = await openGame(t, {
      viewport: {width, height}, hasTouch: true, isMobile: true, deviceScaleFactor: 1
    }, speech);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.locator('#sensorMenu').tap();
    const panel = page.locator('#sensorPanel');
    await panel.waitFor({state: 'visible'});
    const bounds = await panel.boundingBox();
    assert.ok(bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1);
    if (speech === 'denied') {
      await page.locator('#voiceToggle').tap();
      await page.waitForFunction(() => /权限/.test(document.querySelector('#voiceState').textContent));
      assert.equal(await page.locator('#voiceToggle').getAttribute('aria-pressed'), 'false');
    } else {
      assert.ok(await page.locator('#voiceToggle').isDisabled());
      assert.match(await page.locator('#voiceState').innerText(), /未提供|不支持/);
    }
    await page.locator('#gestureToggle').tap();
    await page.waitForFunction(() => /权限/.test(document.querySelector('#gestureState').textContent));
    assert.deepEqual(await page.evaluate(() => window.sensorCalls), {voice: speech === 'denied' ? 1 : 0, camera: 1});
    await panel.locator('[data-close]').tap();
    await page.locator('#freeMode').tap();
    await page.waitForFunction(() => APP.RideControl.mode === 'free');
    const stick = await page.locator('#rideStick').boundingBox();
    assert.ok(stick && stick.width >= 42 && stick.height >= 42);
    const client = await page.context().newCDPSession(page);
    const x = Math.round(stick.x + stick.width / 2), y = Math.round(stick.y + stick.height / 2);
    const send = (type, points) => client.send('Input.dispatchTouchEvent', {type, touchPoints: points});
    await send('touchStart', [{x, y}]);
    await send('touchMove', [{x: x - stick.width * .25, y: y - stick.height * .25}]);
    await page.waitForFunction(() => APP.Rider.st.inputTurn < -.2 && APP.Rider.st.inputDrive > .2);
    await send('touchEnd', []);
    await page.locator('#routeMode').tap();
    await page.waitForFunction(() => APP.RideControl.mode === 'route' && APP.Rider.st.inputTurn === 0 && APP.Rider.st.inputDrive === 0);
    assert.equal(await page.evaluate(() => APP.renderer.getContext().getError()), 0);
    assert.deepEqual(errors, []);
  });
}
