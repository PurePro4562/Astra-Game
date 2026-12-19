/* Deterministic local sim, no DOM, external packages, or network calls. */
(function(root, build) {
  const api=build(); if(typeof module!=="undefined" && module.exports) module.exports=api;
  (root.Midnight || (root.Midnight={})).Engine=api;
})(globalThis, function() {
  "use strict";
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const approach=(v,t,n)=>v<t?Math.min(v+n,t):Math.max(v-n,t);
  const sq=(x)=>x*x;
  const R=10, MAX=118, BACK=37, USE_RADIUS=55, USE_SPEED=22, TAU=Math.PI*2, H=1/120;
  const syncWorld=(w,c)=>w.isOpen&&w.stream?.update(c.x,c.y);
  function create(world) {
    if(!world || !world.spawn || !world.roads.length) throw new TypeError("Expected a populated district.");
    const s=world.spawn;
    syncWorld(world,s);
    return {world,car:{x:s.x,y:s.y,angle:s.angle||0,speed:0,vx:0,vy:0,steer:0,onRoad:true},
      phase:"pickup",targetId:"arcade",elapsed:0,damage:0,credits:0,rep:0,completed:0,
      lastReceipt:null,distanceTravelled:0,nearby:null,impact:0,_cool:0,_reverseWait:0,_carry:0};
  }
  function segment(x,y,r) {
    const dx=r.x2-r.x1,dy=r.y2-r.y1,t=clamp(((x-r.x1)*dx+(y-r.y1)*dy)/(dx*dx+dy*dy||1),0,1);
    const sx=r.x1+t*dx,sy=r.y1+t*dy;return {x:sx,y:sy,d2:sq(x-sx)+sq(y-sy),road:r};
  }
  function nearestRoad(g) {
    let best=null;
    for(const r of g.world.roads){const p=segment(g.car.x,g.car.y,r);if(!best || p.d2<best.d2)best=p;}
    return best;
  }
  function onRoad(g) {
    return g.world.roads.some(r=>segment(g.car.x,g.car.y,r).d2<=sq(r.width/2+0.5));
  }
  function collide(g) {
    const c=g.car,w=g.world;
    function hit(nx,ny,depth) {
      if(depth<=0)return;
      c.x+=nx*depth;c.y+=ny*depth;
      const vn=c.vx*nx+c.vy*ny;if(vn>=0)return;
      const impact=-vn;c.vx-=nx*vn;c.vy-=ny*vn;
      if(impact>23 && g._cool<=0){
        g.damage=clamp(g.damage+Math.min(27,(impact-20)*0.28),0,100);
        g.impact=1;g._cool=.40;
      }
      c.speed=c.vx*Math.cos(c.angle)+c.vy*Math.sin(c.angle);
    }
    if(!w.isOpen){
      hit(1,0,R-c.x);hit(-1,0,c.x-((w.waterline||w.width)-R));hit(0,1,R-c.y);hit(0,-1,c.y-(w.height-R));
    }
    for(const b of w.buildings) {
      if(c.x<=b.x-R || c.x>=b.x+b.w+R || c.y<=b.y-R || c.y>=b.y+b.h+R)continue;
      const dx=c.x-clamp(c.x,b.x,b.x+b.w),dy=c.y-clamp(c.y,b.y,b.y+b.h),len=Math.hypot(dx,dy);
      if(len>0){if(len<R)hit(dx/len,dy/len,R-len);continue;}
      const d=[c.x-b.x,b.x+b.w-c.x,c.y-b.y,b.y+b.h-c.y];
      const i=d.indexOf(Math.min(...d));hit([-1,1,0,0][i],[0,0,-1,1][i],R+d[i]);
    }
  }
  function tick(g,k,dt) {
    const c=g.car,th=clamp(+k.throttle||0,0,1),br=clamp(+k.brake||0,0,1);
    const steer=clamp(k.steer==null?(+!!k.right)-(+!!k.left):+k.steer||0,-1,1);
    const hb=!!k.handbrake;c.onRoad=onRoad(g);
    c.steer=approach(c.steer,steer,(steer===0?7:5.4)*dt);
    const max=(c.onRoad?MAX:MAX*.58)*(1-.0018*g.damage);
    const acc=(c.onRoad?46:31)*(1-.52*clamp(Math.max(0,c.speed)/max,0,1));
    if(hb || (th>0 && br>0)){c.speed=approach(c.speed,0,dt*(hb?95:78));g._reverseWait=0;}
    else if(th>0){c.speed=c.speed<0?approach(c.speed,0,93*th*dt):approach(c.speed,max,acc*th*dt);g._reverseWait=0;}
    else if(br>0) {
      if(c.speed>.01){c.speed=approach(c.speed,0,85*br*dt);g._reverseWait=0;}
      else if(g._reverseWait<.2){c.speed=0;g._reverseWait+=dt;}
      else c.speed=approach(c.speed,-BACK*(c.onRoad?1:.7),25*br*dt);
    } else {c.speed=approach(c.speed,0,dt*(c.onRoad?6.5:13));g._reverseWait=0;}
    c.speed=clamp(c.speed,-BACK,MAX);
    const magnitude=Math.abs(c.speed);
    // Bicycle-model yaw damps at high speed; reverse uses the same steering geometry.
    const steerAngle=c.steer*(.57-.21*clamp(magnitude/MAX,0,1));
    c.angle=(c.angle+c.speed/22*Math.tan(steerAngle)*(hb?1.16:1)*dt)%TAU;
    const grip=1-Math.exp(-(hb?4.3:c.onRoad?13:9)*dt);
    c.vx+=(c.speed*Math.cos(c.angle)-c.vx)*grip;c.vy+=(c.speed*Math.sin(c.angle)-c.vy)*grip;
    if(Math.abs(c.speed)<.012 && Math.hypot(c.vx,c.vy)<.25)c.vx=c.vy=0;
    const px=c.x,py=c.y;c.x+=c.vx*dt;c.y+=c.vy*dt;collide(g);g.distanceTravelled+=Math.hypot(c.x-px,c.y-py);
    if(g.phase!=="complete")g.elapsed+=dt;
    g.impact=Math.max(0,g.impact-dt*3);g._cool=Math.max(0,g._cool-dt);
  }
  function step(g,keys,dt) {
    if(!Number.isFinite(dt)||dt<=0)return g;
    syncWorld(g.world,g.car);
    // Drop long stalls (hidden tab / debugging), not normal variable render deltas.
    g._carry+=Math.min(.15,dt);
    while(g._carry+1e-10>=H){tick(g,keys||{},H);g._carry=Math.max(0,g._carry-H);}
    syncWorld(g.world,g.car);
    g.nearby=nearestPoi(g); return g;
  }
  function nearestPoi(g) {
    let best=null;
    for(const p of g.world.pois) {const distance=Math.hypot(g.car.x-p.x,g.car.y-p.y);
      if(!best || distance<best.distance)best=Object.assign({distance},p);}
    return best;
  }
  function setRoute(g,id) {
    if(g.phase!=="deliver" || !["venue","receiver"].includes(id))return false;
    g.targetId=id;return true;
  }
  function interact(g) {
    if(g.phase==="complete")return "Shift closed. Free-drive, or start another shift.";
    const near=nearestPoi(g);
    if(!near || near.distance>USE_RADIUS)return "Pull in beside a marked stop.";
    if(Math.abs(g.car.speed)>USE_SPEED || Math.hypot(g.car.vx,g.car.vy)>USE_SPEED+4)return "Slow down to make the handoff.";
    if(g.phase==="pickup"){
      if(near.id!=="arcade")return "Pick up the neon sign at Idle Hour Arcade first.";
      g.phase="deliver";g.targetId="receiver";return "Sign collected. Choose the Port Receiver or Velvet Room.";
    }
    if(near.id!=="receiver" && near.id!=="venue")return "Your cargo is on board. Drive to a receiver.";
    const shade=near.id==="venue",gross=shade?300:180,citation=shade?65:0,repair=Math.round(clamp(g.damage,0,100)*1.1),net=Math.max(0,gross-citation-repair),repDelta=shade?-1:2;
    g.lastReceipt={route:near.id,gross,citation,repair,net,elapsed:g.elapsed,repDelta,destination:near.label};
    g.credits+=net;g.rep+=repDelta;g.completed++;g.phase="complete";g.targetId=null;
    return shade?"After-hours delivery. Citation deducted; receipt filed.":"Certified delivery. Receipt filed.";
  }
  function nextShift(g){
    if(g.phase!=="complete")return false;
    g.phase="pickup";g.targetId="arcade";g.elapsed=0;g.damage=0;g.lastReceipt=null;return true;
  }
  function recover(g) {
    syncWorld(g.world,g.car);
    const p=nearestRoad(g); if(!p)return "No safe road found.";
    const c=g.car; const a=Math.atan2(p.road.y2-p.road.y1,p.road.x2-p.road.x1);
    c.x=p.x;c.y=p.y;c.angle=Math.cos(c.angle-a)<0?a+Math.PI:a;c.speed=c.vx=c.vy=c.steer=0;
    g._reverseWait=.0;g._cool=.5;g.impact=0;syncWorld(g.world,c);collide(g);c.onRoad=true;return "Vehicle reset to a nearby street.";
  }
  return {create,step,interact,nextShift,setRoute,nearestPoi,recover,USE_RADIUS,USE_SPEED,MAX_FORWARD:MAX,KPH_PER_SPEED:.72};
});
