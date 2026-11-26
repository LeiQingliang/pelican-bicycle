const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const {startGame} = require('./browser-fixture.cjs');

let game;
before(async () => { game = await startGame(); });
after(() => game?.close());

async function openGame(t, options) {
  const context = await game.browser.newContext(options);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(game.address);
  await page.waitForFunction(() => window.APP && document.body.classList.contains('ready'), null, {timeout:120000});
  await page.evaluate(() => APP.pause(true));
  return page;
}

test('destination keys move focus without steering and cancellation restores the location', async t => {
  const page = await openGame(t, {viewport:{width:1280,height:800}});
  const map = page.locator('#bRoute');
  await map.focus();
  await page.keyboard.press('Enter');
  const stop = id => page.locator('#stampList [data-stop="'+id+'"]');
  await stop('crossing').focus();
  const lane = await page.evaluate(() => APP.Rider.st.laneTarget);
  for (const [key, expected] of [
    ['ArrowRight','pier'], ['ArrowRight','pier'], ['ArrowDown','lighthouse'], ['ArrowDown','lavender'],
    ['Home','crossing'], ['End','lavender'], ['ArrowUp','village']
  ]) {
    await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.stop), expected);
  }
  assert.equal(await page.evaluate(() => APP.Rider.st.laneTarget), lane);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id),'bRoute');
  assert.equal(await map.getAttribute('aria-describedby'),'rideGuide');
  assert.equal(await page.locator('#guideName').innerText(),'白屋小村');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.stop),'village');
  await page.keyboard.press('Space');
  assert.equal(await map.getAttribute('aria-describedby'),'rideLocation');
  assert.ok(await page.locator('#rideGuide').isHidden());
});

test('a closed mobile map keeps distance and rider-relative guidance through a U-turn and arrival', async t => {
  const page = await openGame(t, {viewport:{width:320,height:568}, hasTouch:true, isMobile:true});
  const map = page.locator('#bRoute'), guide = page.locator('#rideGuide');
  const originalHeight = (await map.boundingBox()).height;
  await map.tap();
  await page.locator('[data-stop="crossing"]').tap();
  const initial = parseInt(await page.locator('#nextDist').innerText(),10);
  await page.locator('#routePanel [data-close]').tap();
  assert.ok(await guide.isVisible());
  assert.equal((await map.boundingBox()).height,originalHeight);
  assert.ok(await page.locator('#guideDistance').evaluate(el => {
    const guideEnd=el.getBoundingClientRect().right;
    return guideEnd <= document.querySelector('.route-chevron').getBoundingClientRect().left;
  }), 'Distance fits before the chevron at 320 px');
  assert.equal(await page.locator('#guideDistance').innerText(),initial+' m');
  const step = seconds => page.evaluate(duration => {
    for (let frame=0;frame<duration*20;frame++) {
      APP.Input.update(.05); APP.Rider.update(.05); APP.UI.update(.05);
    }
  }, seconds);
  await step(2);
  assert.ok(parseInt(await page.locator('#guideDistance').innerText(),10)<initial);
  await page.locator('#freeMode').tap();
  await page.evaluate(() => APP.UI.update(.2));
  const bearing = () => page.locator('#guideArrow').evaluate(el => {
    const matrix = new DOMMatrix(getComputedStyle(el).transform);
    return Math.atan2(matrix.b,matrix.a);
  });
  const forward = await bearing();
  await page.locator('#rideTurn').tap();
  await page.evaluate(() => APP.UI.update(.2));
  const reverse = await bearing();
  assert.ok(Math.cos(reverse-forward)<-.97, 'A U-turn reverses the destination arrow');
  await page.locator('#routeMode').tap();
  await step(35);
  assert.ok(await guide.isHidden());
  assert.equal(await page.locator('[data-stop="crossing"]').getAttribute('data-visited'),'true');
  assert.ok(await page.locator('#rideLocation').isVisible());
});
