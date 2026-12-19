/* Night Shift: browser shell, inputs and HUD. Engine and art remain independent. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const city = $('city'), radar = $('radar'), overlay = $('overlay');
  const ui = Object.fromEntries(['start','secondary','modalTitle','modalIndex','modalText','receipt','pause','phase','missionTitle','missionBody','receiver','venue','balance','rep','speedValue','health','hint','use','targetName','toast'].map(k => [k,$(k)]));
  const gameApi = window.Midnight || {}, {Engine, World, Art} = gameApi;
  function fault(msg) {
    document.body.classList.add('in-menu');
    overlay.hidden = false; ui.modalTitle.textContent = 'Signal lost.'; ui.modalIndex.textContent = 'LOCAL FILE CHECK';
    ui.modalText.textContent = msg; ui.receipt.hidden = true;
    ui.start.textContent = 'Reload'; ui.start.onclick = () => location.reload(); ui.secondary.hidden = true;
  }
  if (!World || !Engine || !Art || !city.getContext('2d')) {
    fault('Keep index.html, the four game scripts and style.css in the same folder. Open in a current browser with Canvas enabled.'); return;
  }
  const game = Engine.create(World), view = {}, ctx = radar.getContext('2d');
  let mode = 'title', wasPaused = false, toastUntil = 0, last = 0, accumulator = 0, uiAt = 0;
  const input = Object.create(null), touch = new Map();
  const bind = {KeyW:'throttle',ArrowUp:'throttle',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',Space:'handbrake'};
  const pressed = new Set();
  const routeButtons = document.querySelector('.routeChoice');
  const credits = n => (Math.round(Number(n) || 0)).toLocaleString() + ' CR';
  const text = (node,val) => { if (node.textContent !== String(val)) node.textContent = String(val); };
  function clearInput() { pressed.clear(); touch.clear(); for(const el of document.querySelectorAll('.touch .held')) el.classList.remove('held'); }
  function notify(s) { if (typeof s !== 'string' || !s) return; text(ui.toast,s); ui.toast.hidden = false; toastUntil = performance.now()+2900; }
  function menu(name, bringFocus = true) {
    mode = name; clearInput(); accumulator = 0; last = 0;
    overlay.hidden = name === 'play'; document.body.classList.toggle('in-menu', name !== 'play');
    $('recoverCar').hidden = name !== 'pause'; ui.pause.disabled = name !== 'play'; ui.receipt.hidden = name !== 'receipt'; ui.secondary.hidden = false;
    if(name === 'play') { if(document.activeElement instanceof HTMLElement) document.activeElement.blur(); return; }
    ui.toast.hidden = true;
    const pages = {
      title:['DISTRICT 01  /  AFTER THE LAST FERRY','Night Shift.','The arcade is closing. Its neon sign needs a ride across Port Mercer. A receiver will pay for the paperwork. A late-night venue will pay for your silence.','Clock in →','How to drive'],
      pause:['TRANSMISSION HELD','On standby.','The district is paused. Resume your shift or review the controls.','Resume →','How to drive'],
      help:['DRIVER HANDBOOK  /  01','At the wheel.','W/S or ↑/↓ accelerate and brake; hold brake after stopping to reverse. A/D or ←/→ steer. Space is the handbrake. Press E while parked at a marker. After pickup, 1/2 changes your destination. R recovers the car. P or Esc pauses. Touch drivers can hold a steering and pedal button together.','Back →',''],
      receipt:['TRIP ARCHIVE  /  SETTLED','Shift closed.','Your run is on the district ledger. Take another job, or stay out and free-drive until you want one.','New shift →','Free drive']
    };
    const [tag,title,body,primary,secondary] = pages[name];
    text(ui.modalIndex,tag); text(ui.modalTitle,title);
    if(name === 'title') { ui.modalTitle.replaceChildren(document.createTextNode('Night'),document.createElement('br'),Object.assign(document.createElement('em'),{textContent:'Shift.'})); }
    text(ui.modalText,body); text(ui.start,primary); text(ui.secondary,secondary); ui.secondary.hidden = !secondary;
    if(name === 'receipt') {
      const r = game.lastReceipt || {};
      const values = [['CONTRACT',r.route === 'venue' ? 'After hours':'Licensed receiver'],['GROSS',credits(r.gross)],['CITATION','−'+credits(r.citation)],['REPAIRS','−'+credits(r.repair)],['NET',credits(r.net)],['REPUTATION',(r.repDelta>0?'+':'')+(r.repDelta||0)]];
      ui.receipt.replaceChildren(...values.map(([k,v])=>{const row=document.createElement('div'),label=document.createElement('small'),num=document.createElement('b');label.textContent=k;num.textContent=v;row.append(label,num);return row;}));
    }
    if(bringFocus) ui.start.focus({preventScroll:true});
  }
  function startNew() { Engine.nextShift(game); menu('play'); notify('Dispatch open. Collect the next sign.'); }
  ui.start.addEventListener('click',()=>{ if(mode==='help') return menu(wasPaused?'pause':'title'); if(mode==='receipt') return startNew(); menu('play'); });
  ui.secondary.addEventListener('click',()=>{ if(mode==='receipt') return menu('play'); wasPaused=mode==='pause'; menu('help'); });
  ui.pause.addEventListener('click',()=>{ if(mode==='play') menu('pause'); });
  const poiById = id => World.pois.find(p=>p.id === id);
  const nearest = () => Engine.nearestPoi(game);
  function choose(id) { if(mode==='play' && game.phase==='deliver') { Engine.setRoute(game,id); notify('Route marked: '+(poiById(id)?.label || id)); } }
  ui.receiver.onclick = () => choose('receiver'); ui.venue.onclick = () => choose('venue');
  function use() {
    if(mode !== 'play') return;
    if(game.phase==='complete') return startNew();
    const before = game.phase;
    const response = Engine.interact(game);
    if(game.phase === 'complete' && before !== 'complete') { updateHud(); menu('receipt'); }
    else { notify(response); updateHud(); }
  }
  ui.use.onclick = use;
  $('recoverCar').onclick = () => {if(mode!=='pause')return;const message=Engine.recover(game);menu('play');notify(message);};
  for (const btn of document.querySelectorAll('[data-key]')) {
    btn.addEventListener('pointerdown',e=>{ if(mode!=='play')return; e.preventDefault(); touch.set(e.pointerId,btn.dataset.key); btn.setPointerCapture(e.pointerId); btn.classList.add('held'); });
    const release=e=>{touch.delete(e.pointerId);btn.classList.remove('held');};
    btn.addEventListener('pointerup',release);btn.addEventListener('pointercancel',release);btn.addEventListener('lostpointercapture',release);
  }
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.ctrlKey || e.metaKey) return;
    if(mode!=='play') {
      if(e.code==='Tab'){const buttons=Array.from(overlay.querySelectorAll('button')).filter(b=>!b.hidden&&!b.disabled);const lastButton=buttons[buttons.length-1];if(e.shiftKey && (document.activeElement===buttons[0] || !overlay.contains(document.activeElement))){e.preventDefault();lastButton?.focus();}else if(!e.shiftKey && (document.activeElement===lastButton || !overlay.contains(document.activeElement))){e.preventDefault();buttons[0]?.focus();} }
      if(e.code==='Escape' && (mode==='help'||mode==='pause')) {e.preventDefault();menu(mode==='pause'?'play':wasPaused?'pause':'title');}
      return;
    }
    if(bind[e.code]) {e.preventDefault();pressed.add(e.code);return;}
    if(e.repeat) return;
    switch(e.code) {
      case 'Escape': case 'KeyP': e.preventDefault(); menu('pause'); break;
      case 'KeyE': e.preventDefault(); use(); break;
      case 'KeyR': e.preventDefault(); notify(Engine.recover(game) || 'Car recovered.'); break;
      case 'Digit1': choose('receiver'); break;
      case 'Digit2': choose('venue'); break;
    }
  });
  window.addEventListener('keyup',e=>pressed.delete(e.code));
  function focusLost(){clearInput();if(mode==='play')menu('pause',false);}
  window.addEventListener('blur', focusLost);document.addEventListener('visibilitychange',()=>{if(document.hidden) focusLost();last=0;});
  function resize(){const r=city.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,1.5);city.width=Math.max(1,Math.round(r.width*d));city.height=Math.max(1,Math.round(r.height*d));view.dpr=d;}
  const watch = window.ResizeObserver && new ResizeObserver(resize); if(watch) watch.observe(city);window.addEventListener('resize',resize); resize();
  function radarPaint(){
    if(!ctx)return;
    const w=radar.width,h=radar.height, margin=5, sc=Math.min((w-2*margin)/World.width,(h-2*margin)/World.height), ox=(w-World.width*sc)/2,oy=(h-World.height*sc)/2;
    const x=a=>ox+a*sc,y=a=>oy+a*sc;
    ctx.fillStyle='#101b20';ctx.fillRect(0,0,w,h);
    ctx.save(); ctx.beginPath();ctx.rect(ox,oy,World.width*sc,World.height*sc);ctx.clip();
    for(const b of World.buildings){ctx.fillStyle='#26363a';ctx.fillRect(x(b.x),y(b.y),b.w*sc,b.h*sc);}
    ctx.strokeStyle='#48616a';
    for(const r of World.roads){ctx.lineWidth=Math.max(1.2,r.width*sc*.35);ctx.beginPath();ctx.moveTo(x(r.x1),y(r.y1));ctx.lineTo(x(r.x2),y(r.y2));ctx.stroke();}
    for(const p of World.pois){const active=p.id===game.targetId && game.phase!=='complete';ctx.fillStyle=active?'#ffce79':'#829797';ctx.fillRect(x(p.x)-1.6,y(p.y)-1.6,3.2,3.2);if(active){ctx.lineWidth=1;ctx.strokeStyle='#ffce79';ctx.beginPath();ctx.arc(x(p.x),y(p.y),4.4,0,Math.PI*2);ctx.stroke();}}
    ctx.translate(x(game.car.x),y(game.car.y));ctx.rotate(game.car.angle);ctx.fillStyle='#c3fcf0';ctx.strokeStyle='#122b2d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-3,3);ctx.lineTo(-1,0);ctx.lineTo(-3,-3);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
    ctx.fillStyle='#86a2a2';ctx.font='8px monospace';ctx.fillText('N ↑',4,10);
  }
  function updateHud(){
    const delivery=game.phase==='deliver',free=game.phase==='complete', goal=poiById(game.targetId), p=nearest();
    text(ui.phase,free?'OFF DUTY  /  FREE DRIVE':'DISPATCH  /  JOB '+String((game.completed||0)+1).padStart(2,'0'));
    text(ui.missionTitle,free?'The night is yours':delivery?'Deliver the sign':'Collect the neon sign');
    text(ui.missionBody,free?'Explore the district. Press E for another shift.':delivery?(game.targetId==='venue'?'Velvet Room: 300 CR minus a 65 CR filing citation. Reputation −1; repairs apply.':'Port Receiver: 180 CR and +2 reputation. Repairs apply. Park near the marked stop.'):'Drive to Idle Hour Arcade. Stop near its gold marker and press E.');
    text(ui.targetName,free?'FREE DRIVE  /  N ↑':(goal?.label || 'DISTRICT').toUpperCase()+'  /  N ↑');
    routeButtons.hidden=!delivery;for(const b of [ui.receiver,ui.venue])b.setAttribute('aria-pressed',String(game.targetId===b.id));
    text(ui.balance,credits(game.credits));text(ui.rep,'REP '+(game.rep>0?'+':'')+(game.rep||0));
    text(ui.speedValue,String(Math.round(Math.abs(game.car.speed)*(Engine.KPH_PER_SPEED || 1))).padStart(2,'0'));
    ui.health.value=Math.max(0,100-(game.damage||0));
    const near=p && p.distance<=55;
    const eligible=near && (delivery?(p.id==='receiver'||p.id==='venue'):!free && p.id==='arcade');
    ui.hint.hidden = !eligible || mode!=='play';
    if(eligible) text(ui.hint,Math.abs(game.car.speed)>22?'SLOW TO USE  /  '+p.label:'E  /  '+(delivery?'Hand over sign':'Collect sign'));
    radarPaint();
  }
  function frame(ms){
    const dt=last?Math.min((ms-last)/1000,.12):0;last=ms;
    if(mode==='play'){
      for(const key of ['throttle','brake','left','right','handbrake']) input[key]=false;
      for(const code of pressed)input[bind[code]]=true;for(const name of touch.values())input[name]=true;
      accumulator+=dt;for(let n=0;accumulator>=1/60 && n<8;n++){Engine.step(game,input,1/60);accumulator-=1/60;}
    }
    if(!document.hidden){try {Art.render(city,game,view,ms/1000);}catch(err){console.error(err);fault('The district renderer stopped. Reload to retry; keep all files together.');return;}}
    if(ms-uiAt>100){uiAt=ms;updateHud();if(ms>toastUntil) ui.toast.hidden=true;}
    requestAnimationFrame(frame);
  }
  menu('title',false);updateHud();requestAnimationFrame(frame);
})();