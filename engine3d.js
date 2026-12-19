/* Third-person controller. Coordinates are x east, y south, yaw in radians. */
(function(root, build) {
  const drive=typeof module!=="undefined" && module.exports ? require("./engine.js") : root.Midnight.Engine;
  const api=build(drive);
  if(typeof module!=="undefined" && module.exports) module.exports=api;
  (root.Midnight || (root.Midnight={})).Engine3D=api;
})(globalThis, function(Drive) {
  "use strict";
  const H=1/120, R=3.2, HALF_LENGTH=10, HALF_WIDTH=6;
  const FOOT_SPEED=16.5, SPRINT_SPEED=27, USE_RADIUS=10.5, STOP_RADIUS=24, PARK_RADIUS=88, EXIT_SPEED=2.4;
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const deltaAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
  const hypot=Math.hypot;
  const driverSide=-1;
  const label=(world,id,fallback)=>world.pois.find(p=>p.id===id)?.label||fallback;
  const pickupName=g=>label(g.world,"arcade","the arcade");
  const deliveryNames=g=>label(g.world,"receiver","the certified receiver")+" or "+label(g.world,"venue","the after-hours venue");
  const bounded=(n)=>Number.isFinite(+n)?clamp(+n,0,1):0;
  function status(g,message) { g.status=message;return message; }
  function local(car,x,y) {
    const s=Math.sin(car.angle),c=Math.cos(car.angle),dx=x-car.x,dy=y-car.y;
    return {x:dx*c+dy*s,y:-dx*s+dy*c};
  }
  function offset(car,x,y) {
    const s=Math.sin(car.angle),c=Math.cos(car.angle);
    return {x:car.x+x*c-y*s,y:car.y+x*s+y*c};
  }
  function rectContact(x,y,minX,minY,maxX,maxY,r) {
    if(x<=minX-r || x>=maxX+r || y<=minY-r || y>=maxY+r)return null;
    const ox=x-clamp(x,minX,maxX),oy=y-clamp(y,minY,maxY),l=hypot(ox,oy);
    if(l>0)return l>=r?null:{x:ox/l,y:oy/l,depth:r-l};
    const a=x-minX,b=maxX-x,c=y-minY,d=maxY-y,edge=Math.min(a,b,c,d);
    if(edge===a)return {x:-1,y:0,depth:r+edge};
    if(edge===b)return {x:1,y:0,depth:r+edge};
    if(edge===c)return {x:0,y:-1,depth:r+edge};
    return {x:0,y:1,depth:r+edge};
  }
  function carContact(c,x,y) {
    const p=local(c,x,y),v=rectContact(p.x,p.y,-HALF_LENGTH,-HALF_WIDTH,HALF_LENGTH,HALF_WIDTH,R);
    if(!v)return null;
    const s=Math.sin(c.angle),cs=Math.cos(c.angle);
    return {x:v.x*cs-v.y*s,y:v.x*s+v.y*cs,depth:v.depth};
  }
  function blocked(g,p,car) {
    const w=g.drive.world;
    if(!w.isOpen && (p.x<R || p.y<R || p.x>(w.waterline||w.width)-R || p.y>w.height-R))return true;
    if(carContact(car,p.x,p.y))return true;
    return w.buildings.some(b=>rectContact(p.x,p.y,b.x,b.y,b.x+b.w,b.y+b.h,R));
  }
  function exitPoint(g) {
    const c=g.drive.car,doorY=HALF_WIDTH+R+2;
    // Prefer the original driver side. Only try adjacent clear ground, never a distant teleport.
    for(const pair of [[2,doorY*driverSide],[-4,doorY*driverSide],[2,doorY],[-4,doorY],[-HALF_LENGTH-R-2,0],[HALF_LENGTH+R+2,0]]) {
      const p=offset(c,...pair);
      if(!blocked(g,p,c))return p;
    }
    return null;
  }
  function place(g,p,angle) {
    Object.assign(g.player,p,{angle,speed:0,vx:0,vy:0,sprinting:false});
  }
  function create(world) {
    const drive=Drive.create(world);
    const g={drive,world,player:{},mode:"foot",cargo:"none",status:"Find your coupe. Tonight's pickup is at "+label(world,"arcade","the arcade")+".",_carry:0};
    const p=exitPoint(g);
    if(!p)throw new RangeError("The player spawn has no safe space by the car.");
    place(g,p,drive.car.angle);
    return g;
  }
  function push(p,nx,ny,d) {
    if(d<=0)return;
    p.x+=nx*d;p.y+=ny*d;
    const inward=p.vx*nx+p.vy*ny;
    if(inward<0){p.vx-=inward*nx;p.vy-=inward*ny;}
  }
  function constrain(g) {
    const p=g.player,w=g.drive.world;
    // A second solve handles sidewalk/wall corners and the car parked against a wall.
    for(let i=0;i<2;i++) {
      if(!w.isOpen){
        push(p,1,0,R-p.x);push(p,-1,0,p.x-((w.waterline||w.width)-R));
        push(p,0,1,R-p.y);push(p,0,-1,p.y-(w.height-R));
      }
      for(const b of w.buildings) {
        const q=rectContact(p.x,p.y,b.x,b.y,b.x+b.w,b.y+b.h,R);
        if(q)push(p,q.x,q.y,q.depth);
      }
      const q=carContact(g.drive.car,p.x,p.y);
      if(q)push(p,q.x,q.y,q.depth);
    }
  }
  function footTick(g,k,yaw,dt) {
    const p=g.player;
    let forward=bounded(k.forward??k.throttle)-bounded(k.back??k.brake);
    let right=bounded(k.right)-bounded(k.left);
    const length=hypot(forward,right),moving=length>.001;
    if(length>1){forward/=length;right/=length;}
    const max=k.sprint?SPRINT_SPEED:FOOT_SPEED,c=Math.cos(yaw),s=Math.sin(yaw);
    const x=forward*c-right*s,y=forward*s+right*c;
    const gain=1-Math.exp(-(moving?13:19)*dt);
    p.vx+=(max*x-p.vx)*gain;p.vy+=(max*y-p.vy)*gain;
    if(!moving && hypot(p.vx,p.vy)<.04)p.vx=p.vy=0;
    if(moving)p.angle+=deltaAngle(p.angle,Math.atan2(y,x))*(1-Math.exp(-18*dt));
    p.x+=p.vx*dt;p.y+=p.vy*dt;constrain(g);
    p.speed=hypot(p.vx,p.vy);
    p.sprinting=!!k.sprint && moving && p.speed>FOOT_SPEED*.85;
    if(g.drive.phase!=="complete")g.drive.elapsed+=dt;
    g.drive.impact=Math.max(0,g.drive.impact-dt*3);
  }
  function step(g,keys,dt,cameraYaw) {
    if(!Number.isFinite(dt)||dt<=0)return g;
    const k=keys||{};
    if(g.mode==="car") {
      Drive.step(g.drive,{throttle:k.throttle??k.forward,brake:k.brake??k.back,left:k.left,right:k.right,steer:k.steer,handbrake:k.handbrake},dt);
      return g;
    }
    const yaw=Number.isFinite(cameraYaw)?cameraYaw:0;
    if(g.world.isOpen)g.world.stream?.update(g.player.x,g.player.y);
    g._carry+=Math.min(.15,dt);
    while(g._carry+1e-10>=H){footTick(g,k,yaw,H);g._carry=Math.max(0,g._carry-H);}
    if(g.world.isOpen)g.world.stream?.update(g.player.x,g.player.y);
    g.drive.nearby=Drive.nearestPoi(g.drive);
    return g;
  }
  function focus(g) { return g.mode==="car"?g.drive.car:g.player; }
  function nearestPoi(g) {
    const p=focus(g);let near=null;
    for(const poi of g.drive.world.pois) {
      const distance=hypot(p.x-poi.x,p.y-poi.y);
      if(!near || distance<near.distance)near=Object.assign({distance},poi);
    }
    return near;
  }
  function isStopped(c) { return Math.abs(c.speed)<=EXIT_SPEED && hypot(c.vx,c.vy)<=EXIT_SPEED+1; }
  function nearDoor(g) {
    // Don't board through the passenger door or through a wall between the driver and the car.
    const c=g.drive.car,p=g.player,from=local(c,p.x,p.y);
    if(from.y>-HALF_WIDTH*.55 || hypot(from.x-2,from.y+HALF_WIDTH+R)>USE_RADIUS)return false;
    const door=offset(c,2,-HALF_WIDTH-R-.1);
    for(let i=1;i<=4;i++){
      const t=i/4,x=p.x+(door.x-p.x)*t,y=p.y+(door.y-p.y)*t;
      if(g.drive.world.buildings.some(b=>rectContact(x,y,b.x,b.y,b.x+b.w,b.y+b.h,R*.55)))return false;
    }
    return true;
  }
  function handlingStop(g) {
    const near=nearestPoi(g);
    const radius=g.mode==="car"?Drive.USE_RADIUS:STOP_RADIUS;
    return near && near.distance<=radius && (
      (g.drive.phase==="pickup" && near.id==="arcade") ||
      (g.drive.phase==="deliver" && (near.id==="receiver"||near.id==="venue"))) ? near : null;
  }
  function context(g,action) {
    if(g.mode==="car" && action!=="contract")return isStopped(g.drive.car)?"Exit vehicle":"Stop to exit";
    if(action!=="contract" && nearDoor(g))return g.cargo==="carried"?"Load sign and drive":"Enter coupe";
    const near=handlingStop(g);
    if(!near)return "";
    if(g.drive.phase==="pickup")return "Collect neon sign";
    if(g.cargo==="carried")return "Load sign into the coupe";
    if(g.mode==="foot" && hypot(near.x-g.drive.car.x,near.y-g.drive.car.y)>PARK_RADIUS)return "Park the coupe nearby";
    return "Deliver to "+near.label;
  }
  function contract(g) {
    const drive=g.drive;
    if(drive.phase==="complete")return status(g,"Shift closed. Free-roam, or start another shift.");
    const near=handlingStop(g);
    if(!near)return status(g,drive.phase==="pickup"?"Find the pickup at "+pickupName(g)+".":"Bring the sign to "+deliveryNames(g)+".");
    if(g.mode==="car" && !isStopped(drive.car))return status(g,"Park before making the handoff.");
    if(drive.phase==="deliver" && g.cargo!=="loaded")return status(g,"Load the sign in the coupe before making the handoff.");
    if(drive.phase==="deliver" && g.mode==="foot" && hypot(near.x-drive.car.x,near.y-drive.car.y)>PARK_RADIUS)
      return status(g,"Bring the coupe closer to make the delivery.");
    const phase=drive.phase;
    let message;
    if(g.mode==="car")message=Drive.interact(drive);
    else {
      // Let the shared mission compute receipts and route choice using the player at the stop.
      // Restore the exact parked-car object in the same synchronous operation.
      const parked=drive.car;
      try { drive.car={x:g.player.x,y:g.player.y,speed:0,vx:0,vy:0};message=Drive.interact(drive); }
      finally { drive.car=parked; }
    }
    if(phase==="pickup" && drive.phase==="deliver") {
      g.cargo=g.mode==="foot"?"carried":"loaded";
      message=g.cargo==="carried"?"Sign collected. Return to your coupe to load it.":"Sign collected. Choose "+deliveryNames(g)+".";
    }
    if(drive.phase==="complete")g.cargo="none";
    return status(g,message);
  }
  function interact(g,action) {
    if(action==="contract")return contract(g);
    const c=g.drive.car;
    if(g.mode==="car") {
      if(!isStopped(c))return status(g,"Stop the coupe before getting out.");
      const p=exitPoint(g);
      if(!p)return status(g,"No room to get out. Move the coupe clear of the obstruction.");
      c.speed=c.vx=c.vy=c.steer=0;
      place(g,p,c.angle);g.mode="foot";g._carry=0;
      return status(g,"On foot.");
    }
    if(nearDoor(g)) {
      g.mode="car";g.player.speed=g.player.vx=g.player.vy=0;g.player.sprinting=false;
      if(g.cargo==="carried"){g.cargo="loaded";return status(g,"Sign loaded. Choose "+deliveryNames(g)+".");}
      return status(g,"Coupe ready.");
    }
    if(handlingStop(g))return contract(g);
    return status(g,"Move to the driver's side or a marked stop.");
  }
  function recover(g) {
    const message=Drive.recover(g.drive);
    if(g.mode==="foot") {
      const p=exitPoint(g);
      if(p)place(g,p,g.drive.car.angle);
      return status(g,p?"Returned to your coupe on a nearby street.":message);
    }
    return status(g,message);
  }
  function restart(g) {
    Object.assign(g,create(g.world));
    return status(g,"Fresh shift. Your coupe is ready"+(g.world.spawnLabel?" on "+g.world.spawnLabel:"")+".");
  }
  function nextShift(g) {
    if(!Drive.nextShift(g.drive))return status(g,"Finish your current delivery before starting a new shift.");
    g.cargo="none";
    return status(g,"New shift. Collect the neon sign at "+pickupName(g)+".");
  }
  function setRoute(g,id) {return Drive.setRoute(g.drive,id);}
  return {create,step,focus,context,interact,recover,restart,nextShift,setRoute,nearestPoi,
    USE_RADIUS, STOP_RADIUS, PARK_RADIUS, EXIT_SPEED, FOOT_SPEED, SPRINT_SPEED, PLAYER_RADIUS:R};
});
