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
        const results = [];
        qa.say = text => {
          const result = Object.assign([{transcript: text}], {isFinal: true});
          results.push(result);
          this.onresult?.({resultIndex: results.length - 1, results});
        };
        queueMicrotask(() => this.onstart?.());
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
