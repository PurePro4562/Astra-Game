"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../swing-engine.js");
const Core=require("../world3d.js"),Stream=require("../worldstream.js"),Anchors=require("../swing-anchors.js");
const W={id:"Test Facade",x:70,y:-25,w:40,h:80,height:106};
const world={isOpen:true,spawn:{x:0,y:0},buildings:[W]};
function run(s,k,t,yaw=0,hz=120){for(let i=0;i<Math.round(t*hz);i++)R.step(s,k,1/hz,yaw);}
function armed({x=61,y=38,z=0,vx=95,vy=0,vz=0}={}){
  const s=R.create(world,{x,y:z,elevation:y,angle:0});
  s.vx=vx;s.vy=vy;s.vz=vz;
  assert.ok(R.catchLine(s,{x:135,y:166,z:-64,side:-1},0));
  assert.ok(R.catchLine(s,{x:143,y:168,z:64,side:1},0));
  return s;
}
test("an intentional actual two-line impact switches immediately to climb with no forced view turn",()=>{
  const s=armed({vx:138,vy:61,z:-22,vz:5});
  const saved=s.ropes,view={yaw:0,pitch:.31};let found=false;
  for(let i=0;i<20;i++){
    const previousAngle=s.angle;
    R.step(s,{forward:1,assist:false},1/120,view.yaw);
    if(s.climb){
      assert.equal(s.mode,"climb");assert.equal(s.climb.id,W.id);
      assert.equal(s.rope,null);assert.equal(s.ropes,saved);assert.deepEqual(saved,[]);
      assert.ok(Math.abs(s.x-(W.x-R.RADIUS-.08))<.001);
      assert.ok(s.y>38&&s.y<55);assert.ok(s.vy<=22.401);assert.equal(s.vx,0);
      assert.equal(s.angle,previousAngle);found=true;break;
    }
  }
  assert.ok(found,"grab on first contact, no standalone climb latch delay");
  assert.deepEqual(view,{yaw:0,pitch:.31});
  assert.ok(R.jump(s));assert.equal(s.mode,"air");assert.ok(s.vx<0);
});
test("near-wall air gaps and a fast glancing web trajectory do not snap into a climb",()=>{
  const air=armed({x:62,vx:3});
  run(air,{climb:1,assist:false},.11);
  assert.equal(air.climb,null);assert.equal(air.ropes.length,2);
  const glance=armed({x:66.9,vx:4,vz:89});
  run(glance,{climb:1,forward:1,assist:false},.13,Math.PI/2);
  assert.equal(glance.climb,null);assert.equal(glance.ropes.length,2);
});
test("proximity without intent and a pass above the roof retain the existing lines",()=>{
  const neutral=armed({x:65,vx:80});
  run(neutral,{assist:false},.17);
  assert.equal(neutral.climb,null);assert.equal(neutral.ropes.length,2);
  const above=armed({x:65,y:125,vx:80,vy:5});
  run(above,{forward:1,climb:1,assist:false},.15);
  assert.equal(above.climb,null);assert.equal(above.ropes.length,2);assert.ok(above.x>W.x);
});
test("a contact grab supports a held E from a wall stop and W remains the normal ascent input",()=>{
  const s=armed({x:W.x-R.RADIUS,vx:0,vy:0,vz:0});
  R.step(s,{climb:1,assist:false},1/120,0);
  assert.ok(s.climb&&!s.rope);const y=s.y;
  run(s,{climb:1,forward:1},.5);assert.ok(s.y>y+10);
  run(s,{climb:1,back:1},.7);assert.ok(s.y<y+12);
});
test("authored Idle Hour Arcade supports a real aimed two-hand catch-and-mantle route",()=>{
  const w=Stream.create(Core).world,b=Core.buildings.find(q=>q.name==="Idle Hour Arcade"),yaw=-Math.PI/2;
  const home=Core.buildings.find(q=>q.name==="West End Theater");
  const s=R.create(w,{x:home.x+home.w*.68,y:home.y+12,elevation:home.height,angle:yaw});
  for(const side of [-1,1]){
    const a=Anchors.pick(w,s,{yaw},{side,traverse:true,handHeight:R.HAND_HEIGHT,
      minLift:12,minRange:16,maxRange:R.MAX_REACH,idealRange:94});
    assert.ok(a&&a.side===side&&R.catchLine(s,a,yaw),"actual facade-side anchor");
  }
  let caught=false;
  for(let i=0;i<360;i++){
    R.step(s,{forward:1,climb:1},1/120,yaw);
    if(s.climb){caught=true;assert.equal(s.climb.id,b.name);break;}
  }
  assert.ok(caught);assert.equal(s.ropes.length,0);
  run(s,{forward:1,climb:1},(b.height-s.y)/30+.65,yaw);
  assert.equal(s.mode,"ground");assert.ok(Math.abs(s.y-b.height)<.0001);
  assert.ok(s.z<b.y+b.h-R.RADIUS);
});
test("steady ascent is 32u/s, between 1.5x and 2x the prior 19u/s, and fixed-step",()=>{
  function probe(hz){
    const s=R.create(world,{x:W.x-R.RADIUS,y:0,elevation:10,angle:0});
    run(s,{climb:1,forward:1},.5,0,hz);const y=s.y;
    run(s,{climb:1,forward:1},1,0,hz);return s.y-y;
  }
  const v=probe(120);
  assert.ok(v/19>1.5&&v/19<2);assert.ok(Math.abs(v-32)<.002);
  assert.ok(Math.abs(probe(30)-v)<1e-8&&Math.abs(probe(60)-v)<1e-8);
});
