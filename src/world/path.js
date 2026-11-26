const ROAD = { half: 2.05 };
const Path = (() => {
  // [角度°, 半径, 标高]
  const P = [
    [0, 65, 1.55], [20, 68, 1.45], [40, 66, 1.4], [60, 58, 1.4], [80, 50, 1.55], [100, 48, 2.1],
    [120, 53, 3.0], [140, 63, 4.2], [160, 71, 5.3], [180, 71, 5.9], [200, 63, 5.5], [220, 53, 4.6],
    [240, 47, 3.6], [260, 48, 2.8], [280, 54, 2.2], [300, 61, 1.9], [320, 64, 1.75], [340, 64, 1.65],
  ].map(([a, r, y]) => V(Math.cos(a * DEG) * r, y, Math.sin(a * DEG) * r));
  const n = P.length;
  const evalAt = (u, out) => { // u ∈ [0, n)
    const i = Math.floor(u), t = u - i, t2 = t * t, t3 = t2 * t;
    const w = [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6];
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) out.addScaledVector(P[mod(i - 1 + k, n)], w[k]);
    return out;
  };
  // 弧长重参数化
  const M = 4096, acc = new Float64Array(M + 1), p = V(), q = V();
  evalAt(0, p);
  for (let i = 1; i <= M; i++) { evalAt(((i / M) * n) % n, q); acc[i] = acc[i - 1] + Math.hypot(q.x - p.x, q.z - p.z); p.copy(q); }
  const L = acc[M], N = 1440, ds = L / N;
  const px = new Float64Array(N), py = new Float64Array(N), pz = new Float64Array(N), hd = new Float64Array(N), kp = new Float64Array(N), sl = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    const s = i * ds;
    while (acc[j + 1] < s) j++;
    evalAt((((j + (s - acc[j]) / (acc[j + 1] - acc[j])) / M) * n) % n, p);
    px[i] = p.x; py[i] = p.y; pz[i] = p.z;
  }
  for (let i = 0; i < N; i++) {
    const a = mod(i - 1, N), b = (i + 1) % N;
    hd[i] = Math.atan2(-(pz[b] - pz[a]), px[b] - px[a]);
    sl[i] = (py[b] - py[a]) / (2 * ds);
  }
  for (let i = 0; i < N; i++) kp[i] = wrapPi(hd[(i + 1) % N] - hd[mod(i - 1, N)]) / (2 * ds); // 左转为正
  /** 弧长 s 处的路面标架 */
  const at = (s, o) => {
    s = mod(s, L) / ds;
    const i = Math.floor(s) % N, j = (i + 1) % N, t = s - Math.floor(s);
    o.x = lerp(px[i], px[j], t); o.y = lerp(py[i], py[j], t); o.z = lerp(pz[i], pz[j], t);
    o.heading = hd[i] + wrapPi(hd[j] - hd[i]) * t;
    o.curv = lerp(kp[i], kp[j], t); o.slope = lerp(sl[i], sl[j], t);
    o.tx = Math.cos(o.heading); o.tz = -Math.sin(o.heading); // 前向
    o.nx = -o.tz; o.nz = o.tx;                               // 右向（岛心侧）
    return o;
  };
  // 按极角建索引，加速最近点查询
  const B = 720, byAng = new Int32Array(B).fill(-1);
  for (let i = 0; i < N; i++) byAng[Math.floor((mod(Math.atan2(pz[i], px[i]), TAU) / TAU) * B) % B] = i;
  for (let k = 0; k < 2 * B; k++) if (byAng[k % B] < 0) byAng[k % B] = byAng[(k + B - 1) % B];
  const tangentX = hd.map(a => Math.cos(a)), tangentZ = hd.map(a => -Math.sin(a));
  function loopIndex(i) { return i < 0 ? i + N : i >= N ? i - N : i; }
  function distanceSquared(i, x, z) {
    const k = loopIndex(i), dx = x - px[k], dz = z - pz[k];
    return dx * dx + dz * dz;
  }
  /** 最近路面点：返回弧长 s、带符号横距 d（+ 内陆 / − 临海）与路面标高 */
  const near = (x, z, o) => {
    const c = byAng[Math.floor((mod(Math.atan2(z, x), TAU) / TAU) * B) % B];
    let best = 1e9, bi = c;
    for (let i = c - 96; i <= c + 96; i += 8) {
      const d = distanceSquared(i, x, z);
      if (d < best) { best = d; bi = i; }
    }
    for (let step = 4; step >= 1; step /= 2) {
      const left = bi - step, right = bi + step;
      const dl = distanceSquared(left, x, z), dr = distanceSquared(right, x, z);
      if (dl < best) { best = dl; bi = left; }
      if (dr < best) { best = dr; bi = right; }
    }
    bi = loopIndex(bi);
    const tx = tangentX[bi], tz = tangentZ[bi], dx = x - px[bi], dz = z - pz[bi];
    o.s = mod(bi * ds + dx * tx + dz * tz, L);
    o.d = dx * -tz + dz * tx;
    o.y = py[bi] + sl[bi] * (dx * tx + dz * tz);
    return o;
  };
  /** 极角（度）对应的弧长 */
  const sAtDeg = deg => { const b = byAng[Math.floor((mod(deg, 360) / 360) * B) % B]; return b * ds; };
  const degAt = (x, z) => mod(Math.atan2(z, x) / DEG, 360);
  return { L, at, near, sAtDeg, degAt, N, ds };
})();
