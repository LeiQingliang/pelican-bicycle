import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import fixture from './browser-fixture.cjs';

let game;
before(async () => { game = await fixture.startGame(); });
after(async () => { await game?.close(); });

async function openGame(t) {
  const context = await game.browser.newContext({viewport: {width: 1100, height: 760}});
  t.after(() => context.close());
  // Generate video frames in-page and substitute the classifier's result boundary.
  // The shipped permission handling, video sampling, pose filtering and rider physics run normally.
  await context.addInitScript(() => {
    const qa = window.sensorTest = {mode: 'live', frames: 0, calls: 0, pose: null};
    function generatedCamera() {
      const canvas = Object.assign(document.createElement('canvas'), {width: 160, height: 120});
      const drawing = canvas.getContext('2d');
      const stream = canvas.captureStream(15);
      const track = stream.getVideoTracks()[0];
      let tick = 0;
      const paint = setInterval(() => {
        if (track.readyState === 'ended') { clearInterval(paint); return; }
        drawing.fillStyle = ++tick % 2 ? '#236' : '#345';
        drawing.fillRect(0, 0, canvas.width, canvas.height);
      }, 60);
      qa.track = track;
      return stream;
    }
    navigator.mediaDevices.getUserMedia = async options => {
      qa.calls++;
      if (options.audio || !options.video) throw Error('Unexpected microphone or camera request');
      if (qa.mode === 'denied') throw new DOMException('Permission denied', 'NotAllowedError');
      if (qa.mode === 'deferred') return new Promise(resolve => { qa.grant = () => resolve(generatedCamera()); });
      return generatedCamera();
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (qa.mode === 'stalled' && this.id === 'gestureVideo') return new Promise(() => {});
      return play.call(this);
    };
    class Recognition {
      start() {
        qa.recognition = this;
        const results = [];
        qa.say = text => {
          const result = Object.assign([{transcript: text}], {isFinal: true});
          results.push(result);
          this.onresult?.({resultIndex: results.length - 1, results});
        };
        if (!qa.deferVoice) queueMicrotask(() => this.onstart?.());
      }
      abort() { qa.say = null; }
    }
    window.SpeechRecognition = Recognition;
    const RealWorker = window.Worker;
    window.Worker = class {
      constructor(url, options) {
        if (!new URL(url, location.href).pathname.endsWith('/hand-worker.js')) return new RealWorker(url, options);
      }
      postMessage(task) {
        if (task.type === 'init') { queueMicrotask(() => this.onmessage?.({data: {type: 'ready'}})); return; }
        if (task.type !== 'frame') throw Error('Unexpected hand worker request');
        task.frame.close();
        qa.frames++;
        const hand = qa.missOnce ? null : qa.pose;
        qa.missOnce = false;
        this.onmessage?.({data: {type: 'result', hand, time: task.time}});
      }
      terminate() {}
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(game.address, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => !!window.APP && document.body.classList.contains('ready'), null, {timeout: 120000});
  assert.equal(await page.evaluate(() => sensorTest.calls), 0);
  await page.locator('#sensorMenu').click();
  return {page, errors};
}

test('voice takes immediate audio priority through reconnection and restores the previous sound setting', async t => {
  const {page, errors} = await openGame(t);
  const voice = page.locator('#voiceToggle'), sound = page.locator('#bSound');
  await page.evaluate(() => {
    // Freeze the simulation before enabling sound, so the analyser measures only the bell.
    APP.pause(true);
    sensorTest.deferVoice = true;
    sensorTest.tones = 0;
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); sensorTest.audio = this; }
      createGain() {
        const gain = super.createGain();
        sensorTest.master ??= gain;
        return gain;
      }
      createOscillator() { sensorTest.tones++; return super.createOscillator(); }
    };
  });
  // Requesting and cancelling voice while originally silent must never start playback.
  await voice.click();
  assert.ok(await sound.isDisabled());
  await voice.click();
  assert.deepEqual(await page.evaluate(() => [APP.Sound.on, !!sensorTest.audio]), [false, false]);

  await page.keyboard.press('m');
  await page.waitForFunction(() => APP.Sound.on && sensorTest.audio.state === 'running' && sensorTest.master.gain.value > .5);
  await page.evaluate(() => {
    const analyser = sensorTest.audio.createAnalyser();
    analyser.fftSize = 256;
    sensorTest.master.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    sensorTest.level = () => {
      analyser.getFloatTimeDomainData(samples);
      return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    };
    APP.Act.bell();
  });
  await page.waitForFunction(() => sensorTest.level() > .02);
  await page.evaluate(() => { APP.Act.bell(); document.getElementById('voiceToggle').click(); });
  // The mock has not granted microphone permission or fired onstart yet.
  assert.equal(await page.evaluate(() => APP.Sound.on), false);
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  assert.ok(await sound.isDisabled());
  await page.waitForFunction(() => sensorTest.audio.state === 'suspended' || sensorTest.master.gain.value < .01);
  await page.evaluate(() => {
    sensorTest.recognition.onstart();
    sensorTest.previous = sensorTest.recognition;
    sensorTest.recognition.onend();
  });
  await page.keyboard.press('m');
  await page.waitForFunction(() => sensorTest.recognition !== sensorTest.previous);
  assert.equal(await page.evaluate(() => APP.Sound.on), false);
  const newTones = await page.evaluate(() => {
    sensorTest.recognition.onstart();
    const before = sensorTest.tones;
    sensorTest.say('按铃');
    return sensorTest.tones - before;
  });
  assert.equal(newTones, 0);
  await page.evaluate(() => sensorTest.say('关闭语音'));
  await page.waitForFunction(() => APP.Sound.on && sensorTest.audio.state === 'running' && sensorTest.master.gain.value > .5);
  const peakAfterRestart = await page.evaluate(async () => {
    let peak = 0;
    const until = sensorTest.audio.currentTime + .78;
    while (sensorTest.audio.currentTime < until) {
      await new Promise(resolve => setTimeout(resolve, 25));
      peak = Math.max(peak, sensorTest.level());
    }
    return peak;
  });
  assert.ok(peakAfterRestart < .001, 'The queued bell must not replay when leaving voice mode');
  assert.ok(await sound.isEnabled());
  assert.equal(await sound.getAttribute('aria-pressed'), 'true');
  await voice.click();
  await page.evaluate(() => sensorTest.recognition.onerror({error: 'not-allowed'}));
  await page.waitForFunction(() => APP.Sound.on && voiceToggle.getAttribute('aria-pressed') === 'false');
  assert.ok(await sound.isEnabled());
  assert.equal(await page.evaluate(() => sensorTest.calls), 0);
  assert.deepEqual(errors, []);
});

