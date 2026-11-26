'use strict';
let engine;
self.onmessage = async ({data}) => {
  try {
    if (data.type === 'init') {
      const {createHandEngine} = await import('./hand-engine.mjs');
      engine = await createHandEngine();
      self.postMessage({type:'ready'});
    } else if (data.type === 'frame') {
      const hand = engine.read(data.frame, data.time);
      self.postMessage({type:'result', time:data.time, hand});
    }
  } catch {
    self.postMessage({type:'error'});
  } finally {
    data.frame?.close();
  }
};
