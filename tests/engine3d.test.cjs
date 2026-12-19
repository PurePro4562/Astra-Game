const test=require("node:test");
const assert=require("node:assert/strict");
const World=require("../world.js");
const Engine=require("../engine3d.js");
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps, a+" != "+b);
const span=(state, input, time, yaw=0, hz=120)=>{
  for(let i=0;i<Math.round(time*hz);i++) Engine.step(state,input,1/hz,yaw);
};
function park(g,x,y,angle=0) {Object.assign(g.drive.car,{x,y,angle,speed:0,vx:0,vy:0});}
function walk(g,x,y) {Object.assign(g.player,{x,y,vx:0,vy:0,speed:0});}

test("spawns at the driver's side, can drive, and only exits a stopped coupe", ()=>{
  const g=Engine.create(World);
  assert.equal(g.mode,"foot");
  assert.equal(Engine.focus(g),g.player);
  assert.ok(g.player.y<g.drive.car.y);
  assert.equal(Engine.context(g),"Enter coupe");
  Engine.interact(g);
  assert.equal(Engine.focus(g),g.drive.car);
  assert.equal(g.mode,"car");
  const x=g.drive.car.x;
  span(g,{throttle:1},.8);
  assert.ok(g.drive.car.x>x+5);
  assert.equal(Engine.context(g),"Stop to exit");
  assert.match(Engine.interact(g),/Stop/);
  assert.equal(g.mode,"car");
  span(g,{handbrake:true},.8);
  assert.equal(Engine.context(g),"Exit vehicle");
  Engine.interact(g);
  assert.equal(g.mode,"foot");
  assert.ok(g.player.y<g.drive.car.y);
});

test("camera-relative movement turns the avatar without diagonal speed inflation", ()=>{
  const g=Engine.create(World);
  const {x,y}=g.player;
  span(g,{forward:1},1,Math.PI/2);
  near(g.player.x,x);
  assert.ok(g.player.y<y+Engine.FOOT_SPEED, "parked car obstructs a step toward it");
  walk(g,245,540);
  span(g,{forward:1,right:1,sprint:true},1,Math.PI/2);
  assert.ok(g.player.x<232 && g.player.y>555, "forward is south; right is west");
  assert.ok(g.player.speed<=Engine.SPRINT_SPEED && g.player.sprinting);
  near(g.player.angle,Math.PI*.75,.001);
});

test("world geometry, harbor edge, and a rotated parked vehicle block the avatar", ()=>{
  const g=Engine.create(World);
  walk(g,228,163);
  span(g,{forward:1,sprint:true},2,Math.PI/2);
  assert.ok(g.player.y<=167-Engine.PLAYER_RADIUS+1e-7);
  walk(g,World.waterline-5,300);
  span(g,{forward:1,sprint:true},2);
  assert.ok(g.player.x<=World.waterline-Engine.PLAYER_RADIUS+1e-7);
  park(g,245,575,Math.PI/2);walk(g,230,575);
  span(g,{forward:1,sprint:true},2);
  assert.ok(g.player.x<=245-6-Engine.PLAYER_RADIUS+1e-7);
  assert.equal(g.drive.car.x,245);
});

test("the opposite side is tested if the driver's door is blocked", ()=>{
  const g=Engine.create(World);
  Engine.interact(g);
  park(g,185,314);
  assert.match(Engine.interact(g),/On foot/);
  assert.ok(g.player.y>g.drive.car.y);
  assert.equal(Engine.context(g),"");
  assert.equal(g.mode,"foot");
});

test("foot pickup requires loading, parked car proximity, and one delivery at either venue", ()=>{
  const g=Engine.create(World);
  const arcade=World.pois.find(p=>p.id==="arcade"),receiver=World.pois.find(p=>p.id==="receiver");
  walk(g,arcade.x,arcade.y);
  assert.equal(Engine.context(g),"Collect neon sign");
  assert.match(Engine.interact(g),/Return to/);
  assert.equal(g.cargo,"carried");
  assert.equal(g.drive.phase,"deliver");
  walk(g,receiver.x,receiver.y);
  assert.match(Engine.interact(g),/Load the sign/);
  walk(g,g.drive.car.x+2,g.drive.car.y-11.2);
  assert.equal(Engine.context(g),"Load sign and drive");
  Engine.interact(g);
  assert.equal(g.cargo,"loaded");
  Engine.interact(g);
  walk(g,receiver.x,receiver.y);
  assert.match(Engine.interact(g),/Bring the coupe closer/);
  park(g,receiver.x,receiver.y-30,Math.PI/2);
  assert.match(Engine.interact(g),/Certified delivery/);
  assert.equal(g.drive.credits,180);
  assert.equal(g.drive.rep,2);
  assert.equal(g.drive.car.y,receiver.y-30);
  assert.equal(g.cargo,"none");
  assert.equal(g.drive.completed,1);
  Engine.interact(g,"contract");
  assert.equal(g.drive.completed,1);
  Engine.nextShift(g);
  assert.equal(g.drive.phase,"pickup");
  assert.equal(g.drive.credits,180);
});

test("parked driver shortcut uses shared receipts, route choice, and recovery preserves progress", ()=>{
  const g=Engine.create(World),arcade=World.pois[0],venue=World.pois[2];
  Engine.interact(g);
  park(g,arcade.x,arcade.y-15);
  assert.equal(Engine.context(g,"contract"),"Collect neon sign");
  Engine.interact(g,"contract");
  assert.equal(g.cargo,"loaded");
  assert.equal(Engine.setRoute(g,"venue"),true);
  assert.equal(g.drive.targetId,"venue");
  park(g,venue.x,venue.y);
  g.drive.damage=10;
  Engine.interact(g,"contract");
  assert.equal(g.drive.lastReceipt.net,224);
  assert.equal(g.drive.lastReceipt.citation,65);
  assert.equal(g.drive.rep,-1);
  Engine.recover(g);
  assert.equal(g.drive.phase,"complete");
  assert.equal(g.drive.credits,224);
  assert.match(Engine.restart(g),/Fresh shift/);
  assert.equal(g.mode,"foot");
  assert.equal(g.drive.credits,0);
  assert.equal(g.drive.completed,0);
});

