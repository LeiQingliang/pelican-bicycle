const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {startGame} = require('./browser-fixture.cjs');

let game;
before(async () => { game = await startGame(); });
after(() => game?.close());

async function openMap(page) {
  await page.waitForFunction(() => window.APP && document.body.classList.contains('ready'), null, {timeout: 120000});
  await page.evaluate(() => APP.pause(true)); // Drive a deterministic clock and skip GPU work between observations.
  await page.locator('#bRoute').click();
  await page.locator('#routePanel').waitFor({state: 'visible'});
}

// Advance through regular motion and map updates. Never change the bike's position or progress directly.
async function ride(page, condition, limit = 210) {
  return page.evaluate(({condition, limit}) => {
    const {Rider, Input, UI, Path} = APP;
    const start = Rider.st.dist;
    const count = () => document.querySelectorAll('#stampList [data-visited="true"]').length;
    const visitedCounts = [];
    let previous = count();
    for (let frame = 0; frame < limit * 20; frame++) {
      Input.update(.05); Rider.update(.05); UI.update(.05);
      const current = count();
      if (previous !== current) { visitedCounts.push(current); previous = current; }
      if (condition === 'first' && current >= 1) break;
      if (condition === 'all' && current === 5) break;
      if (condition === 'approach' && parseInt(document.querySelector('#nextDist').textContent, 10) <= 13) break;
      if (condition === 'repeatLap' && Rider.st.dist - start >= Path.L + 15) break;
    }
    return {travel: Rider.st.dist - start, lap: Path.L, visitedCounts, count: count()};
  }, {condition, limit});
}

test('select and cancel destinations, visit all five by bicycle and retain each stamp once', async t => {
  const context = await game.browser.newContext({reducedMotion: 'no-preference'});
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    // Record writes while still delegating to real persistent browser storage.
    const set = Storage.prototype.setItem;
    window.stampWrites = [];
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('pelican-bicycle.landmarks.v1.')) window.stampWrites.push(key);
      return set.call(this, key, value);
    };
  });
  await page.goto(game.address);
  await openMap(page);
  const crossing = page.locator('#stampList [data-stop="crossing"]');
  const pier = page.locator('#stampList [data-stop="pier"]');
  assert.equal(await page.locator('#stampList button').count(), 5);
  assert.equal(await page.locator('#stampCount').textContent(), '0 / 5 处');
  await pier.click();
  assert.equal(await pier.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#nextName').textContent(), '栈桥码头');
  await pier.click();
  assert.equal(await pier.getAttribute('aria-pressed'), 'false');
  await crossing.click();
  assert.equal(await page.locator('#nextName').textContent(), '鹈鹕斑马线');
  const first = await ride(page, 'first', 55);
  assert.deepEqual(first.visitedCounts, [1]);
  assert.ok(first.travel > 10);
  assert.equal(await crossing.getAttribute('data-visited'), 'true');
  assert.equal(await crossing.getAttribute('aria-pressed'), 'false');
  assert.match(await crossing.getAttribute('aria-label'), /已探访/);
  assert.match(await page.locator('#toast').textContent(), /手记点亮.*鹈鹕斑马线/);
  assert.equal(await page.evaluate(() => window.stampWrites.length), 1);

  await page.reload();
  await openMap(page);
  assert.equal(await crossing.getAttribute('data-visited'), 'true');
  assert.equal(await page.locator('#stampCount').textContent(), '1 / 5 处');
  const rest = await ride(page, 'all');
  assert.deepEqual(rest.visitedCounts, [2, 3, 4, 5], JSON.stringify(rest));
  assert.match(await page.locator('#toast').textContent(), /五处地标.*集齐/);
  const repeated = await ride(page, 'repeatLap');
  assert.ok(repeated.travel >= repeated.lap);
  assert.deepEqual(repeated.visitedCounts, []);
  const writes = await page.evaluate(() => window.stampWrites);
  assert.equal(writes.length, 4);
  assert.equal(new Set(writes).size, 4);
  assert.equal(await page.locator('#stampCount').textContent(), '5 / 5 处');
  assert.deepEqual(errors, []);
});

test('with browser storage blocked, a free rider can still reach the selected destination', async t => {
  const context = await game.browser.newContext({reducedMotion: 'no-preference'});
  t.after(() => context.close());
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    configurable: true, get() { throw new DOMException('Storage disabled', 'SecurityError'); }
  }));
  await page.goto(game.address);
  await openMap(page);
  await page.locator('#stampList [data-stop="crossing"]').click();
  const approach = await ride(page, 'approach', 55);
  assert.ok(approach.travel > 10 && approach.count === 0);
  await page.locator('#freeMode').click();
  const visit = await ride(page, 'first', 12);
  assert.ok(visit.travel > 0 && visit.count === 1, JSON.stringify(visit));
  assert.equal(await page.evaluate(() => APP.RideControl.mode), 'free');
  assert.equal(await page.locator('#stampList [data-stop="crossing"]').getAttribute('data-visited'), 'true');
  await page.reload();
  await openMap(page);
  assert.equal(await page.locator('#stampCount').textContent(), '0 / 5 处');
  assert.deepEqual(errors, []);
});
