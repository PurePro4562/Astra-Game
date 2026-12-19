"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const C=require("../swing-engine.js");
const Core=require("../world3d.js");
const north=Math.PI/2;
const tower=(height=55)=>({id:"tower",x:40,y:40,w:72,h:59,height});
const world=(...buildings)=>({isOpen:true,spawn:{x:74,y:37,angle:north},buildings});
function run(s,k,t,yaw=north,hz=60){
  for(let i=0;i<Math.round(t*hz);i++)C.step(s,k,1/hz,yaw);
}
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+" vs "+b);

test("E is a held grip, approached from street with character facing inward",()=>{
  const s=C.create(world(tower()),{x:74,y:24,angle:north});
  assert.equal(C.canClimb(s,north),false);
  run(s,{forward:1,climb:true},1.7);
  assert.equal(s.mode,"climb");
  assert.equal(s.player.movementMode,"climb");
  assert.equal(s.climb.id,"tower");assert.equal(s.climb.nx,0);assert.equal(s.climb.nz,-1);
  assert.ok(s.y>10);close(s.x,74);close(s.z,40-C.RADIUS-.08);
  assert.equal(s.grounded,false);assert.equal(s.player.sprinting,false);
  assert.ok(Math.cos(s.angle-north)>.98);
  const y=s.y;
  run(s,{},.25);
  assert.equal(s.climb,null);assert.equal(s.mode,"air");assert.ok(s.y<y);
});

test("D crosses a rounded outside corner at fixed wall offset, A reverses without a jump",()=>{
  const b=tower(),s=C.create(world(b),{x:49,y:37,elevation:19,angle:north});
  let seenRound=false,seenWest=false;
  for(let i=0;i<125;i++){
    const old={x:s.x,z:s.z};
    C.step(s,{climb:true,right:1},1/60,north);
    assert.equal(s.mode,"climb");
    const d=Math.hypot(s.x-Math.min(b.x+b.w,Math.max(b.x,s.x)),s.z-Math.min(b.y+b.h,Math.max(b.y,s.z)));
    close(d,C.RADIUS+.08);
    assert.ok(Math.hypot(s.x-old.x,s.z-old.z)<.51);
    if(s.climb.nx<-.1&&s.climb.nz<-.1)seenRound=true;
    if(s.climb.nx<-.99&&Math.abs(s.climb.nz)<.01)seenWest=true;
  }
  assert.ok(seenRound&&seenWest);assert.ok(s.z>47);
  run(s,{climb:true,left:1},2.3);
  assert.ok(s.climb.nz<-.98&&s.x>48);
  close(s.y,19);
});

test("holding climb while pressing Space leaps off the facade and doesn't instantly regrab",()=>{
  const s=C.create(world(tower()),{x:74,y:37,elevation:15,angle:north});
  run(s,{climb:true},.25);
  assert.ok(s.climb);
  const start=s.y,z=s.z;
  C.step(s,{climb:true,jump:true},1/60,north);
  assert.equal(s.climb,null);assert.ok(s.vy>31&&s.vz<-21);
  assert.ok(s.z<z&&s.y>start);
  run(s,{climb:true,jump:true},.24);
  assert.equal(s.climb,null);assert.ok(s.z<z-4.9);
});

test("mantle raises feet before crossing the lip and commits to a stable roof",()=>{
  const b=tower(31),s=C.create(world(b),{x:74,y:37,elevation:23,angle:north});
  let began=false,crossed=false;
  for(let i=0;i<130;i++){
    C.step(s,began?{}:{climb:true,forward:1},1/60,north);
    if(s.climb?.mantle!=null)began=true;
    if(s.z>=b.y-.001){
      assert.ok(s.y>=b.height-1e-6,"never slides through the upper facade");
      crossed=true;
    }
    if(crossed&&s.grounded)break;
  }
  assert.ok(began&&crossed&&s.grounded);
  assert.equal(s.climb,null);assert.equal(s.mode,"ground");
  close(s.y,b.height);assert.ok(s.z>b.y+C.RADIUS);
  run(s,{},1);
  close(s.y,b.height);
});

test("attempts on an obstructed roof stay attached; traverse to a clear mantle",()=>{
  const b=tower(33),neighbor={id:"overhang",x:68,y:44,w:12,h:17,height:84};
  const s=C.create(world(b,neighbor),{x:74,y:37,elevation:18,angle:north});
  run(s,{climb:true,forward:1},2);
  assert.ok(s.climb&&!s.climb.mantle);assert.ok(s.y<=b.height&&s.z<b.y);
  run(s,{climb:true,right:1},1.2);
  run(s,{climb:true,forward:1},1.15);
  assert.equal(s.mode,"ground");close(s.y,b.height);assert.ok(s.x<65);
});

test("climb consults live roof heights and stable owner ID across streamed object replacement",()=>{
  const b=tower(),w=world(b),s=C.create(w,{x:74,y:37,elevation:18,angle:north});
  run(s,{climb:true,forward:1},.45);
  assert.ok(s.climb&&s.y>24);
  b.height=33;
  run(s,{climb:true,forward:1},.16);
  w.buildings[0]={...b,height:32};
  assert.equal(s.climb.id,"tower");
  run(s,{climb:true,forward:1},1.2);
  assert.equal(s.mode,"ground");close(s.y,32);
});

test("a valid tether takes precedence, invalid tether doesn't, and recover clears climbing state",()=>{
  const s=C.create(world(tower()),{x:74,y:37,elevation:18,angle:north});
  run(s,{climb:true,forward:1},.5);
  assert.ok(s.climb);
  assert.equal(C.attach(s,{x:0,y:0,z:0}),false);assert.ok(s.climb);
  assert.ok(C.catchLine(s,{x:76,y:110,z:-18,side:1},-north));
  assert.equal(s.climb,null);assert.equal(s.mode,"swing");
  const velocity=[s.vx,s.vy,s.vz];
  assert.ok(C.release(s));assert.deepEqual([s.vx,s.vy,s.vz],velocity);
  assert.ok(C.recover(s,{x:74,y:0,z:37}));
  run(s,{climb:true},.2);
  assert.ok(s.climb);
  assert.ok(C.recover(s,{x:74,y:0,z:24}));
  assert.equal(s.climb,null);assert.equal(s.mode,"ground");
  assert.deepEqual([s.x,s.y,s.z,s.speed],[74,0,24,0]);
});

test("a playable West End Roofline launch can step off, grab, and climb back home",()=>{
  const b=Core.buildings.find(q=>q.name==="West End Theater"),yaw=-north;
  const s=C.create(Core,{x:b.x+b.w*.68,y:b.y+12,elevation:b.height,angle:yaw});
  run(s,{forward:1},.8,yaw);
  run(s,{climb:true},.2,yaw);
  assert.equal(s.climb?.id,"West End Theater");
  assert.ok(s.y<b.height&&s.z<b.y);
  run(s,{climb:true,forward:1},1,yaw);
  assert.equal(s.mode,"ground");close(s.y,b.height);
});

test("cornering and mantle use the same fixed physics at 30/60/120 Hz",()=>{
  function sample(hz){
    const s=C.create(world(tower(34)),{x:49,y:37,elevation:18,angle:north});
    run(s,{climb:true,right:1},1.5,north,hz);
    run(s,{climb:true,forward:1},1.8,north,hz);
    return [s.x,s.y,s.z,s.vx,s.vy,s.vz,s.angle,s.time];
  }
  const t=sample(120);
  for(const hz of [30,60])sample(hz).forEach((v,i)=>close(v,t[i]));
});
