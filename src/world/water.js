const Water = (() => {
  /** 用随机相位的整数波数正弦叠加出可无缝平铺的波面，存 (∂h/∂x, ∂h/∂z, h) */
  const waveTexture = () => {
    const N = 256, R = rng(77), waves = [];
    for (let i = 0; i < 64; i++) {
      const k = 1 + Math.floor(Math.pow(R(), 1.7) * 26), ang = (R() - 0.5) * 2.3 + 0.35;
      const kx = Math.round(Math.cos(ang) * k), ky = Math.round(Math.sin(ang) * k);
      if (!kx && !ky) continue;
      waves.push({ kx, ky, p: R() * TAU, a: Math.pow(Math.hypot(kx, ky), -1.35) });
    }
    // 可分离正弦：sin(a+b) 展开，避免 N²·波数 次三角函数
    const tab = waves.map(w => ({
      ...w,
      cx: Float32Array.from({ length: N }, (_, i) => Math.cos((TAU * w.kx * i) / N + w.p)), sx: Float32Array.from({ length: N }, (_, i) => Math.sin((TAU * w.kx * i) / N + w.p)),
      cy: Float32Array.from({ length: N }, (_, i) => Math.cos((TAU * w.ky * i) / N)), sy: Float32Array.from({ length: N }, (_, i) => Math.sin((TAU * w.ky * i) / N)),
    }));
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let gx = 0, gy = 0, h = 0;
      for (const w of tab) {
        const s = w.sx[x] * w.cy[y] + w.cx[x] * w.sy[y], c = w.cx[x] * w.cy[y] - w.sx[x] * w.sy[y];
        h += w.a * s; gx += w.a * w.kx * c; gy += w.a * w.ky * c;
      }
      const o = (y * N + x) * 4;
      d[o] = clamp(128 + gx * 17, 0, 255); d[o + 1] = clamp(128 + gy * 17, 0, 255); d[o + 2] = clamp(128 + h * 42, 0, 255); d[o + 3] = 255;
    }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  const uni = { ...G, uWave: { value: null }, uHeight: { value: null }, uSunI: { value: 3 }, uFog: { value: 0.0015 }, uRipple: { value: [0, 1, 2, 3].map(() => new Vector4(0, 0, -99, 0)) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      uniform float uTime; varying vec3 vW; ${GLSL_SST}
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        float f=sst(900.,60.,length(w.xz));
        w.y+=f*(sin(w.x*.21+uTime*.9)*.045+sin(w.z*.17-uTime*.7+1.3)*.05+sin((w.x+w.z)*.09+uTime*.5)*.05);
        vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vW; uniform sampler2D uWave,uHeight; uniform float uSunI,uFog; uniform vec4 uRipple[4];
      ${GLSL_SKY_DECL}${GLSL_NOISE}${GLSL_SKY}
      void main(){
        vec2 p=vW.xz; vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; float t=uTime;
        vec2 huv=p/${Terrain.SIZE.toFixed(1)}+.5;
        float edge=max(abs(huv.x-.5),abs(huv.y-.5));
        float gy=edge<.5?texture2D(uHeight,huv).r:-6.; gy=mix(gy,-6.,sst(.44,.5,edge));
        float depth=max(vW.y-gy,0.);
        // 三层波谱叠加，远处渐隐高频
        vec2 wp=p+9.*vec2(vnoise(p*.021),vnoise(p*.021+37.)); float big=fbm3(p*.0075+t*.006);
        vec2 s1=texture2D(uWave,wp/67.+vec2(t*.0085,t*.004)).xy-.5; s1=s1*.5+(texture2D(uWave,mat2(.31,.95,-.95,.31)*wp/151.-vec2(t*.003,t*.005)).xy-.5)*.5;
        vec2 s2=texture2D(uWave,mat2(.8,.6,-.6,.8)*p/19.+vec2(-t*.013,t*.017)).xy-.5;
        vec2 s3=texture2D(uWave,mat2(.6,-.8,.8,.6)*p/5.3+vec2(t*.045,-t*.03)).xy-.5;
        vec2 s4=texture2D(uWave,p/1.9+vec2(-t*.09,t*.07)).xy-.5;
        float nearK=sst(150.,10.,dist);
        vec2 slope=s1*.2+s2*(.2+.18*big)+s3*.30*sst(420.,20.,dist)+s4*.2*nearK;
        for(int i=0;i<4;i++){ float a=t-uRipple[i].z; if(a>0.&&a<3.5){ vec2 q=p-uRipple[i].xy; float r=length(q);
          float rk=(r-a*1.9)*1.6; float w=exp(-rk*rk)*exp(-a*1.1); slope+=normalize(q+1e-4)*sin((r-a*1.9)*9.)*w*1.4; } }
        slope*=mix(1.,.55,sst(60.,900.,dist))*sst(-.05,.8,depth);
        vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
        float nv=clamp(dot(N,V),0.,1.);
        float F=.02+.98*pow(1.-nv,5.); F=min(F,.62);
        vec3 R=reflect(-V,N); R.y=abs(R.y)*.8+.10+.12*sst(700.,40.,dist); // 波面平均坡度让反射偏向更高的天空
        vec3 refl=skyBase(normalize(R));
        // 水体：浅滩青绿 → 深海蓝，随日光明暗
        float day=1.-uNight; float sy=clamp(uSunDir.y*1.6+.15,0.,1.);
        vec3 amb=(uZenith*.55+uHorizon*.45)*.9+uSunCol*sy*uSunI*.13*day;
        vec3 shallow=vec3(.16,.58,.52), mid=vec3(.022,.25,.32), deep=vec3(.008,.088,.175);
        vec3 body=mix(shallow,mid,1.-exp(-depth*.75)); body=mix(body,deep,1.-exp(-depth*.22)); body*=.82+.42*big;
        float crest=texture2D(uWave,mat2(.8,.6,-.6,.8)*wp/19.+vec2(-t*.013,t*.017)).z; crest=mix(.5,crest,sst(110.,12.,dist));
        body+=vec3(.03,.16,.13)*sst(.5,.95,crest)*.55;
        body*=amb;
        vec3 L=uNight>.5?uMoonDir:uSunDir;
        body+=vec3(.06,.30,.24)*uSunCol*pow(max(dot(-V,L),0.),3.)*sst(.45,.9,crest)*.5*day;
        vec3 col=mix(body,refl,F);
        // 日光（或月光）碎金
        vec3 Hh=normalize(V+L); float nh=clamp(dot(N,Hh),0.,1.);
        float spec=pow(nh,520.)*7.5+pow(nh,90.)*.32;
        vec3 lc=uNight>.5?vec3(.75,.85,1.)*.65*uNight:uSunCol*uSunI*(.4+.6*sst(-.02,.12,uSunDir.y));
        col+=lc*spec*sst(0.,.35,depth);
        // 岸线泡沫
        float fn=fbm3(p*1.3+vec2(t*.12,-t*.09)), fn2=vnoise(p*6.+t*.4);
        float lap=sin(t*.62+fbm3(p*.07)*7.)*.16;
        float d2=depth+lap+(fn-.45)*.5;
        float foam=sst(.30,.03,d2)*sst(.25,.6,fn+fn2*.35);
        float band=sst(.80,.98,sin(depth*5.4+t*.85+fn*5.))*sst(1.35,.15,depth)*sst(.42,.72,fn2*.5+fn*.6);
        foam=clamp(foam+band*.75,0.,1.);
        vec3 foamC=(uZenith*.35+uHorizon*.6+uSunCol*sy*uSunI*.17*day)*.92;
        col=mix(col,foamC,foam*.88);
        float alpha=mix(sst(-.03,1.15,depth)*.86+.1,1.,clamp(F*1.1+sst(.8,3.,depth),0.,1.));
        alpha=max(alpha,foam*.9)*sst(0.,.06,depth);
        // 远处溶进地平线
        vec3 hd=normalize(vec3(-V.x,.004,-V.z)); vec3 hz=skyBase(hd);
        float fog=1.-exp(-pow(dist*uFog*.5,1.5)); fog=max(fog,sst(1300.,3300.,dist));
        col=mix(col,hz,fog);
        gl_FragColor=vec4(col,max(alpha,fog));
      }`,
  });
  const build = () => {
    uni.uWave.value = waveTexture(); uni.uHeight.value = Terrain.heightTexture();
    const pos = [], idx = [], R = [], seg = 144;
    for (let r = 34; r < 3500; r += Math.max(1.6, (r - 30) * 0.045)) R.push(r);
    R.push(3560);
    R.forEach(r => { for (let j = 0; j <= seg; j++) { const a = (j / seg) * TAU; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } });
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = new Mesh(g, mat);
    m.frustumCulled = false; m.renderOrder = 2;
    scene.add(m);
    return m;
  };
  let ri = 0;
  /** 在海面某点激起一圈涟漪 */
  const ripple = (x, z) => { uni.uRipple.value[ri++ % 4].set(x, z, G.uTime.value, 0); };
  const update = () => { uni.uSunI.value = Atmos.st.sunI; uni.uFog.value = scene.fog.density; };
  return { build, update, ripple };
})();
