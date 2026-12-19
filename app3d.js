/* Input, WebGL camera, dispatch HUD and menus. Simulation is independent of the DOM. */
(() => {
  "use strict";
  if(document.documentElement.classList.contains("needs-local-server"))return;
  const $=id=>document.getElementById(id);
  const keys=["city","radar","overlay","start","secondary","modalTitle","modalIndex","modalText","receipt","pause","phase","missionTitle","missionBody","receiver","venue","balance","rep","speedValue","motionLabel","health","hint","use","targetName","toast","recoverCar","newShift","cameraMode","touchSprint","moveKey","actionKey","webLegend","extraLegend","touchWeb","touchJump","modeSwap","mastSubtitle","tripLabel","lookLegend","useLegend","touchClimb"];
  const ui=Object.fromEntries(keys.map(k=>[k,$(k)]));
  const {Engine,Engine3D,World3D:district,Runtime3D,WorldStream,SwingEngine,SwingAnchors}=globalThis.Midnight||{};
  const routes=document.querySelector(".routeChoice"),lookpad=document.querySelector(".lookpad"),classic=$("classicLink");
  function fault(message){
    document.body.classList.add("in-menu");ui.overlay.hidden=false;
    ui.modalIndex.textContent="RENDERER UNAVAILABLE";ui.modalTitle.textContent="Signal lost.";
    ui.modalText.textContent=message+" You can still play the original 2D edition.";
    ui.receipt.hidden=true;ui.secondary.hidden=true;ui.recoverCar.hidden=true;ui.newShift.hidden=true;ui.modeSwap.hidden=true;classic.hidden=false;
    ui.start.textContent="Reload";ui.start.onclick=()=>location.reload();
  }
  if(!Engine||!Engine3D||!district||!Runtime3D){fault("Keep the game files together and reload.");return;}
  let stream=null;
  try{stream=WorldStream?.create(district,{seed:"night-shift-midtown",span:240,radius:2,maxCache:36})||null;}
  catch(error){console.warn("Optional district streaming unavailable.",error);}
  const World=stream?.world||district;
  let renderer;
  try{renderer=Runtime3D.create(ui.city,World,stream);}catch(error){fault(error.message);return;}

  const deliveryState=Engine3D.create(World), rooftopState=SwingEngine&&SwingAnchors?Engine3D.create(World):null;
  let activity=rooftopState?"roof":"delivery",state=activity==="roof"?rooftopState:deliveryState,job=state.drive;
  const camera=Runtime3D.camera(World.spawn.angle);
  let didLaunch=false,jumpQueued=false,keyWeb=false,thirdPersonOptOut=false,ledgeReady=null,aimFailure="",leadReady=false;
  const FIXED_STEP=1/60, INTENT_WINDOW=.15, MARK_MAX_AGE=.14;
  const webIntents=new Map(),aimCache=new Map();
  let webBudget=0,webSequence=0;


  let mode="title",helpFrom="title",halted=false,toastUntil=0,last=0,uiAt=0,accumulator=0,renderAt=0;
  const pressed=new Set(),touch=new Map(),input=Object.create(null);
  const allInput=["throttle","brake","left","right","handbrake","sprint","climb"];
  const controls=Array.from(document.querySelectorAll(".touch [data-key]"));
  const binding={KeyW:"throttle",ArrowUp:"throttle",KeyS:"brake",ArrowDown:"brake",KeyA:"left",ArrowLeft:"left",KeyD:"right",ArrowRight:"right",Space:"handbrake",ShiftLeft:"sprint",ShiftRight:"sprint"};
  const wording=s=>String(s).replace(/\bcoupe\b/gi,x=>x[0]==="C"?"Sedan":"sedan");
  const credits=n=>Math.round(Number(n)||0).toLocaleString()+" CR";
  const set=(element,val)=>{const s=String(val);if(element.textContent!==s)element.textContent=s;};
  const poi=id=>World.pois.find(p=>p.id===id)||null;
  const focus=()=>Engine3D.focus(state);
  const now=()=>performance.now()/1000;
  const touchFirst=matchMedia("(pointer: coarse) and (hover: none)");
  const roofing=()=>activity==="roof"&&state.mode==="foot"&&!!state.swing;
  const climbing=()=>roofing()&&(state.swing.mode==="climb"||state.player.movementMode==="climb");
  const boardable=()=>roofing()&&state.swing.grounded&&state.swing.y<=2&&Engine3D.context(state).startsWith("Enter");
  function syncView(reset=false){
    camera.firstPerson=activity==="roof"&&!thirdPersonOptOut;
    document.body.dataset.view=activity==="roof"&&state.mode==="foot"&&camera.firstPerson?"first":"third";
    if(reset){camera.seenMode=null;camera.distance=0;}
  }
  function centerView(){Runtime3D.align(camera,focus(),now());toast("Camera centered.");}
  function toggleView(){
    if(!roofing()){centerView();return;}
    thirdPersonOptOut=!thirdPersonOptOut;
    syncView(true);hud();
    toast(camera.firstPerson?"First-person view.":"Third-person view.");
  }

  function launchRoof(){
    if(didLaunch||!rooftopState)return;
    const roof=World.buildings.find(b=>b.name==="West End Theater");
    if(roof)Object.assign(state.player,{x:roof.x+roof.w*.68,y:roof.y+12,elevation:roof.height,angle:-Math.PI/2,speed:0,vx:0,vy:0});
    const p=state.player;
    p.home={x:p.x,y:p.y,elevation:p.elevation||0};
    state.swing=SwingEngine.create(World,p);
    SwingEngine.syncGround(state.swing,p);
    didLaunch=true;camera.seenMode=null;camera.distance=0;
    Runtime3D.align(camera,p,now());camera.pitch=-.17;
  }
  const hands=new Set(),targets=[-1,0,1].map(side=>{
    const el=document.createElement("span");
    el.className="catchPoint";el.hidden=true;el.setAttribute("aria-hidden","true");
    lookpad.after(el);return {side,el};
  });
  const activeLines=()=>roofing()?(state.swing.ropes||(state.swing.rope?[state.swing.rope]:[])):[];
  const lineFor=side=>activeLines().find(line=>line.side===side);
  const neutralHeld=()=>keyWeb||[...touch.values()].includes("web");
  function releaseSlot(side){
    if(!roofing()||!lineFor(side))return;
    if(typeof SwingEngine.releaseHand==="function")SwingEngine.releaseHand(state.swing,side);
    else SwingEngine.release(state.swing);
    aimCache.clear();
  }
  function releaseNeutral(){if(!neutralHeld())endWeb(0);}


  function probeAim(side,intent=null){
    const s=state.swing,at=now(),age=intent?Math.max(0,at-intent.began):Infinity;
    const avoid=activeLines().filter(line=>line.side!==side&&line.side!==0).map(line=>line.anchor);
    const result=SwingAnchors.queryAim(World,s,camera,{aspect,side,avoid,handHeight:SwingEngine.HAND_HEIGHT,
      minRange:SwingEngine.MIN_REACH,maxRange:SwingEngine.MAX_REACH,
      motion:intent?{vx:s.vx,vy:s.vy,vz:s.vz}:undefined,
      liveAim:true,stepSeconds:FIXED_STEP,intentAge:age,urgent:age<=INTENT_WINDOW,travelAssist:!!intent,
      eligible:point=>SwingEngine.canCatchLine?.(s,point,side)??SwingEngine.canAttach(s,point),
      catchPlan:point=>SwingEngine.catchPlan?.(s,point,side)});
    aimCache.set(side,{result,at,x:s.x,y:s.y,z:s.z,yaw:camera.yaw,pitch:camera.pitch});
    return result;
  }
  function previewAim(side){
    const s=state.swing,c=aimCache.get(side);
    if(c&&now()-c.at<=MARK_MAX_AGE&&Math.hypot(s.x-c.x,s.y-c.y,s.z-c.z)<=5.5&&
      Math.abs(camera.yaw-c.yaw)<=.035&&Math.abs(camera.pitch-c.pitch)<=.035)return c.result;
    if(webBudget<=0)return null; // Never show an obsolete target to fill the gap.
    webBudget--;
    return probeAim(side);
  }
  function screenAnchor(a){
    if(!a)return null;
    const cx=camera.tx-camera.x,cy=camera.ty-camera.y,cz=camera.tz-camera.z;
    const width=Math.hypot(cx,cz),length=Math.hypot(cx,cy,cz);
    if(length<.01)return null;
    const x=width>.001?cx/width:Math.cos(camera.yaw),z=width>.001?cz/width:Math.sin(camera.yaw);
    const cp=width/length,sp=cy/length;
    const dx=a.x-camera.x,dy=a.y-camera.y,dz=a.z-camera.z;
    const depth=(dx*x*cp+dy*sp+dz*z*cp)*Math.tan(camera.fov*.5);
    if(depth<.5||!Number.isFinite(depth))return null;
    return {sx:(-dx*z+dz*x)/(depth*Math.max(.34,aspect)),sy:(-dx*x*sp+dy*cp-dz*z*sp)/depth};
  }
  function showTargets(){
    const active=mode==="play"&&roofing()&&!climbing(),mobile=touchFirst.matches;
    ledgeReady=null;aimFailure="";leadReady=false;
    // Put attached anchor markers first so available cues never cover them.
    const candidates=[];
    for(const {side,el} of targets){
      el.hidden=true;
      if(!active)continue;
      const bound=lineFor(side);
      if(!bound&&(mobile?side!==0:side===0))continue;
      const probe=bound?null:previewAim(side);
      if(!bound&&!probe)continue;
      const anchor=bound?bound.anchor:probe.point;
      if(!anchor){
        if(ledgeReady===null)ledgeReady=false;
        if(probe&&(probe.status==="blocked"||!aimFailure))aimFailure=probe.reason;
        continue;
      }
      const point=screenAnchor(anchor);
      if(!bound){ledgeReady=true;leadReady=leadReady||!!anchor.predictive;}
      if(point&&Math.abs(point.sx)<=.95&&Math.abs(point.sy)<=.91)
        candidates.push({side,el,bound,point,kind:bound?"attached":anchor.predictive?"lead":anchor.assisted?"assisted":"available"});

    }
    candidates.sort((a,b)=>Number(!!b.bound)-Number(!!a.bound));
    const visible=[];
    for(const t of candidates){
      const {side,el,bound,point,kind}=t,tag=side<0?"L":side>0?"R":bound&&!mobile?"Q":"";
      const near=visible.find(v=>Math.hypot(point.sx-v.point.sx,point.sy-v.point.sy)<.068);
      if(near){
        if(!!near.bound===!!bound&&tag&&near.el.dataset.tag)near.el.dataset.tag="L/R";
        continue;
      }
      el.style.left=(50+50*point.sx)+"%";el.style.top=(50-50*point.sy)+"%";
      el.dataset.side=side<0?"left":side>0?"right":"neutral";
      el.dataset.tag=tag;el.dataset.target=kind;
      el.hidden=false;visible.push(t);
    }
  }
  function wantsHand(side){return side===0?neutralHeld():hands.has(side);}
  function legalIntent(intent){
    return mode==="play"&&roofing()&&!climbing()&&wantsHand(intent.side)&&!lineFor(intent.side)&&
      (intent.side!==0||(!hands.size&&!activeLines().length));
  }
  function attemptWeb(intent){
    if(!legalIntent(intent))return false;
    const s=state.swing,urgent=now()-intent.began<=INTENT_WINDOW;
    const fast=Math.hypot(s.vx,s.vy,s.vz)>29;
    intent.next=s.time+(urgent||fast?FIXED_STEP:2*FIXED_STEP);
    const a=probeAim(intent.side,intent).point;
    if(!a||!wantsHand(intent.side)||webIntents.get(intent.side)!==intent)return false;
    const caught=SwingEngine.catchLine(s,{...a,side:intent.side},camera.yaw);
    if(caught)aimCache.clear();
    return caught;
  }
  function beginWeb(side){
    if(mode!=="play"||!roofing()||!wantsHand(side)||webIntents.has(side))return;
    const intent={side,began:now(),next:state.swing.time,sequence:++webSequence};
    webIntents.set(side,intent);
    attemptWeb(intent); // Fresh presses get one exact attempt, even between simulation frames.
  }
  function endWeb(side){
    webIntents.delete(side);aimCache.delete(side);releaseSlot(side);
  }
  function updateHeldLines(){
    const time=state.swing.time;
    while(webBudget>0){
      let best=null;
      for(const intent of webIntents.values()){
        if(intent.next>time+1e-7||!legalIntent(intent))continue;
        // Oldest due attempt wins; a new press breaks tied deadlines.
        if(!best||intent.next<best.next-1e-7||
          (Math.abs(intent.next-best.next)<=1e-7&&intent.sequence>best.sequence))best=intent;
      }
      if(!best)break;
      webBudget--;attemptWeb(best);
    }
  }
  function selectActivity(wanted){
    clear();
    activity=wanted==="roof"&&rooftopState?"roof":"delivery";
    state=activity==="roof"?rooftopState:deliveryState;job=state.drive;
    if(activity==="roof")launchRoof();
    ledgeReady=null;syncView(true);
    menu("play");hud();
    if(!touchFirst.matches)toast(lockDenied?"Drag the scene to look.":!roofing()?"Click the scene for free mouse look.":"Click to enable mouse look. Hold either button on the next press to swing.");
  }
  let drag=null;
  const lockSupported=typeof lookpad.requestPointerLock==="function"&&typeof document.exitPointerLock==="function";
  let lockPending=false,locked=false,lockDenied=!lockSupported;
  function lookCue(){
    const look=touchFirst.matches?"Drag Look":locked?"Mouse Look":lockDenied?"Drag Look":"Click to Look";
    set(ui.lookLegend,look);
    document.body.dataset.look=locked?"locked":lockDenied?"drag":"ready";
  }
  function lockFailure(){
    const announce=!lockDenied;
    lockPending=false;lockDenied=true;clear();lookCue();
    if(announce&&mode==="play")toast(roofing()?"Drag to look. Hold right click or Q to swing.":"Mouse capture unavailable. Drag to look.");
  }
  function requestLook(){
    if(!lockSupported||lockPending||locked||document.hidden||mode!=="play")return false;
    lockPending=true;
    try{
      const result=lookpad.requestPointerLock();
      if(result&&typeof result.catch==="function")result.catch(()=>{if(lockPending&&!locked)lockFailure();});
    }catch{lockFailure();return false;}
    return true;
  }
  document.addEventListener("pointerlockchange",()=>{
    const was=locked;
    locked=document.pointerLockElement===lookpad;
    lockPending=false;
    if(locked){
      lockDenied=false;drag=null;lookCue();
      if(mode!=="play"||document.hidden){document.exitPointerLock();return;}
      camera.orbitHold=true;
      toast(roofing()?"Hold either button for a line, or both. Release each independently.":"Mouse look active. Esc releases and pauses.");
    }else if(was){
      clear();lookCue();
      if(mode==="play")menu("pause");
    }
  });
  document.addEventListener("pointerlockerror",()=>{if(lockPending)lockFailure();});
  document.addEventListener("mousemove",e=>{
    if(!locked||mode!=="play"||document.pointerLockElement!==lookpad)return;
    const x=e.movementX||0,y=e.movementY||0;
    if(!x&&!y)return;
    if(typeof Runtime3D.mouseLook==="function")Runtime3D.mouseLook(camera,x,y,now());
    else Runtime3D.orbit(camera,-x,-y,now());
  });

  function clear(){
    pressed.clear();hands.clear();touch.clear();keyWeb=false;jumpQueued=false;webIntents.clear();aimCache.clear();
    if(roofing()&&activeLines().length)SwingEngine.release(state.swing);
    for(const el of controls)el.classList.remove("held");
    ledgeReady=null;aimFailure="";leadReady=false;for(const t of targets)t.el.hidden=true;
    camera.orbitHold=false;drag=null;
  }
  function toast(message){
    if(typeof message!=="string"||!message)return;
    set(ui.toast,wording(message));ui.toast.hidden=false;toastUntil=performance.now()+3100;
  }

  const pages={
    title:["MIDTOWN / AFTER THE LAST SHOW","Night Shift: Roofline","The city is yours from the rooftops. Jump into the avenue, catch a high edge with your line, then release and carry your speed into the next swing.","Take to the roofs","Field guide"],
    fallbackTitle:["DISTRICT 01 / AFTER THE LAST SHOW","Night Shift.","Take the borrowed sedan into the city and deliver the last neon sign.","Clock in","Field guide"],
    pause:["TRANSMISSION HELD","On standby.","Resume, review the controls, or switch between rooftop traversal and the delivery job.","Resume","Field guide"],
    roofHelp:["FIELD GUIDE / ROOFLINE","Find your line.","Aim at a solid wall or roof above you. Hold each mouse button for its own line; release either to drop that line, or both to fly. Hold W into a wall to climb. S drops; Space leaps clear. V changes view, C centers, R resets. On touch, drag to look and hold WEB.","Back",""],
    help:["DISPATCH FIELD GUIDE / 01","On the street.","WASD / arrows move or drive; Shift sprints. Click for mouse look; Esc releases and pauses. On touch, drag to look. E enters/exits the sedan or handles the sign. In the car, S brakes before reversing and Space handbrakes. 1 and 2 change route, R recovers the sedan, and P or Esc pauses.","Back",""],
    receipt:["TRIP ARCHIVE / SETTLED","Shift closed.","Your run is on the district ledger. Take another job or explore Times Square off duty.","New shift","Free roam"]
  };
  function menu(next,takeFocus=true){
    mode=next;clear();accumulator=0;last=0;
    if(next!=="play"&&document.pointerLockElement===lookpad)document.exitPointerLock();
    lookCue();
    ui.overlay.hidden=next==="play";document.body.classList.toggle("in-menu",next!=="play");
    const hud=next==="play";
    document.body.dataset.activity=activity;
    ui.modeSwap.hidden=!rooftopState||(next!=="title"&&next!=="pause");
    set(ui.modeSwap,next==="title"?"Delivery shift":activity==="roof"?"Switch to delivery":"Switch to Roofline");
    for(const button of [ui.pause,ui.cameraMode,ui.receiver,ui.venue,ui.use,...controls])button.disabled=!hud;
    ui.recoverCar.hidden=next!=="pause";set(ui.recoverCar,activity==="roof"?"Return to launch roof":"Recover car");ui.newShift.hidden=next!=="pause"||activity!=="delivery"||job.phase!=="complete";ui.receipt.hidden=next!=="receipt";classic.hidden=true;
    if(hud){if(document.activeElement instanceof HTMLElement)document.activeElement.blur();return;}
    ui.toast.hidden=true;
    const page=next==="title"&&!rooftopState?"fallbackTitle":next==="help"&&activity==="roof"?"roofHelp":next;
    const [index,title,body,primary,secondary]=pages[page];
    set(ui.modalIndex,index);set(ui.modalTitle,title);set(ui.modalText,body);set(ui.start,primary);set(ui.secondary,secondary);
    ui.secondary.hidden=!secondary;
    if(next==="title")ui.modalTitle.replaceChildren(rooftopState?"Night Shift ":"Night ",document.createElement("br"),Object.assign(document.createElement("em"),{textContent:rooftopState?"Roofline.":"Shift."}));
    if(next==="receipt"){
      const r=job.lastReceipt;
      const values=[["CONTRACT",r.route==="venue"?"After hours":"Licensed receiver"],["GROSS",credits(r.gross)],["CITATION","−"+credits(r.citation)],["REPAIRS","−"+credits(r.repair)],["NET",credits(r.net)],["REPUTATION",(r.repDelta>0?"+":"")+r.repDelta]];
      ui.receipt.replaceChildren(...values.map(([label,value])=>{const line=document.createElement("div"),a=document.createElement("small"),b=document.createElement("b");a.textContent=label;b.textContent=value;line.append(a,b);return line;}));
    }
    if(takeFocus)ui.start.focus({preventScroll:true});
  }
  function startShift(){const msg=Engine3D.nextShift(state);menu("play");toast(typeof msg==="string"?msg:"Dispatch open. Another sign is waiting.");}
  function choose(id){
    if(mode!=="play"||activity!=="delivery"||job.phase!=="deliver")return;
    Engine3D.setRoute(state,id);toast("Route marked: "+poi(id).label);hud();
  }
  function use(){
    if(mode!=="play")return;
    if(activity==="roof"&&state.mode==="foot"&&!boardable())return;
    const before=state.mode,previous=job.phase,msg=Engine3D.interact(state);
    if(activity==="roof"&&before!==state.mode){
      keyWeb=false;hands.clear();touch.clear();webIntents.clear();aimCache.clear();for(const el of controls)el.classList.remove("held");
      state.player.elevation=0;SwingEngine.syncGround(state.swing,state.player);
      syncView(true);toast(msg);hud();return;
    }
    if(previous!=="complete"&&job.phase==="complete"){hud();menu("receipt");}
    else {toast(msg);hud();}
  }
  function recover(){
    if(mode==="pause")menu("play");
    if(activity==="roof"){
      if(state.mode==="car"){state.mode="foot";job.car.speed=job.car.vx=job.car.vy=job.car.steer=0;}
      const home=state.player.home;
      SwingEngine.recover(state.swing,home?{x:home.x,y:home.elevation,z:home.y}:undefined);
      clear();syncView(true);
      toast("Back on the launch roof.");
    }else {toast(Engine3D.recover(state)||"Sedan recovered.");Runtime3D.align(camera,focus(),now());}
    hud();
  }
  ui.start.addEventListener("click",event=>{
    if(halted)return;
    if(mode==="help")menu(helpFrom);
    else if(mode==="receipt")startShift();
    else if(mode==="title")selectActivity(activity);
    else {
      menu("play");
      if(event.isTrusted&&!touchFirst.matches&&event.pointerType!=="touch"){lockDenied=!lockSupported;lookCue();requestLook();}
    }
  });
  ui.secondary.onclick=()=>{if(mode==="receipt")menu("play");else{helpFrom=mode;menu("help");}};
  ui.modeSwap.onclick=()=>{if(mode==="title")selectActivity("delivery");else if(mode==="pause")selectActivity(activity==="roof"?"delivery":"roof");};
  ui.pause.onclick=()=>{if(mode==="play")menu("pause");};
  ui.receiver.onclick=()=>choose("receiver");ui.venue.onclick=()=>choose("venue");ui.use.onclick=use;ui.recoverCar.onclick=recover;ui.newShift.onclick=()=>{if(mode==="pause"&&job.phase==="complete")startShift();};
  ui.cameraMode.onclick=toggleView;
  for(const button of controls){
    button.addEventListener("pointerdown",e=>{
      if(mode!=="play")return;e.preventDefault();
      const key=button.dataset.key;
      if(key==="jump"){if(roofing())jumpQueued=true;}
      if((key==="web"||key==="climb")&&!roofing())return;
      touch.set(e.pointerId,key);button.classList.add("held");button.setPointerCapture(e.pointerId);
      if(key==="web")beginWeb(0);
    });
    function release(e){touch.delete(e.pointerId);if(![...touch.values()].includes(button.dataset.key))button.classList.remove("held");releaseNeutral();}
    for(const event of ["pointerup","pointercancel","lostpointercapture"])button.addEventListener(event,release);
  }
  lookpad.addEventListener("contextmenu",e=>e.preventDefault());
  // Mouse events report both button transitions even during a two-hand chord.
  lookpad.addEventListener("mousedown",e=>{
    if(mode!=="play"||!roofing()||![0,2].includes(e.button)||e.sourceCapabilities?.firesTouchEvents)return;
    e.preventDefault();
    if(!locked&&!touchFirst.matches){
      if(!lockDenied){if(!lockPending)requestLook();return;}
      if(e.button===0)return; // Left drag remains look-only without capture.
    }
    const side=e.button===0?-1:1;
    if(hands.has(side))return;
    hands.add(side);beginWeb(side);
  });
  window.addEventListener("mouseup",e=>{
    if(![0,2].includes(e.button))return;
    const side=e.button===0?-1:1;
    if(!hands.delete(side))return;
    endWeb(side);
  });
  window.addEventListener("pointercancel",e=>{
    if(e.pointerType!=="mouse")return;
    for(const side of hands){hands.delete(side);endWeb(side);}
  });
  lookpad.addEventListener("pointerdown",e=>{
    if(roofing()&&e.pointerType==="mouse"&&!lockDenied)return;
    if(mode!=="play"||locked||drag||e.button!==0)return;
    if(!roofing()||e.pointerType!=="mouse")e.preventDefault();
    if(e.pointerType==="mouse"&&!lockDenied&&!touchFirst.matches&&requestLook())return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};camera.orbitHold=true;lookpad.setPointerCapture(e.pointerId);
  });
  lookpad.addEventListener("pointermove",e=>{
    if(!drag||drag.id!==e.pointerId||mode!=="play")return;
    Runtime3D.orbit(camera,e.clientX-drag.x,e.clientY-drag.y,now());drag.x=e.clientX;drag.y=e.clientY;
  });
  function dragEnd(e){if(drag&&drag.id===e.pointerId){drag=null;camera.orbitHold=false;}}
  for(const event of ["pointerup","pointercancel","lostpointercapture"])lookpad.addEventListener(event,dragEnd);
  window.addEventListener("keydown",e=>{
    if(halted||e.altKey||e.ctrlKey||e.metaKey)return;
    if(mode!=="play"){
      if(e.code==="Tab"){
        const buttons=Array.from(ui.overlay.querySelectorAll("button")).filter(b=>!b.hidden&&!b.disabled),first=buttons[0],end=buttons.at(-1);
        if(e.shiftKey&&(document.activeElement===first||!ui.overlay.contains(document.activeElement))){e.preventDefault();end?.focus();}
        if(!e.shiftKey&&(document.activeElement===end||!ui.overlay.contains(document.activeElement))){e.preventDefault();first?.focus();}
      }
      if(e.code==="Escape"&&(mode==="pause"||mode==="help")){e.preventDefault();menu(mode==="pause"?"play":helpFrom);}
      return;
    }
    if(roofing()&&["Space","KeyQ","KeyZ","KeyX"].includes(e.code)){
      if(e.code==="Space"&&document.activeElement?.tagName==="BUTTON")return;
      e.preventDefault();
      if(e.code==="Space"&&!e.repeat&&!pressed.has("Space"))jumpQueued=true;
      if(e.code==="KeyQ"&&!e.repeat&&!keyWeb){keyWeb=true;beginWeb(0);}
      pressed.add(e.code);return;
    }
    if(binding[e.code]){
      if(e.code==="Space"&&document.activeElement?.tagName==="BUTTON")return;
      e.preventDefault();pressed.add(e.code);return;
    }
    if(e.repeat)return;
    switch(e.code){
      case "Escape":case "KeyP":e.preventDefault();menu("pause");break;
      case "KeyE":e.preventDefault();if(roofing()&&!boardable())pressed.add(e.code);else use();break;
      case "KeyR":e.preventDefault();recover();break;
      case "KeyN":if(activity==="delivery"&&job.phase==="complete"){e.preventDefault();startShift();}break;
      case "KeyC":e.preventDefault();centerView();break;
      case "KeyV":if(roofing()){e.preventDefault();toggleView();}break;
      case "Digit1":choose("receiver");break;
      case "Digit2":choose("venue");break;
    }
  });
  window.addEventListener("keyup",e=>{pressed.delete(e.code);if(e.code==="KeyQ"){keyWeb=false;releaseNeutral();}});
  function blur(){clear();if(mode==="play")menu("pause",false);else if(document.pointerLockElement===lookpad)document.exitPointerLock();}
  window.addEventListener("blur",blur);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)blur();last=0;});
  let aspect=renderer.measure();
  function resize(){aspect=renderer.measure();}
  if(globalThis.ResizeObserver)new ResizeObserver(resize).observe(ui.city);
  window.addEventListener("resize",resize);
  ui.city.addEventListener("webglcontextlost",event=>{event.preventDefault();halted=true;clear();fault("The graphics context stopped. Reload to reconnect it.");});
  const radar=ui.radar.getContext("2d"),radarBase=document.createElement("canvas");
  radarBase.width=ui.radar.width;radarBase.height=ui.radar.height;
  const rw=radarBase.width,rh=radarBase.height,scale=Math.min((rw-10)/district.width,(rh-10)/district.height);
  const ox=(rw-district.width*scale)/2,oy=(rh-district.height*scale)/2;
  const rx=n=>ox+n*scale,ry=n=>oy+n*scale;
  const map=radarBase.getContext("2d");
  const inset=11;
  let localRadar=false;
  function drawNorth(ctx){
    ctx.font="9px monospace";ctx.textAlign="left";ctx.textBaseline="alphabetic";
    ctx.fillStyle="#bfd4cf";ctx.fillText("N ↑",5,11);
  }
  if(map&&radar){
    map.fillStyle="#1a282b";map.fillRect(0,0,rw,rh);
    map.fillStyle="#293a38";map.fillRect(ox,oy,district.waterline*scale,district.height*scale);
    map.fillStyle="#142326";for(const b of district.buildings)map.fillRect(rx(b.x),ry(b.y),b.w*scale,b.h*scale);
    map.strokeStyle="#72918a";map.lineWidth=1.2;
    for(const road of district.roads){map.beginPath();map.moveTo(rx(road.x1),ry(road.y1));map.lineTo(rx(road.x2),ry(road.y2));map.stroke();}
    drawNorth(map);
  }
  function isLocal(actor){
    if(!stream)return false;
    // Stay on the moving radar for a few meters after crossing back, avoiding flicker at a seam.
    const margin=localRadar?12:0;
    return actor.x<margin||actor.y<margin||actor.x>district.width-margin||actor.y>district.height-margin;
  }
  function worldToMeters(a,b){return Math.round(Math.hypot(a.x-b.x,a.y-b.y)*(district.metersPerUnit||.2));}
  function distanceLabel(a,b){
    const m=worldToMeters(a,b);
    return m>=1000?(m/1000).toFixed(1)+" KM":m+" M";
  }
  function marker(cx,cy,p,active){
    radar.fillStyle=active?"#ffdb9d":p?.color||"#8ba5aa";radar.fillRect(cx-1.5,cy-1.5,3,3);
    if(active){radar.strokeStyle="#ffdb9d";radar.lineWidth=1;radar.beginPath();radar.arc(cx,cy,5,0,Math.PI*2);radar.stroke();}
  }
  function tracks(px,py,a){
    radar.save();radar.translate(px,py);radar.rotate(a||0);
    radar.fillStyle="#d8fff1";radar.strokeStyle="#15302f";radar.lineWidth=1;
    radar.beginPath();radar.moveTo(6,0);radar.lineTo(-3,3.6);radar.lineTo(-1,0);radar.lineTo(-3,-3.6);radar.closePath();radar.fill();radar.stroke();radar.restore();
  }
  function sedan(px,py){
    if(px<inset||py<inset||px>rw-inset||py>rh-inset)return;
    radar.fillStyle="#dfb9ab";radar.fillRect(px-2.4,py-2.4,4.8,4.8);
  }
  function localMap(actor,goal){
    const cx=rw*.5,cy=rh*.5,zoom=(rh-12)/(state.mode==="car"?620:440);
    const pX=x=>cx+(x-actor.x)*zoom,pY=y=>cy+(y-actor.y)*zoom;
    const halfW=cx/zoom,halfH=cy/zoom,x0=actor.x-halfW,x1=actor.x+halfW,y0=actor.y-halfH,y1=actor.y+halfH;
    const overlap=(minX,minY,maxX,maxY)=>minX<=x1&&maxX>=x0&&minY<=y1&&maxY>=y0;
    radar.fillStyle="#293a38";radar.fillRect(0,0,rw,rh);
    radar.fillStyle="#142326";
    for(const b of World.buildings)if(overlap(b.x,b.y,b.x+b.w,b.y+b.h))radar.fillRect(pX(b.x),pY(b.y),b.w*zoom,b.h*zoom);
    radar.lineCap="square";radar.strokeStyle="#72918a";radar.lineWidth=1.2;radar.beginPath();
    for(const r of World.roads)if(overlap(Math.min(r.x1,r.x2),Math.min(r.y1,r.y2),Math.max(r.x1,r.x2),Math.max(r.y1,r.y2))){
      radar.moveTo(pX(r.x1),pY(r.y1));radar.lineTo(pX(r.x2),pY(r.y2));
    }
    radar.stroke();
    for(const p of activity==="delivery"?district.pois:[]){
      const x=pX(p.x),y=pY(p.y);
      if(x>=inset&&x<=rw-inset&&y>=inset&&y<=rh-inset)marker(x,y,p,goal?.id===p.id);
    }
    if(goal){
      const dx=pX(goal.x)-cx,dy=pY(goal.y)-cy;
      const factor=Math.min(1,(cx-inset)/Math.max(.01,Math.abs(dx)),(cy-inset)/Math.max(.01,Math.abs(dy)));
      if(factor<1){
        radar.save();radar.translate(cx+dx*factor,cy+dy*factor);radar.rotate(Math.atan2(dy,dx));
        radar.fillStyle="#ffdb9d";radar.strokeStyle="#1e2522";radar.lineWidth=1;
        radar.beginPath();radar.moveTo(6,0);radar.lineTo(-5,4);radar.lineTo(-3,0);radar.lineTo(-5,-4);radar.closePath();radar.fill();radar.stroke();radar.restore();
      }
    }
    if(state.mode==="foot")sedan(pX(job.car.x),pY(job.car.y));
    tracks(cx,cy,actor.angle);
    drawNorth(radar);
  }
  function paintMap(goal,actor){
    if(!radar||!map)return;
    if(localRadar){localMap(actor,goal);return;}
    radar.drawImage(radarBase,0,0);
    for(const p of activity==="delivery"?district.pois:[])marker(rx(p.x),ry(p.y),p,goal?.id===p.id);
    if(state.mode==="foot")sedan(rx(job.car.x),ry(job.car.y));
    tracks(rx(actor.x),ry(actor.y),actor.angle);
  }
  function hud(){
    const car=state.mode==="car",roof=activity==="roof",traverse=roofing(),delivery=!roof&&job.phase==="deliver",free=!roof&&job.phase==="complete",goal=roof?null:poi(job.targetId),actor=focus();
    localRadar=isLocal(actor);
    if(document.body.dataset.mode!==state.mode){
      document.body.dataset.mode=state.mode;
      const boost=ui.touchSprint;boost.dataset.key=car?"handbrake":"sprint";set(boost,car?"BRAKE":"RUN");boost.setAttribute("aria-label",car?"Handbrake":"Sprint");
      for(const [name,footLabel,carLabel] of [["throttle","Walk forward","Accelerate"],["brake","Walk backward","Brake and reverse"],["left","Strafe left","Steer left"],["right","Strafe right","Steer right"]])controls.find(el=>el.dataset.key===name).setAttribute("aria-label",car?carLabel:footLabel);
    }
    const first=traverse&&camera.firstPerson,viewLabel=traverse?(first?"1ST":"3RD"):car?"CHASE":"ORBIT";
    const viewHint=traverse?(first?"Switch to third person (V)":"Switch to first person (V)"):"Recenter camera (C)";
    set(ui.cameraMode,viewLabel);
    if(ui.cameraMode.title!==viewHint){ui.cameraMode.title=viewHint;ui.cameraMode.setAttribute("aria-label",viewHint);}
    set(ui.mastSubtitle,roof?"Roofline / Midtown":"Times Square Dispatch");
    ui.touchWeb.hidden=!roof||car;ui.touchJump.hidden=!roof||car;ui.webLegend.hidden=!roof||car;
    ui.extraLegend.hidden=!roof||car;
    const canBoard=boardable();
    ui.use.hidden=!!(traverse&&!canBoard);ui.touchClimb.hidden=!traverse||canBoard;
    set(ui.useLegend,traverse&&!canBoard?"W Climb":"E Use");
    if(roof){
      const swing=state.swing,lines=activeLines(),attached=lines.length>0,dual=lines.length>1,air=!!swing&&!swing.grounded,onWall=climbing();
      const left=lines.some(line=>line.side===-1),right=lines.some(line=>line.side===1);
      const grip=dual?"2 LINES":left?"LEFT LINE":right?"RIGHT LINE":"LINE SET";
      const climbProbe=SwingEngine.canAutoClimb||SwingEngine.canClimb;
      const reachWall=traverse&&!onWall&&!attached&&typeof climbProbe==="function"&&!!climbProbe(swing,camera.yaw);
      const mantle=onWall&&typeof swing.climb?.mantle==="number"?Math.max(0,Math.min(100,Math.round(swing.climb.mantle*100))):null;
      const touchCopy=touchFirst.matches;
      document.body.dataset.rope=attached?"attached":"free";
      document.body.dataset.lines=String(lines.length);
      document.body.dataset.traverse=onWall?"climb":attached?"swing":air?"air":"ground";
      document.body.dataset.anchor=ledgeReady===null?"":ledgeReady?(leadReady?"lead":"ready"):aimFailure&&aimFailure!=="sky"?"blocked":"absent";
      const noTarget=aimFailure==="below-hand"||aimFailure==="street"?"Aim higher. A line needs a surface above you.":
        aimFailure==="range"?"That surface is out of reach. Move closer.":
        aimFailure==="too-close"?"Too close for a line. Aim past the near wall.":
        aimFailure==="unreachable"?"That line would not hold. Try a different edge.":
        aimFailure==="occluded"||aimFailure==="inside-solid"?"That surface is blocked. Try a clear face.":
        aimFailure==="occupied"?"Aim at a different point for another line.":
        touchCopy?"Aim at a nearby wall or roof above you.":"No surface in the crosshair. Aim at a wall or roof above you.";

      set(ui.balance,traverse?Math.round(swing.y*(district.metersPerUnit||.2))+" M UP":"STREET");
      ui.balance.setAttribute("aria-label",traverse?"Height above street":"Street level");
      set(ui.phase,car?"ROOFLINE / STREET":onWall?"ROOFLINE / WALL GRIP":attached?"ROOFLINE / "+grip:air?"ROOFLINE / AIRBORNE":"ROOFLINE / FREE ROAM");
      set(ui.missionTitle,car?"Take the long way":onWall?(mantle!==null?"Over the ledge":"Make the climb"):attached?(dual?"Both lines holding":"Carry your speed"):reachWall?"Wall within reach":ledgeReady===false?"Pick a surface":"Find your line");
      set(ui.missionBody,car?(touchCopy?"Stop and tap USE to exit. Pause to return to the launch roof.":"Stop and use E to get out; R returns to the roof."):
        onWall?(touchCopy?"Hold up to climb. Down drops; tap JUMP to leap clear.":"Hold W to climb; A/D moves along the wall. S drops, Space leaps clear."):
        attached?(touchCopy?"Lift off WEB to let go. Hold up to build speed.":dual?"Release either button to drop that line. Release both to fly.":left?"Release left mouse to fly. Hold right mouse to add a second line.":right?"Release right mouse to fly. Hold left mouse to add a second line.":"Release Q to fly. Hold either mouse button for a hand line."):
        reachWall?(touchCopy?"Hold up toward the wall to climb.":"Hold W toward the wall to climb."):
        ledgeReady===false?noTarget:
        leadReady?"Hold toward the marked surface as you pass it.":
        touchCopy?"Aim at a surface above you and hold WEB.":air?"Aim at a wall or roof. Hold either mouse button to catch.":"Aim at a solid wall or roof, then hold either mouse button.");
      set(ui.targetName,localRadar?"LOCAL DISTRICT":"MIDTOWN");
      set(ui.speedValue,car?String(Math.round(Math.abs(job.car.speed)*Engine.KPH_PER_SPEED)).padStart(2,"0"):onWall?"CLIMB":attached?"SWING":air?"AIRBORNE":"READY");
      set(ui.motionLabel,car?"KM/H":onWall?(mantle!==null?"MANTLING":"WALL GRIP"):attached?grip:air?"FIND AN EDGE":"ON FOOT");
      set(ui.tripLabel,car?"CAR BODY":onWall?"LEDGE":"LINE");
      ui.health.value=car?100-job.damage:onWall?(mantle??0):attached?Math.min(100,Math.round(Math.max(...lines.map(line=>line.length||0))/2)):0;
      ui.health.setAttribute("aria-label",car?"Vehicle condition":onWall?"Ledge mantle progress":"Relative swing line length");
      set(ui.rep,car?"FREE DRIVE":onWall?(mantle!==null?mantle+"%":touchCopy?"HOLD UP":"HOLD W"):attached?(dual?"L + R":Math.round((lines[0].length||0)*(district.metersPerUnit||.2))+" M"):"FREE ROAM");
      routes.hidden=true;set(ui.moveKey,car?"WASD Drive":onWall?"WASD Climb":"WASD Steer");set(ui.actionKey,car?"SPACE Handbrake":onWall?"SPACE Leap":"SPACE Jump");
      const raw=Engine3D.context(state),prompt=car&&raw==="Exit vehicle"?"E · Exit vehicle":canBoard?"E · Enter sedan":reachWall?(touchCopy?"Hold UP":"Hold W · Climb wall"):"";
      ui.hint.hidden=mode!=="play"||!prompt;if(prompt)set(ui.hint,prompt);
      paintMap(null,actor);return;
    }
    document.body.dataset.anchor="";document.body.dataset.traverse="";document.body.dataset.lines="0";
    document.body.dataset.rope="free";
    ui.balance.setAttribute("aria-label","Fictional credits");ui.health.setAttribute("aria-label","Vehicle condition");set(ui.tripLabel,"CAR BODY");
    set(ui.phase,free?"OFF DUTY / FREE ROAM":"DISPATCH / JOB "+String(job.completed+1).padStart(2,"0"));
    set(ui.missionTitle,free?"The night is yours":delivery?"Deliver the sign":"Collect the neon sign");
    const task=free?"Explore Times Square. Press N or use New shift in the pause menu.":delivery?
      (state.cargo==="carried"?"Bring the sign back to the sedan and board with E.":goal?.id==="venue"?"Velvet Room: 300 CR less a 65 CR filing citation. Reputation −1.":"Midtown Dispatch: 180 CR and +2 reputation. Park, exit, then use E at the marker."):
      car?"Drive to Idle Hour Arcade. Park, exit with E, then use E at the gold marker.":"Board the sedan with E. Idle Hour Arcade is marked in gold.";
    set(ui.missionBody,task);
    set(ui.targetName,free?(localRadar?"LOCAL · FREE ROAM":"FREE ROAM"):goal&&localRadar?distanceLabel(actor,goal)+" · "+goal.label.toUpperCase():(goal?.label||"TIMES SQUARE").toUpperCase());
    routes.hidden=!delivery;for(const b of [ui.receiver,ui.venue])b.setAttribute("aria-pressed",String(job.targetId===b.id));
    set(ui.balance,credits(job.credits));set(ui.rep,"REP "+(job.rep>0?"+":"")+job.rep);
    set(ui.speedValue,car?String(Math.round(Math.abs(job.car.speed)*Engine.KPH_PER_SPEED)).padStart(2,"0"):"ON FOOT");
    set(ui.motionLabel,car?"KM/H":"PATROL");ui.health.value=100-job.damage;
    set(ui.moveKey,car?"WASD Drive":"WASD Walk");set(ui.actionKey,car?"SPACE Handbrake":"SHIFT Sprint");
    let prompt=Engine3D.context(state);
    if(prompt==="Stop to exit")prompt="";
    ui.hint.hidden=mode!=="play"||!prompt;if(prompt)set(ui.hint,(prompt==="Stop to exit"?"":"E · ")+wording(prompt));
    paintMap(goal,actor);
  }
  function frame(ms){
    if(halted)return;
    const dt=last?Math.min(.11,(ms-last)/1000):0;last=ms;
    webBudget=2;
    if(mode==="play"){
      for(const k of allInput)input[k]=false;
      for(const code of pressed)if(binding[code])input[binding[code]]=true;for(const k of touch.values())input[k]=true;
      accumulator+=dt;
      for(let n=0;accumulator>=FIXED_STEP&&n<8;n++){
        if(roofing()){
          updateHeldLines();
          SwingEngine.step(state.swing,{forward:input.throttle,back:input.brake,left:input.left,right:input.right,jump:jumpQueued,sprint:input.sprint,climb:pressed.has("KeyE")||input.climb,reelIn:pressed.has("KeyZ"),reelOut:pressed.has("KeyX")},FIXED_STEP,camera.yaw);
          jumpQueued=false;
        }else Engine3D.step(state,input,FIXED_STEP,camera.yaw);
        accumulator-=FIXED_STEP;
      }
    }
    if(!document.hidden&&(mode==="play"||ms-renderAt>96)){
      Runtime3D.update(camera,state,World,ms/1000,dt,aspect);
      try{renderer.render(state,camera,{time:ms/1000,target:activity==="delivery"?poi(job.targetId):null});}
      catch(err){console.error(err);halted=true;fault("The city renderer stopped. Reload to retry.");return;}
      renderAt=ms;
    }
    if(ms-uiAt>=95){uiAt=ms;showTargets();hud();if(ms>toastUntil)ui.toast.hidden=true;}
    requestAnimationFrame(frame);
  }
  menu("title",false);hud();requestAnimationFrame(frame);
})();
