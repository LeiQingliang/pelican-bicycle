const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {startGame} = require('./browser-fixture.cjs');

let game;
before(async () => { game = await startGame(); });
after(() => game?.close());

async function openCamera(t) {
  const context = await game.browser.newContext({viewport: {width: 844, height: 390}, reducedMotion:'reduce'});
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(game.address);
  await page.waitForFunction(() => window.APP && document.body.classList.contains('ready'), null, {timeout:120000});
  await page.evaluate(() => APP.pause(true));
  return page;
}

test('a manually zoomed camera retains its framing through rotation', async t => {
  const page = await openCamera(t);
  await page.mouse.move(500, 200);
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(() => APP.Cam.st.free);
  const distance = () => page.evaluate(() => {
    APP.Cam.update(1/60, 0);
    return APP.Cam.goal.dist;
  });
  const landscape = await distance();
  await page.setViewportSize({width:390, height:844});
  await page.waitForFunction(() => APP.camera.aspect < .5);
  const portrait = await distance();
  assert.ok(Math.abs(portrait / landscape - .82 * 844 / 390) < .001,
    `free camera distance, landscape ${landscape}, portrait ${portrait}`);
  await page.setViewportSize({width:844, height:390});
  await page.waitForFunction(() => APP.camera.aspect > 2);
  assert.ok(Math.abs(await distance() - landscape) < .001);
});

test('zooming out keeps a roadside building behind the camera and releases the boom when clear', async t => {
  const page = await openCamera(t);
  const result = await page.evaluate(() => {
    const {Cam, Rider, Path, Flora, camera, THREE} = APP;
    // Ride to the village and aim the orbit directly through a real house.
    const road = Path.sAtDeg(80);
    for (let i=0; i<2000 && Math.abs(Rider.st.s-road)>.25; i++) Rider.update(.05);
    Cam.set('side', true);
    const settle = () => { for (let i=0; i<180; i++) Cam.update(1/60, 0); };
    settle();
    const forward = new THREE.Vector3(Math.cos(Cam.st.hd), 0, -Math.sin(Cam.st.hd));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const target = Rider.root.position.clone().addScaledVector(forward, Cam.cur.t.x).addScaledVector(right, Cam.cur.t.z);
    target.y = Cam.st.py + Cam.cur.t.y;
    const house = Flora.blocked.filter(o=>o.building).sort((a,b)=>
      Math.hypot(a.x-target.x,a.z-target.z) - Math.hypot(b.x-target.x,b.z-target.z))[0];
    const toHouse = new THREE.Vector3(house.x-target.x, 0, house.z-target.z);
    const angle = Math.atan2(toHouse.dot(right), toHouse.dot(forward));
    Cam.orbit((Cam.cur.az-angle)/.0062, -Cam.cur.el/.0048);
    Cam.zoom(35/Cam.goal.dist);
    settle();
    const depth = camera.position.distanceTo(target);
    // Look almost straight overhead, clearing the roof without changing the zoom.
    Cam.orbit(0, 500);
    settle();
    return {depth, houseDistance:toHouse.length(), requested:Cam.goal.dist, recovered:camera.position.distanceTo(target)};
  });
  assert.ok(result.houseDistance > 5 && result.houseDistance < result.requested - 5, JSON.stringify(result));
  assert.ok(result.depth < result.houseDistance - 1, JSON.stringify(result));
  assert.ok(Math.abs(result.recovered - result.requested) < .1, JSON.stringify(result));
});
