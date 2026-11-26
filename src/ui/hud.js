const UI = (() => {
  const $ = id => document.getElementById(id);
  const st = Rider.st, toast = $('toast'), tip = $('tip');
  const text = (node, value) => { const s = String(value); if (node.textContent !== s) node.textContent = s; };
  const button = (id, fn) => $(id).addEventListener('click', fn);
  const pressed = (id, value) => $(id).setAttribute('aria-pressed', String(value));
  let toastTimer;
  function say(message) {
    text(toast, message); toast.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('on'), 2200);
  }

  // Each mask is drawn once. All controls share the same stroke and inherit their text colour.
  const shapes = {
    camera: 'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    fish: 'M3 12q7-12 15-2l4-3v10l-4-3Q10 24 3 12z M8 9q3 3 0 6 M6.5 11.5h.2',
    feather: 'M4 21l12-13 M6.5 17.5C4 12 11 2 20 3c2 7-3 16-12 15 M12 13h4',
    sliders: 'M3 7h7m5 0h6 M3 17h11m5 0h2 M14 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    sound: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
    mute: 'M3 9h4l5-5v16l-5-5H3z M16 10l5 5m0-5-5 5',
    pause: 'M8 5v14 M16 5v14', play: 'M7 4l13 8-13 8z',
    help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 5 M12 17h.01',
    hide: 'M3 3l18 18 M9 6q7-3 13 6-1.5 2.4-4 4 M6 7Q3.5 9 2 12q8 11 16 6 M9 10q-1 5 4.5 5',
    show: 'M2 12q10-15 20 0-10 15-20 0z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    down:'M5 9l7 7 7-7', up:'M5 15l7-7 7 7'
  };
  const masks = new Map();
  function icon(element, name) {
    if (!masks.has(name)) {
      const c = document.createElement('canvas'); c.width = c.height = 72;
      const ctx = c.getContext('2d');
      ctx.scale(3, 3); ctx.lineWidth = name === 'pause' ? 3 : 1.75;
      ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(new Path2D(shapes[name]));
      masks.set(name, 'url(' + c.toDataURL() + ')');
    }
    element.style.setProperty('--glyph', masks.get(name));
    element.setAttribute('aria-hidden', 'true');
  }
  for (const el of document.querySelectorAll('[data-icon]')) icon(el, el.dataset.icon);

  // A standalone copy has no downloads directory, including when served by localhost.
  if (location.protocol === 'file:' || !document.querySelector('script[src]')) {
    $('offlineDownload').href = 'https://leiqingliang.github.io/pelican-bicycle/downloads/pelican-bicycle.zip';
  }
  // Move the same controls when space changes, keeping values and event handlers.
  const compactLayout = matchMedia('(max-width:700px), (max-height:440px) and (pointer:coarse)');
  const sliderGroup = document.querySelector('.dock .sliders');
  const morePanel = $('morePanel'), readings = morePanel.querySelector('.compact-readings');
  const mainReadings = document.querySelector('.metrics dl');
  const secondaryReadings = Array.from(mainReadings.children).slice(1);
  function fitCockpit() {
    const focused = document.activeElement;
    const sliderFocused = sliderGroup.contains(focused);
    if (compactLayout.matches) {
      morePanel.insertBefore(sliderGroup, morePanel.querySelector('.more-grid'));
      readings.append(...secondaryReadings);
    } else {
      document.querySelector('.dock').insertBefore(sliderGroup, document.querySelector('.actions'));
      mainReadings.append(...secondaryReadings);
    }
    if (sliderFocused) {
      (compactLayout.matches && morePanel.hidden ? $('bMore') : focused).focus({preventScroll:true});
    }
  }
  fitCockpit();
  compactLayout.addEventListener('change', fitCockpit);
  // Let arrows scroll open panels just as they do a native scroll container.
  for (const panel of document.querySelectorAll('.pop')) panel.addEventListener('keydown', event => {
    if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(event.key) &&
        !event.shiftKey && panel.scrollHeight > panel.clientHeight) event.stopPropagation();
  });

  let open = null;
  function closePanel(restore = false) {
    if (!open) return;
    const {trigger, panel} = open; open = null;
    panel.hidden = true; trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus({preventScroll:true});
  }
  function disclosure(id, panelId) {
    const trigger = $(id), panel = $(panelId);
    trigger.addEventListener('click', event => {
      const same = open?.panel === panel;
      closePanel(); if (same) return;
      open = {trigger,panel}; panel.hidden = false; panel.scrollTop = 0; trigger.setAttribute('aria-expanded', 'true');
      if (id === 'bRoute') refreshRoute(true);
      if (event.detail === 0) (panel.querySelector('button[aria-pressed="true"]') || panel.querySelector('button'))?.focus({preventScroll:true});
    });
  }
  disclosure('sensorMenu','sensorPanel'); disclosure('bRoute','routePanel'); disclosure('bHelp','help');
  disclosure('bCamera','cameraPanel'); disclosure('bMore','morePanel');
  for (const el of document.querySelectorAll('[data-close]')) el.onclick = () => closePanel(true);
  function outside(event) {
    if (open && !open.panel.contains(event.target) && !open.trigger.contains(event.target)) closePanel();
  }
  document.addEventListener('pointerdown', outside); document.addEventListener('focusin', outside);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.preventDefault(); closePanel(true); } });
  const hide = value => {
    closePanel(); tip.classList.remove('on');
    document.body.classList.toggle('bare', value);
    $(value ? 'bShow' : 'bHide').focus({preventScroll:true});
  };
  button('bHide', () => hide(true)); button('bShow', () => hide(false));
  Fx.on('toggleUI', () => hide(!document.body.classList.contains('bare')));

  const cams = $('cams');
  Object.entries(Cam.PRESET).forEach(([k,p],i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k;
    b.append(document.createTextNode(p.name));
    const shortcut = document.createElement('span'); shortcut.textContent = String(i+1); shortcut.setAttribute('aria-hidden','true'); b.append(shortcut);
    b.title = p.name + '机位 (' + (i+1) + ')';
    b.onclick = () => { Cam.set(k); closePanel(true); }; cams.append(b);
  });
  function mark(k) {
    for (const b of cams.children) b.setAttribute('aria-pressed', String(b.dataset.k === k));
    const name = Cam.PRESET[k]?.name || '自由'; text($('camName'), name);
    $('bCamera').setAttribute('aria-label', '选择机位，当前' + name);
  }
  Fx.on('cam', mark);

  const rE = $('rEffort'), rT = $('rTime'), oE = $('oEffort'), oT = $('oTime');
  function setEffort(value) {
    const pct = Math.round(value * 100);
    const label = pct <= 1 ? '滑行' : pct < 35 ? '悠闲' : pct < 70 ? '巡航' : pct < 90 ? '用力' : '冲刺';
    rE.value = pct; rE.style.setProperty('--p', value); text(oE,label);
    rE.setAttribute('aria-valuetext', pct + '%，' + label);
  }
  rE.oninput = () => RideControl.effort(Number(rE.value)/100);
  Fx.on('effort', setEffort);
  let auto = false, tod = 17.2, lastMinute = -1;
  function setTime(hour) {
    tod = mod(hour, 24);
    const minute = Math.floor(tod * 60 + 1e-8) % 1440;
    if (minute === lastMinute) return;
    lastMinute = minute; rT.value = minute;
    const label = String(Math.floor(minute/60)).padStart(2,'0') + ':' + String(minute%60).padStart(2,'0');
    text(oT,label); rT.setAttribute('aria-valuetext',label);
  }
  function chooseTime(hour) { setTime(hour); Atmos.update(tod); }
  rT.oninput = () => { auto = false; pressed('bDay', false); chooseTime(Number(rT.value) / 60); };
  button('bDay', () => { auto = !auto; pressed('bDay', auto); say(auto ? '已开启自动昼夜' : '已固定岛上时刻'); });
  const actions = {bFeed:Act.feed,bWing:Act.spread,bBell:Act.bell,bHonk:Act.honk,bPaint:Act.paint,bPause:Act.pause,bSlow:Act.slow,bSound:Sound.toggle};
  for (const [id, act] of Object.entries(actions)) button(id, () => act());
  button('bLeft', () => RideControl.action('left')); button('bRight', () => RideControl.action('right'));
  button('bQuality', () => Fx.emit('quality'));
  Fx.on('qualityChanged', name => { text($('qValue'),name); say('画质 · ' + name); });
  Fx.on('soundError', say);
  Fx.on('spread', value => pressed('bWing',value));
  Fx.on('slow', value => { pressed('bSlow',value); say(value ? '慢放 · ¼ 速' : '已恢复常速'); });
  Fx.on('pause', value => {
    pressed('bPause', value); icon($('bPause').firstElementChild, value ? 'play' : 'pause');
    $('bPause').title = value ? '继续骑行 (P)' : '暂停骑行 (P)';
    $('bPause').setAttribute('aria-label', value ? '继续骑行' : '暂停骑行');
  });
  Fx.on('sound', value => {
    const button = $('bSound');
    pressed('bSound', value);
    icon(button.firstElementChild, value ? 'sound' : 'mute');
    button.disabled = Sound.voiceMuted;
    button.title = Sound.voiceMuted ? '语音模式下游戏已静音' : value ? '关闭声音 (M)' : '开启声音 (M)';
    button.setAttribute('aria-label', Sound.voiceMuted ? button.title : '游戏声音');
  });
  Fx.on('paint', name => say('车漆 · ' + name));
  Fx.on('catch', n => { text($('sFish'),n); say('接住了 · 第 ' + n + ' 尾鱼'); });
  Fx.on('hover', hit => {
    if (!hit || open || document.body.classList.contains('bare')) { tip.classList.remove('on'); return; }
    text(tip,hit.text); tip.classList.add('on');
    const x = Math.max(6, Math.min(hit.x + 16, innerWidth - tip.offsetWidth - 8));
    const y = Math.max(6, Math.min(hit.y + 17, innerHeight - tip.offsetHeight - 8));
    tip.style.transform = 'translate('+x+'px,'+y+'px)';
  });
  Fx.on('grab', () => { tip.classList.remove('on'); closePanel(); });

  // The road, shoreline and map cursor use the same path coordinates as the bicycle.
  const stampKey='pelican-bicycle.landmarks.v1.';
  const startS=st.s;
  const stops=[
    ['crossing',26,0,'鹈鹕斑马线',.93,.58], ['pier',60,-19,'栈桥码头',.87,.87],
    ['village',90,20.5,'白屋小村',.39,.94], ['lighthouse',166,-15.5,'海角灯塔',.045,.55],
    ['lavender',286,15,'薰衣草田',.74,.12]
  ].map(([id,angle,offset,name,lx,ly])=>{
    const s=Path.sAtDeg(angle), road=Path.at(s,{});
    const button=document.createElement('button'), mark=document.createElement('span');
    button.type='button'; button.dataset.stop=id;
    mark.className='stamp-mark'; mark.setAttribute('aria-hidden','true');
    button.append(mark,document.createTextNode(name)); $('stampList').append(button);
    return {id,s,road,offset,name,lx,ly,button,mark,visited:false};
  });
  let destination=null;
  // A single key per landmark lets two open tabs discover different places without overwriting either visit.
  function readStamps() {
    try {
      for (const stop of stops) stop.visited=localStorage.getItem(stampKey+stop.id)==='1';
    } catch {}
  }
  function updateStamps() {
    const count=stops.filter(stop=>stop.visited).length;
    text($('stampCount'),count+' / '+stops.length+' 处');
    $('rideLocation').hidden=Boolean(destination);
    $('rideGuide').hidden=!destination;
    $('bRoute').setAttribute('aria-describedby',destination?'rideGuide':'rideLocation');
    if (destination) text($('guideName'),destination.name);
    for (const stop of stops) {
      stop.button.dataset.visited=String(stop.visited);
      stop.button.setAttribute('aria-pressed',String(destination===stop));
      stop.button.setAttribute('aria-label',stop.name+'，'+(stop.visited?'已探访':'未探访'));
      text(stop.mark,stop.visited?'✓':'');
    }
  }
  // The scenic site and its roadside entrance are both valid approaches.
  function offsetToVisit(stop,p) {
    const dx=p.x-stop.road.x, dz=p.z-stop.road.z;
    const lateral=clamp(dx*stop.road.nx+dz*stop.road.nz,Math.min(0,stop.offset),Math.max(0,stop.offset));
    return {x:lateral*stop.road.nx-dx, z:lateral*stop.road.nz-dz};
  }
  function visitDistance(stop,p) {
    const offset=offsetToVisit(stop,p);
    return Math.hypot(offset.x,offset.z);
  }
  for (const stop of stops) stop.button.addEventListener('click',()=>{
    destination=destination===stop ? null : stop;
    updateStamps();
    say(destination?'目的地 · '+destination.name:'已取消目的地');
    refreshRoute(true);
  });
  // Arrow keys navigate this two-column list without steering the bicycle behind the map.
  $('stampList').addEventListener('keydown',event=>{
    const index=stops.findIndex(stop=>stop.button===event.target);
    if (index<0 || event.altKey || event.metaKey || event.ctrlKey) return;
    const last=stops.length-1;
    const rowStart=index-index%2;
    let next=index;
    switch (event.key) {
      case 'ArrowLeft': if (index%2) next--; break;
      case 'ArrowRight': if (!(index%2)) next=Math.min(last,index+1); break;
      case 'ArrowUp': if (index>=2) next-=2; break;
      case 'ArrowDown': if (rowStart+2<=last) next=Math.min(last,index+2); break;
      case 'Home': next=0; break;
      case 'End': next=last; break;
      default: return;
    }
    event.preventDefault(); event.stopPropagation();
    stops[next].button.focus();
  });
  addEventListener('storage',event=>{
    if (event.key!==null && !stops.some(stop=>stampKey+stop.id===event.key)) return;
    readStamps(); updateStamps();
    if (drawMini) refreshRoute(true);
  });
  readStamps(); updateStamps();

  const ring = [];
  for (let i = 0; i < 144; i++) {
    const p = Path.at(startS + i * Path.L / 144, {});
    ring.push([p.x,p.z]);
  }
  // Bake the cartographic relief once, after Terrain.build has populated its height field.
  const mapExtent = 188;
  let relief;
  function terrainPlate() {
    if (relief) return relief;
    const n = 512, size = mapExtent*2, pixel = size/n;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = n;
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(n,n);
    const heights = new Float32Array(n*n);
    for (let row=0; row<n; row++) for (let col=0; col<n; col++) {
      heights[row*n+col] = Terrain.groundY((col+.5)*pixel-mapExtent,(row+.5)*pixel-mapExtent);
    }
    const sea=[189,214,202], shoal=[204,224,211], sand=[234,225,194];
    const meadow=[199,206,171], ridge=[150,176,147];
    for (let row=0; row<n; row++) for (let col=0; col<n; col++) {
      const i=row*n+col, y=heights[i];
      const left=heights[col ? i-1 : i], above=heights[row ? i-n : i];
      let a,b,t,shade=0;
      if (y<0) { a=sea; b=shoal; t=clamp(1+y/3.8); }
      else if (y<1.5) { a=sand; b=meadow; t=y/1.5; }
      else { a=meadow; b=ridge; t=clamp((y-1.5)/13); }
      if (y>=0) {
        shade=clamp((y-left)*7+(y-above)*5,-8,8);
        if (y>3 && Math.floor(y/3)!==Math.floor(left/3)) shade-=13;
        else if (y>3 && Math.floor(y/3)!==Math.floor(above/3)) shade-=13;
      }
      for (let k=0;k<3;k++) pixels.data[4*i+k]=lerp(a[k],b[k],t)+shade;
      pixels.data[4*i+3]=255;
    }
    ctx.putImageData(pixels,0,0); relief=canvas; return canvas;
  }
  function chart(canvas, large) {
    const {width:w,height:h} = canvas, scale = Math.min(w,h) / (large ? 197 : 187);
    const xx = x => w*.5 + x*scale, yy = z => h*.5 + z*scale;
    const plate = document.createElement('canvas'); plate.width = w; plate.height = h;
    const ink = plate.getContext('2d'); ink.fillStyle = '#bdd6ca'; ink.fillRect(0,0,w,h);
    const line = points => {
      ink.beginPath(); points.forEach(([x,z],i) => i ? ink.lineTo(xx(x),yy(z)) : ink.moveTo(xx(x),yy(z))); ink.closePath();
    };
    ink.drawImage(terrainPlate(),xx(-mapExtent),yy(-mapExtent),2*mapExtent*scale,2*mapExtent*scale);
    line(ring); ink.lineJoin='round'; ink.lineWidth=scale*(large?2.4:4.3); ink.strokeStyle='#f8efd5'; ink.stroke();
    ink.lineWidth=scale*(large?1.15:2.2); ink.strokeStyle='#42664f'; ink.stroke();
    if(large) for (const stop of stops) {
      const p=stop.road, x=xx(p.x), y=yy(p.z), lx=stop.lx*w, ly=stop.ly*h;
      const right = stop.lx>.5, length=8*scale;
      ink.beginPath(); ink.moveTo(x,y); ink.lineTo(lx+(right?-length:length),ly); ink.strokeStyle='#73846b'; ink.lineWidth=1.5; ink.stroke();
      ink.beginPath(); ink.arc(x,y,3.3*scale,0,TAU); ink.fillStyle='#f5f0d7'; ink.fill(); ink.strokeStyle='#48664f'; ink.stroke();
      ink.textAlign=right?'right':'left';ink.textBaseline='middle';ink.font='600 '+Math.round(w*.034)+'px "Microsoft YaHei",sans-serif';
      const tw=ink.measureText(stop.name).width; ink.fillStyle='#ebeada'; ink.fillRect(lx-(right?tw:0)-3,ly-w*.021,tw+6,w*.042);
      ink.fillStyle='#324e40'; ink.fillText(stop.name,lx,ly);
    }
    const ctx=canvas.getContext('2d');
    return p => {
      ctx.drawImage(plate,0,0);
      for (const stop of stops) {
        const selected = stop === destination;
        if (!selected && (!large || !stop.visited)) continue;
        const x=xx(stop.road.x), y=yy(stop.road.z);
        if (selected) {
          ctx.beginPath(); ctx.arc(x,y,(large?7.5:11)*scale,0,TAU);
          ctx.strokeStyle='#694918'; ctx.lineWidth=scale*3.8; ctx.stroke();
          ctx.strokeStyle='#ffd272'; ctx.lineWidth=scale*2.2; ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(x,y,scale*(large?3.2:5),0,TAU);
        ctx.fillStyle=stop.visited?'#295844':'#fff2cd'; ctx.fill();
      }
      const r=scale*(large?5:9);
      ctx.save(); ctx.translate(xx(p.x),yy(p.z)); ctx.rotate(-st.heading);
      ctx.beginPath(); ctx.moveTo(1.55*r,0); ctx.lineTo(-r,.85*r); ctx.lineTo(-.58*r,0); ctx.lineTo(-r,-.85*r);
      ctx.closePath(); ctx.lineJoin='round'; ctx.lineWidth=scale*(large?2.4:3.2);
      ctx.strokeStyle='#fff6df'; ctx.stroke(); ctx.fillStyle='#a13d1a'; ctx.fill(); ctx.restore();
    };
  }
  let drawMini,drawRoute;
  const sector = angle => angle>=312 || angle<55 ? '棕榈海滩' : angle<70 ? '栈桥码头' : angle<116 ? '白屋小村' : angle<149 ? '海崖公路' : angle<189 ? '海角灯塔' : angle<266 ? '海崖公路' : '薰衣草田';
  const bearings=['正前方','右前方','右侧','右后方','正后方','左后方','左侧','左前方'];
  let lastS=st.s, lastMode='';
  function refreshRoute(force = false) {
    if (!force && st.mode==='route' && lastMode===st.mode && lastS===st.s) return;
    if (!drawMini) drawMini=chart($('miniMap'),false);
    lastS=st.s; lastMode=st.mode;
    const free=st.mode==='free', lap=1+Math.floor(st.routeTravel/Path.L);
    const p=Rider.root.position;
    for (const stop of stops) {
      if ((stop.visited && stop !== destination) || visitDistance(stop,p)>7) continue;
      const firstVisit=!stop.visited, selected=stop===destination;
      if (firstVisit) {
        stop.visited=true;
        try { localStorage.setItem(stampKey+stop.id,'1'); } catch {}
      }
      if (selected) destination=null;
      updateStamps();
      if (firstVisit && stops.every(item=>item.visited)) say('五处地标都到了 · 环岛手记已集齐');
      else say((firstVisit?'手记点亮 · ':'抵达 · ')+stop.name);
    }
    drawMini(p);
    text($('sPlace'),sector(Path.degAt(p.x,p.z))); text($('sLap'),free ? '自由探索' : '第 '+lap+' 圈');
    let remaining;
    if (destination) {
      const offset=offsetToVisit(destination,p);
      remaining=free ? Math.hypot(offset.x,offset.z) : mod(destination.s-st.s,Path.L);
      const bearing=free ? wrapPi(st.heading+Math.atan2(offset.z,offset.x)) : 0;
      $('guideArrow').style.transform='rotate('+bearing+'rad)';
      text($('guideBearing'),free?'车头'+bearings[mod(Math.round(bearing/(PI/4)),8)]:'沿公路前进');
      text($('guideDistance'),Math.ceil(remaining)+' m');
    }
    if (!$('routePanel').hidden) {
      if (!drawRoute) drawRoute=chart($('routeMap'),true);
      drawRoute(p);
      let next=destination || stops.find(stop=>stop.s>st.s) || stops[0];
      if (free && !destination) {
        for (const stop of stops) if (visitDistance(stop,p)<visitDistance(next,p)) next=stop;
      }
      const distance=remaining ?? (free ? visitDistance(next,p) : mod(next.s-st.s,Path.L));
      text($('nextName').previousElementSibling, destination ? (free?'目的地方向':'沿公路前往') : (free?'最近地标':'下一处地标'));
      text($('nextName'),next.name); text($('nextDist'),Math.ceil(distance)+' m');
    }
  }
  let untilReadout=0;
  function update(dt) {
    if (auto && !Act.paused) { setTime(tod + dt * (Act.slowmo ? 0.25 : 1) * 0.16); Atmos.update(tod); }
    if ((untilReadout-=dt)>0) return; untilReadout=.15;
    text($('sSpeed'),(st.v*3.6).toFixed(1)); text($('sDist'),(st.dist/1000).toFixed(2));
    const stopped = st.v < .03;
    text($('sRpm'),stopped?'静止':st.coast?'滑行':Math.max(0,Math.round(st.omega*60/TAU)));
    $('rpmUnit').hidden=stopped || st.coast;
    text($('sGrade'),(st.slope>=0?'+':'−')+Math.abs(st.slope*100).toFixed(1)+'%');
    refreshRoute(!drawMini);
  }
  text($('routeLength'),'每圈 '+Math.round(Path.L)+' m');
  setEffort(st.effort); setTime(tod); mark('side');
  return {update, setT:chooseTime, mark, say, get tod(){return tod;}};
})();
