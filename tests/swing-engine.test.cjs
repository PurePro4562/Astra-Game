"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const R=require("../swing-engine.js");
const Anchors=require("../swing-anchors.js");
const Stream=require("../worldstream.js");
const Core=require("../world3d.js");
const launchHeight=Core.buildings.find(b=>b.name==="West End Theater").height;

function empty(buildings=[]){return {width:800,height:800,isOpen:true,spawn:{x:0,y:0,angle:0},buildings};}
const ticks=(s,keys,seconds,yaw=0,hz=60)=>{
  for(let n=0;n<Math.round(seconds*hz);n++)R.step(s,keys,1/hz,yaw);
};
const d=(s)=>Math.hypot(s.x-s.rope.anchor.x,s.y+R.HAND_HEIGHT-s.rope.anchor.y,s.z-s.rope.anchor.z);
const close=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,a+" vs "+b);

test("ground controls remain camera-relative; jump has one rising-edge and lands without bounce",()=>{
  const s=R.create(empty(),{});
  ticks(s,{forward:1,sprint:1},1,Math.PI/2);
  close(s.x,0);assert.ok(s.z>23 && s.player.sprinting);
  assert.ok(s.grounded && s.groundY===0);
  R.step(s,{jump:1},1/60,0);
  assert.ok(s.mode==="air"&&s.y>0&&s.vy>0);
  ticks(s,{jump:1},2,0);
  assert.equal(s.grounded,true);assert.equal(s.y,0);assert.equal(s.vy,0);
  ticks(s,{jump:1},.3);
  assert.equal(s.y,0);
  R.step(s,{jump:0},1/60,0);
  R.step(s,{jump:1},1/60,0);
  assert.ok(s.y>0);
  assert.equal(R.jump(s),false);
});

test("ground attach takes off, taut rope keeps length, and release preserves 3D velocity",()=>{
  const s=R.create(empty(),{});
  assert.equal(R.attach(s,{x:0,y:0,z:0}),false);
  assert.equal(R.attach(s,{x:400,y:170,z:0}),false);
  const a={x:100,y:80,z:0,id:"test rooftop"};
  assert.equal(R.attach(s,a,0),true);
  assert.notEqual(s.rope.anchor,a);assert.equal(s.rope.anchor.id,a.id);
  const len=s.rope.length;
  let peak=0,taut=0,slack=0;
  for(let n=0;n<210;n++){
    R.step(s,{forward:1},1/60,0);
    assert.ok(s.rope);
    assert.ok(d(s)<=len+.101,"never stretches past the taut constraint");
    if(s.rope.tense)taut++;
    if(d(s)<len-1)slack++;
    peak=Math.max(peak,s.speed);
  }
  assert.ok(peak>60&&taut>15&&slack>15);
  assert.ok(s.x>100);
  const speed=[s.vx,s.vy,s.vz];
  assert.ok(R.release(s));assert.deepEqual([s.vx,s.vy,s.vz],speed);
  assert.equal(s.rope,null);
  assert.ok(R.attach(s,{x:s.x+28,y:s.y+60,z:s.z+65},0));
  assert.equal(s.rope.serial,2);
});

test("reeling is rate-limited; a taut fast release gives meaningful aerial travel",()=>{
  const s=R.create(empty(),{x:0,y:0,elevation:68,angle:0});
  s.vz=43;
  assert.ok(R.attach(s,{x:34,y:120,z:58},0));
  const base=s.rope.length;
  ticks(s,{reelIn:1,forward:1},.5);
  close(s.rope.length,base-14);
  ticks(s,{reelOut:1,forward:1},.5);
  close(s.rope.length,base+3);
  const x=s.x,z=s.z,v=s.speed;
  R.release(s);
  assert.ok(v>20);
  ticks(s,{forward:1},.35);
  assert.ok(Math.hypot(s.x-x,s.z-z)>7&&s.y>0);
});

test("rooftop landing is solid and stable; street walls block while walking",()=>{
  const b={x:18,y:-20,w:26,h:40,height:33,name:"Roof"};
  const s=R.create(empty([b]),{x:30,y:0,elevation:70,angle:0});
  assert.equal(s.grounded,false);
  ticks(s,{},2);
  assert.ok(s.grounded);assert.equal(s.groundY,33);assert.equal(s.y,33);
  ticks(s,{},3);
  assert.equal(s.y,33);assert.equal(s.vy,0);
  assert.ok(R.jump(s));ticks(s,{},2);assert.equal(s.y,33);
  const street=R.create(empty([b]),{x:0,y:0});
  ticks(street,{forward:1,sprint:1},2);
  assert.ok(street.x<=b.x-R.RADIUS+1e-5 && street.y===0);
  assert.ok(R.recover(street,{x:30,y:33,z:0}));
  assert.equal(street.y,33);assert.equal(street.player.elevation,33);
});