test('returning to the page or restoring graphics resumes the ride without stale controls or an open microphone', async t => {
  const {page, errors} = await openGame(t);
  await page.evaluate(() => {
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); sensorTest.audio = this; }
    };
  });
  await page.keyboard.press('m');
  await page.waitForFunction(() => sensorTest.audio?.state === 'running');
  for (const reason of ['page', 'graphics']) {
    await page.locator('#voiceToggle').click();
    await page.keyboard.down('d');
    await page.waitForFunction(() => !APP.Sound.on && APP.Rider.st.inputTurn === 1);
    await page.evaluate(reason => {
      if (reason === 'page') window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}));
      else APP.renderer.forceContextLoss();
    }, reason);
    await page.waitForFunction(() => voiceToggle.getAttribute('aria-pressed') === 'false' &&
      sensorTest.audio.state === 'suspended' && !APP.Input.keys.size && APP.Rider.st.inputTurn === 0);
    const distance = await page.evaluate(() => APP.Rider.st.dist);
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(() => APP.Rider.st.dist), distance);
    await page.evaluate(reason => {
      if (reason === 'page') window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}));
      else APP.renderer.forceContextRestore();
    }, reason);
    await page.waitForFunction(d => APP.Rider.st.dist > d && sensorTest.audio.state === 'running', distance, {timeout:120000});
    assert.deepEqual(await page.evaluate(() => [APP.Rider.st.inputTurn, APP.Sound.on, voiceToggle.getAttribute('aria-pressed')]), [0,true,'false']);
    await page.keyboard.up('d');
  }
  assert.deepEqual(errors, []);
});

