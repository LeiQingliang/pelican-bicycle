'use strict';
let engine;
self.onmessage = async ({data}) => {
  try {
    if (data.type === 'init') {
      const {createHandEngine} = await import('./hand-engine.mjs?v=2');
      engine = await createHandEngine(event => self.postMessage({type:'progress',event}));
      self.postMessage({type:'ready'});
    } else if (data.type === 'frame') {
      const hand = engine.read(data.frame, data.time);
      self.postMessage({type:'result', time:data.time, hand});
    }
  } catch(error) {
    self.postMessage({type:'error',reason:error.message});
  } finally {
    data.frame?.close();
  }
};
