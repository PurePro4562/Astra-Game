"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../world.js");
const E = require("../engine.js");
const run = (g, key, sec, hz=60) => {for(let i=0;i<Math.round(sec*hz);i++)E.step(g,key,1/hz);};
function park(g,id) {
  const p=g.world.pois.find(p=>p.id===id);
  Object.assign(g.car,{x:p.x,y:p.y,vx:0,vy:0,speed:0});
}
function steerRoute(g, targets) {
  for(const [x,y] of targets) {
    let reached=false;
    for(let i=0;i<60*30;i++){
      const c=g.car,dx=x-c.x,dy=y-c.y,d=Math.hypot(dx,dy);
      if(d<15){reached=true;break;}
      const a=Math.atan2(dy,dx)-c.angle;
      const turn=Math.atan2(Math.sin(a),Math.cos(a));
      const want=Math.abs(turn)>0.65?17:(d<55?26:53);
      E.step(g,{steer:Math.max(-1,Math.min(1,turn*2.4)), throttle:c.speed<want,handbrake:c.speed>want+7},1/60);
    }
    assert.ok(reached,`Could not reach waypoint ${x},${y}; stopped near ${g.car.x.toFixed()},${g.car.y.toFixed()}`);
  }
  run(g,{handbrake:true},1);
}
test("district lanes, stops, shape metadata and spawn are valid",()=>{
  assert.equal(W.width,1250); assert.equal(W.height,950);
  assert.ok(W.buildings.some(b=>b.name==="Idle Hour Arcade"));assert.equal(W.pois.length,3);
  for(const p of [W.spawn,...W.pois]){
    assert.ok(p.x>=10&&p.x<=W.waterline-10&&p.y>=10&&p.y<=W.height-10);
    const safe=!W.buildings.some(b=> Math.hypot(p.x-Math.max(b.x,Math.min(p.x,b.x+b.w)),p.y-Math.max(b.y,Math.min(p.y,b.y+b.h)))<10);
    assert.ok(safe,"stop footprint must be clear");
  }
  assert.ok(Math.abs(E.KPH_PER_SPEED-W.metersPerUnit*3.6)<1e-10);
});
test("physically reach both mission handoffs using only control input",()=>{
  for(const dest of ["receiver","venue"]){
    const g=E.create(W);
    steerRoute(g,[[385,580],[385,420]]);
    assert.match(E.interact(g),/collected/);assert.equal(g.phase,"deliver");assert.ok(E.setRoute(g,dest));
    if(dest==="venue")steerRoute(g,[[385,120],[937,120]]);
    else steerRoute(g,[[385,340],[1070,340],[1070,733]]);
    assert.match(E.interact(g),/delivery/i);assert.equal(g.phase,"complete");assert.equal(g.completed,1);
    assert.ok(g.distanceTravelled>600);assert.equal(g.lastReceipt.route,dest);assert.equal(g.damage,0);
  }
});
test("revenue, citation, repair, rep, and replay cannot be claimed twice",()=>{
  const g=E.create(W);assert.equal(E.nextShift(g),false);assert.equal(E.setRoute(g,"venue"),false);
  g.car.speed=48;const p=W.pois[0];g.car.x=p.x;g.car.y=p.y;assert.match(E.interact(g),/Slow/);
  park(g,"receiver");assert.match(E.interact(g),/first/);park(g,"arcade");E.interact(g);g.damage=20;
  park(g,"receiver");E.interact(g);assert.equal(g.credits,158);assert.equal(g.rep,2);
  E.interact(g);assert.equal(g.credits,158);assert.ok(E.nextShift(g));assert.equal(g.damage,0);
  park(g,"arcade");E.interact(g);park(g,"venue");E.interact(g);
  assert.deepEqual([g.lastReceipt.gross,g.lastReceipt.citation,g.lastReceipt.repair,g.lastReceipt.net],[300,65,0,235]);
  assert.equal(g.rep,1);assert.equal(g.credits,393);assert.equal(g.completed,2);
});
test("fixed simulation is consistent and ignores sleeping-tab elapsed jumps",()=>{
  const a=E.create(W),b=E.create(W);run(a,{throttle:1},2,30);run(b,{throttle:1},2,120);
  assert.ok(Math.abs(a.car.x-b.car.x)<1e-7);assert.ok(Math.abs(a.car.speed-b.car.speed)<1e-7);
  E.step(a,{},400);assert.ok(a.elapsed<2.16);
});
test("braking passes through rest before reversing; handbrake parks",()=>{
  const g=E.create(W);run(g,{throttle:true},1.1);assert.ok(g.car.speed>30);
  let zero=0;for(let i=0;i<240;i++){E.step(g,{brake:1},1/120);if(g.car.speed===0)zero++;if(g.car.speed<0)break;}
  assert.ok(zero>=20);assert.ok(g.car.speed<0);run(g,{brake:1},.7);assert.ok(g.car.speed<-10);
  run(g,{handbrake:true},1.2);assert.equal(g.car.speed,0);
});
test("walls stop and damage the car, open roads recover safely, quay wall is solid",()=>{
  const g=E.create(W);Object.assign(g.car,{x:460,y:575,angle:-Math.PI/2});run(g,{throttle:1},3.5);
  assert.ok(g.car.y>=541-1e-4);assert.ok(g.damage>0);const old=g.damage;E.recover(g);
  assert.equal(g.car.speed,0);assert.ok(g.car.onRoad);assert.equal(g.damage,old);
  Object.assign(g.car,{x:1080,y:580,angle:0});run(g,{throttle:true},4);assert.ok(g.car.x<=W.waterline-10+1e-7);
});

