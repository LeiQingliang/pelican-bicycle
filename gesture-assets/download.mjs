import {partSize, packs} from './packs.mjs?v=3';

async function verify(bytes, expected) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  if (hex !== expected) throw Error('Asset checksum mismatch');
}

// Independent immutable parts allow a slow or interrupted transfer to retry a
// single part. Both assets share one connection budget.
export async function loadModelFiles(simd, progress, signal) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const packed = typeof DecompressionStream === 'function';
  const needed = [packs.model, simd ? packs.simd : packs.scalar];
  const jobs = [], buffers = [];
  for (const [asset, item] of needed.entries()) {
    const length = packed ? item.gzipBytes : item.rawBytes;
    buffers.push(new Uint8Array(length));
    const stride = packed ? partSize : length;
    for (let offset=0, index=0; offset<length; offset+=stride,index++) {
      jobs.push({asset,offset,index,expected:Math.min(stride,length-offset),received:0,
        sha256:packed ? item.partSha256[index] : item.sha256,
        url:new URL(packed ? './packed/'+item.prefix+'-'+index+'.bin' : './'+item.path,import.meta.url)});
    }
  }
  // Interleave model and runtime parts so neither waits for the other to start.
  jobs.sort((a,b)=>a.index-b.index || a.asset-b.asset);
  const total = buffers[0].length+buffers[1].length;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  if (signal?.aborted) abort();
  let lastReport = -Infinity, next = 0;
  function report(force, retry = false) {
    const now=performance.now();
    if (force || now-lastReport>180) {
      lastReport=now;
      progress({stage:'transfer',bytes:jobs.reduce((n,j)=>n+j.received,0),total,retry});
    }
  }
  async function read(job) {
    for (let attempt=0; attempt<3; attempt++) {
      if (controller.signal.aborted) throw new DOMException('Cancelled','AbortError');
      const transfer = new AbortController();
      const interrupt = () => transfer.abort();
      controller.signal.addEventListener('abort',interrupt,{once:true});
      let timeout;
      // Timeout only a request with no new bytes. Slow, healthy transfers can finish.
      const renewed = () => { clearTimeout(timeout); timeout=setTimeout(interrupt,40000); };
      try {
        job.received=0;
        if(attempt) report(true,true);
        renewed();
        // Fingerprinted parts are immutable. Keep completed parts across cancellations,
        // even after their HTTP freshness lifetime; a corrupt cached response is reloaded.
        const cache = attempt ? 'reload' : packed ? 'force-cache' : 'default';
        const response=await fetch(job.url,{signal:transfer.signal,cache});
        if (!response.ok) throw Error('HTTP '+response.status);
        const target=buffers[job.asset];
        function append(chunk) {
          if (job.received+chunk.byteLength>job.expected) throw Error('Oversized asset');
          target.set(chunk,job.offset+job.received);job.received+=chunk.byteLength;
          renewed();report(false);
        }
        if(response.body) {
          const reader=response.body.getReader();
          try {
            for (;;) { const {value,done}=await reader.read(); if(done) break; append(value); }
          } finally { reader.releaseLock(); }
        } else append(new Uint8Array(await response.arrayBuffer()));
        if(job.received!==job.expected) throw Error('Incomplete asset');
        await verify(target.subarray(job.offset, job.offset + job.expected), job.sha256);
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        report(true);
        return;
      } catch(error) {
        transfer.abort();
        if(attempt===2 || controller.signal.aborted) throw error;
      } finally {
        clearTimeout(timeout);controller.signal.removeEventListener('abort',interrupt);
      }
    }
  }
  async function pump() { while(next < jobs.length) { const job=jobs[next++];await read(job); } }
  try {
    report(true);
    await Promise.all(Array.from({length:Math.min(6,jobs.length)},pump));
    progress({stage:'prepare'});
    const contents=await Promise.all(buffers.map(async (buffer,i)=>{
      if (!packed) return buffer; // The single raw transfer was already verified.
      const data=new Uint8Array(await new Response(
        new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
      ).arrayBuffer());
      if(data.length!==needed[i].rawBytes) throw Error('Incorrect asset length');
      await verify(data, needed[i].sha256);
      return data;
    }));
    if(controller.signal.aborted) throw new DOMException('Cancelled','AbortError');
    return {model:contents[0],wasm:contents[1]};
  } finally { abort();signal?.removeEventListener('abort',abort); }
}