test('hand steering combines with acceleration and braking, and a held thumb respects an explicit stop', async t => {
  const {page, errors} = await openGame(t);
  const pose = (pose, x) => page.evaluate(({pose, x}) => {
    sensorTest.pose = pose ? {pose, x, score: .98} : null;
  }, {pose, x});
  const say = text => page.evaluate(text => sensorTest.say(text), text);
  await page.locator('#voiceToggle').click();
  await page.locator('#gestureToggle').click();
  await pose('Closed_Fist', .8);
  await page.waitForFunction(() => APP.Rider.st.inputDrive < -.9 && APP.Rider.st.inputTurn > .4);
  await pose('Thumb_Up', .2);
  await page.waitForFunction(() => APP.Rider.st.inputDrive > .9 && APP.Rider.st.inputTurn < -.4);
  await say('刹车');
  await page.waitForFunction(() => APP.Rider.st.parked && APP.Rider.st.inputDrive === 0 && gestureState.textContent.includes('松开'));
  const beforeMiss = await page.evaluate(() => { sensorTest.missOnce = true; return sensorTest.frames; });
  await page.waitForFunction(n => sensorTest.frames >= n + 4, beforeMiss);
  assert.ok(await page.evaluate(() => APP.Rider.st.parked && APP.Rider.st.inputDrive === 0), 'One missing frame must not re-arm a held thumb');
  await pose(null);
  await page.waitForFunction(() => gestureState.textContent.includes('举起'));
  await pose('Thumb_Up', .5);
  await page.waitForFunction(() => !APP.Rider.st.parked && APP.Rider.st.inputDrive > .9);
  await say('暂停');
  await page.waitForFunction(() => APP.Act.paused && !sensorTest.track.enabled);
  const frames = await page.evaluate(() => sensorTest.frames);
  await page.waitForTimeout(480);
  assert.equal(await page.evaluate(() => sensorTest.frames), frames, 'Paused riding should suspend inference');
  await pose(null);
  await say('继续');
  await page.waitForFunction(n => !APP.Act.paused && sensorTest.track.enabled && sensorTest.frames > n && APP.Rider.st.inputDrive === 0, frames);
  assert.equal(await page.evaluate(() => sensorTest.calls), 1, 'Resume should reuse the existing permission');
  await page.locator('#gestureToggle').click();
  assert.equal(await page.evaluate(() => sensorTest.track.readyState), 'ended');
  assert.deepEqual(errors, []);
});

test('camera permission errors, late grants and stalled playback leave the camera released', async t => {
  const {page, errors} = await openGame(t);
  const toggle = page.locator('#gestureToggle');
  await page.evaluate(() => { sensorTest.mode = 'denied'; });
  await toggle.click();
  await page.waitForFunction(() => gestureState.textContent.includes('权限') && gestureToggle.getAttribute('aria-pressed') === 'false');
  await page.evaluate(() => { sensorTest.mode = 'deferred'; });
  await toggle.click();
  await page.waitForFunction(() => !!sensorTest.grant);
  await toggle.click();
  await page.evaluate(() => sensorTest.grant());
  await page.waitForFunction(() => sensorTest.track.readyState === 'ended' && !gestureVideo.srcObject);
  await page.evaluate(() => { sensorTest.mode = 'stalled'; });
  await toggle.click();
  await page.waitForFunction(() => !!gestureVideo.srcObject);
  await page.locator('#sensorMenu').click();
  await page.waitForFunction(() => sensorTest.track.readyState === 'ended' && !gestureVideo.srcObject &&
    gestureToggle.getAttribute('aria-pressed') === 'false' && toast.textContent.includes('没有送出画面'));
  assert.equal(await page.evaluate(() => sensorTest.frames), 0, 'Failures before playback should never start inference');
  assert.deepEqual(errors, []);
});
