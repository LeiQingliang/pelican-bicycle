const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {existsSync} = require('node:fs');
const path = require('node:path');
const {createInterface} = require('node:readline');
const {chromium} = require('playwright-core');

// Allocate the port in the server process so concurrent checkouts cannot collide.
async function startGame() {
  const site = path.resolve(__dirname, '../dist');
  assert.ok(existsSync(path.join(site, 'index.html')), 'Run python scripts/build.py first');
  const server = spawn(process.env.PYTHON || 'python', [
    '-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '--directory', site
  ], {stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true});
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Local game server did not start')), 15000);
      server.once('error', error => { clearTimeout(timer); reject(error); });
      server.once('exit', code => { clearTimeout(timer); reject(Error('Server exited: ' + code)); });
      const output = createInterface({input: server.stdout});
      output.on('line', line => {
        const match = line.match(/port (\d+)/);
        if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1] + '/'); }
      });
    });
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--enable-unsafe-swiftshader']
    });
    return {browser, address, close: async () => {
      try { await browser.close(); }
      finally { server.kill(); }
    }};
  } catch (error) {
    server.kill();
    throw error;
  }
}

module.exports = {startGame};