test("a fresh Roofline start can swing past the first Midtown facade, not stall against it",()=>{
  const w=Stream.create(Core).world;
  const s=R.create(w,{x:324,y:515,elevation:launchHeight,angle:-Math.PI/2});
  assert.ok(s.grounded&&s.groundY===launchHeight&&launchHeight>=145);
  const a=Anchors.pick(w,s,{yaw:-Math.PI/2},{handHeight:R.HAND_HEIGHT,maxRange:R.MAX_REACH,traverse:true});
  assert.ok(a&&R.catchLine(s,a,-Math.PI/2));
  let clearanceSpeed=0;
  for(let i=0;i<480;i++){
    R.step(s,{forward:1},1/120,-Math.PI/2);
    if(s.z<413&&s.rope)clearanceSpeed=Math.max(clearanceSpeed,s.speed);
  }
  assert.ok(clearanceSpeed>42,"local guidance clears the authored arcade corner with momentum");
  R.release(s);ticks(s,{forward:1,right:1},1,-Math.PI/2);
  assert.ok(Number.isFinite(s.elevation));
});

test("fixed-step walking and aerial states are identical at 30/60/120 Hz",()=>{
  const sample=hz=>{
    const s=R.create(empty(),{});
    ticks(s,{forward:1,sprint:1},.5,0,hz);
    R.attach(s,{x:105,y:104,z:35},0);
    ticks(s,{forward:1,left:1,reelIn:1},.8,0,hz);
    R.release(s);
    ticks(s,{right:1},.5,0,hz);
    return [s.x,s.y,s.z,s.vx,s.vy,s.vz,s.time];
  };
  const a=sample(120);
  for(const hz of [30,60])sample(hz).forEach((n,i)=>close(n,a[i]));
});

test("walking through a streamed seam activates negative chunks and recover clears a tether",()=>{
  const stream=Stream.create(Core);
  const s=R.create(stream.world,{x:413,y:23,angle:-Math.PI/2,elevation:0});
  ticks(s,{forward:1,sprint:1},2,-Math.PI/2);
  assert.ok(s.z<-25&&stream.stats().focus.iy<0);
  assert.ok(R.attach(s,{x:424,y:80,z:s.z-50},-Math.PI/2));
  ticks(s,{forward:1},.7,-Math.PI/2);
  assert.ok(R.recover(s,{x:324,y:launchHeight,z:515}));
  assert.ok(s.grounded);
  assert.deepEqual([s.x,s.y,s.z,s.speed,s.rope],[324,launchHeight,515,0,null]);
  assert.deepEqual([s.player.x,s.player.y,s.player.elevation],[324,515,launchHeight]);
});

test("mouse launches clear the opposite facade and retain momentum on release",()=>{
  const world=Stream.create(Core).world,yaw=-Math.PI/2;
  for(const side of [-1,1]){
    const s=R.create(world,{x:336.64,y:509,elevation:launchHeight,angle:yaw});
    const pick=hand=>Anchors.pick(world,s,{yaw},{side:hand,handHeight:R.HAND_HEIGHT,
      traverse:true,maxRange:R.MAX_REACH,idealRange:94,minLift:12,minRange:16});
    const a=pick(side);
    assert.ok(a&&a.sx*side>0&&R.catchLine(s,a,yaw));
    const rope=s.rope;
    assert.equal(R.catchLine(s,{x:5000,y:200,z:0},yaw),false);
    assert.equal(s.rope,rope);
    ticks(s,{},2,yaw);
    assert.ok(s.z<415&&s.speed>45);
    const before=[s.vx,s.vy,s.vz];
    assert.ok(R.release(s));
    assert.deepEqual([s.vx,s.vy,s.vz],before);
  }
  const s=R.create(world,{x:336.64,y:509,elevation:launchHeight,angle:yaw});
  const pick=side=>Anchors.pick(world,s,{yaw},{side,handHeight:R.HAND_HEIGHT,
    traverse:true,maxRange:R.MAX_REACH,idealRange:94,minLift:12,minRange:16});
  assert.ok(R.catchLine(s,pick(-1),yaw));
  ticks(s,{},.35,yaw);
  assert.ok(R.catchLine(s,pick(1),yaw));
  assert.equal(s.rope.side,1);
});