test("fixed-rate walking is equivalent at 30, 60, and 120 Hz", ()=>{
  const sample=hz=>{
    const g=Engine.create(World);
    walk(g,240,568);
    span(g,{forward:1},.5,0,hz);
    span(g,{forward:1,right:1,sprint:true},1,0,hz);
    span(g,{},.5,0,hz);
    return [g.player.x,g.player.y,g.player.angle,g.player.speed,g.drive.elapsed];
  };
  const fast=sample(120);
  [30,60].forEach(hz=>sample(hz).forEach((n,i)=>near(n,fast[i])));
});


function steer(g,points) {
  for(const [x,y] of points) {
    let reached=false;
    for(let i=0;i<1800;i++) {
      const c=g.drive.car,dx=x-c.x,dy=y-c.y,d=Math.hypot(dx,dy);
      if(d<13){reached=true;break;}
      const a=Math.atan2(dy,dx)-c.angle,turn=Math.atan2(Math.sin(a),Math.cos(a));
      const want=Math.abs(turn)>.65?17:d<55?26:53;
      Engine.step(g,{steer:Math.max(-1,Math.min(1,turn*2.4)),throttle:c.speed<want,handbrake:c.speed>want+7},1/60);
    }
    assert.ok(reached, "missed car navigation point "+x+","+y);
  }
  span(g,{handbrake:true},1);
}
function foot(g,x,y,radius=2.5) {
  for(let i=0;i<600;i++) {
    const dx=x-g.player.x,dy=y-g.player.y;
    if(Math.hypot(dx,dy)<radius){span(g,{},.3);return;}
    Engine.step(g,{forward:1},1/60,Math.atan2(dy,dx));
  }
  assert.fail("missed foot navigation point "+x+","+y+"; stood at "+g.player.x+","+g.player.y);
}
function doorPath(g,p) {
  const c=g.drive.car,door={x:g.player.x,y:g.player.y},cX=Math.cos(c.angle),cY=Math.sin(c.angle);
  const outside={x:door.x+cX*17,y:door.y+cY*17};
  const end={x:c.x+cX*17,y:c.y+cY*17};
  foot(g,outside.x,outside.y);
  foot(g,end.x,end.y);
  foot(g,p.x,p.y,12);
  return {door,outside,end};
}

test("a player can complete a full on-foot/coupe delivery in the actual city without teleporting", ()=>{
  for(const destination of ["receiver","venue"]){
    const g=Engine.create(World),arcade=World.pois[0];
    Engine.interact(g);
    steer(g,[[385,580],[385,420]]);
    Engine.interact(g);
    const path=doorPath(g,arcade);
    assert.match(Engine.interact(g),/Sign collected/);
    assert.equal(g.cargo,"carried");
    foot(g,path.end.x,path.end.y);
    foot(g,path.outside.x,path.outside.y);
    foot(g,path.door.x,path.door.y);
    assert.match(Engine.interact(g),/Sign loaded/);
    assert.equal(g.mode,"car");
    assert.equal(Engine.setRoute(g,destination),true);
    if(destination==="venue")steer(g,[[385,120],[937,120]]);
    else steer(g,[[385,340],[1070,340],[1070,733]]);
    assert.match(Engine.interact(g),/On foot/);
    const stop=World.pois.find(p=>p.id===destination);
    if(!Engine.context(g,"contract") || Engine.context(g)==="Enter coupe")doorPath(g,stop);
    assert.match(Engine.interact(g),/delivery/i);
    assert.deepEqual([g.drive.phase,g.drive.lastReceipt.route,g.drive.damage],["complete",destination,0]);
  }
});


test("Times Square supports both complete third-person deliveries without teleporting", ()=>{
  const midtown=require("../world3d.js");
  for(const destination of ["receiver","venue"]){
    const g=Engine.create(midtown),pickup=midtown.pois[0],stop=midtown.pois.find(p=>p.id===destination);
    assert.match(g.status,new RegExp(pickup.label));
    assert.equal(Engine.context(g),"Enter coupe");
    Engine.interact(g);
    steer(g,[[414,354]]);
    assert.match(Engine.interact(g),/On foot/);
    const door={x:g.player.x,y:g.player.y};
    foot(g,pickup.x,pickup.y,8);
    assert.equal(Engine.context(g),"Collect neon sign");
    assert.match(Engine.interact(g),/Sign collected/);
    assert.equal(g.cargo,"carried");
    foot(g,door.x,door.y);
    const loaded=Engine.interact(g);
    assert.match(loaded,/Sign loaded/);
    assert.ok(loaded.includes(stop.label));
    assert.equal(Engine.setRoute(g,destination),true);
    if(destination==="venue")steer(g,[[414,143]]);
    else steer(g,[[414,324],[459,290],[719,283],[754,323],[760,421],[725,454],[677,462]]);
    assert.match(Engine.interact(g),/On foot/);
    doorPath(g,stop);
    assert.equal(Engine.context(g),"Deliver to "+stop.label);
    assert.match(Engine.interact(g),/delivery/i);
    assert.deepEqual([g.drive.phase,g.drive.lastReceipt.route,g.drive.lastReceipt.destination],
      ["complete",destination,stop.label]);
    assert.equal(g.drive.damage,0);
  }
});
