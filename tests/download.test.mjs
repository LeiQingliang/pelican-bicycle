import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {loadModelFiles} from '../gesture-assets/download.mjs';
import {packs, partSize} from '../gesture-assets/packs.mjs';

const firstModelPart = packs.model.prefix + '-0.bin';
const fileName = url => url.pathname.split('/').pop();
const responseFor = async url => new Response(await readFile(url));

test('one same-length corrupt part is evicted and fetched again; healthy parts are kept', async t => {
  const calls = new Map();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const name = fileName(url);
    const modes = calls.get(name) || [];
    modes.push(options.cache);
    calls.set(name, modes);
    if (name === firstModelPart && modes.length === 1) {
      const bytes = await readFile(url);
      bytes[128] ^= 0x80;
      return new Response(bytes);
    }
    return responseFor(url);
  });
  const data = await loadModelFiles(true, () => {});
  assert.deepEqual(data.model, new Uint8Array(await readFile(new URL('../gesture-assets/' + packs.model.path, import.meta.url))));
  assert.deepEqual(data.wasm, new Uint8Array(await readFile(new URL('../gesture-assets/' + packs.simd.path, import.meta.url))));
  assert.deepEqual(calls.get(firstModelPart), ['force-cache', 'reload']);
  for (const [name, modes] of calls) {
    if (name !== firstModelPart) assert.deepEqual(modes, ['force-cache']);
  }
});

test('cancelling a partial download stops in-flight requests and reuses the completed part on restart', async t => {
  const cancel = new AbortController();
  const cache = new Map();
  let interrupted = 0, cachedHits = 0, firstRun = true;
  t.mock.method(globalThis, 'fetch', async (url, {signal, cache: mode}) => {
    const name = fileName(url);
    if (firstRun && name !== firstModelPart) {
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          interrupted++;
          reject(signal.reason);
        }, {once: true});
      });
    }
    if (mode === 'force-cache' && cache.has(name)) {
      cachedHits++;
      return new Response(cache.get(name));
    }
    const bytes = await readFile(url);
    cache.set(name, bytes);
    return new Response(bytes);
  });
  await assert.rejects(loadModelFiles(false, event => {
    if (event.bytes >= partSize) cancel.abort();
  }, cancel.signal), {name: 'AbortError'});
  assert.ok(interrupted > 0);
  firstRun = false;
  const result = await loadModelFiles(false, () => {});
  assert.equal(cachedHits, 1);
  assert.equal(result.wasm.length, packs.scalar.rawBytes);
});

test('the uncompressed fallback also replaces cached corrupt content', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (fileName(url) === packs.model.path && options.cache !== 'reload') {
      const bytes = await readFile(url);
      bytes[128] ^= 0x80;
      return new Response(bytes);
    }
    return responseFor(url);
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'DecompressionStream');
  Object.defineProperty(globalThis, 'DecompressionStream', {value: undefined, configurable: true});
  t.after(() => Object.defineProperty(globalThis, 'DecompressionStream', original));
  const files = await loadModelFiles(false, () => {});
  assert.equal(files.model.length, packs.model.rawBytes);
});
