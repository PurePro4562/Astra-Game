"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../swing-engine.js");
const empty=(...buildings)=>({isOpen:true,spawn:{x:0,y:0,angle:0},buildings});
const left={x:-43,y:128,z:36,side:-1},right={x:46,y:132,z:38,side:1};
const p=s=>[s.x,s.y,s.z];
const v=s=>[s.vx,s.vy,s.vz];
const dist=(s,r)=>Math.hypot(s.x-r.anchor.x,s.y+S.HAND_HEIGHT-r.anchor.y,s.z-r.anchor.z);
const run=(s,keys,n,yaw=0,hz=120)=>{for(let i=0;i<Math.round(n*hz);i++)S.step(s,keys,1/hz,yaw);};
function flying(){
  const s=S.create(empty(),{x:0,y:0,elevation:63,angle:Math.PI/2});
  s.vx=25;s.vy=-12;s.vz=43;
  return s;
}
test("left and right truly coexist and obey both taut constraints without catch speed gain",()=>{
  const s=flying(),before=p(s),arr=s.ropes;
  const speed0=Math.hypot(...v(s));
  assert.ok(S.catchLine(s,left,Math.PI/2));
  const speed1=s.speed,l=s.rope;
  assert.ok(S.catchLine(s,right,Math.PI/2));
  const r=s.rope;
  assert.notEqual(l,r);assert.equal(s.ropes,arr);
  assert.deepEqual(s.ropes.map(a=>a.side),[-1,1]);
  assert.deepEqual(p(s),before);assert.ok(speed1<=speed0+1e-8);assert.ok(s.speed<=speed1+1e-8);
  const lengths=s.ropes.map(q=>q.length);
  let dualTaut=0;
  for(let i=0;i<300;i++){
    S.step(s,{assist:false},1/120,Math.PI/2);
    assert.equal(s.ropes.length,2);
    for(const line of s.ropes)assert.ok(dist(s,line)-line.length<.102,"both sphere boundaries hold");
    if(s.ropes.every(rope=>rope.tense))dualTaut++;
  }
  assert.ok(dualTaut>10,"the physics actually saw two concurrent tensions");
  assert.deepEqual(s.ropes.map(q=>q.length),lengths);
  assert.ok(s.ropes.every(rope=>rope.age>2));
});
test("release one hand is an exact momentum-preserving change; newest view falls back",()=>{
  const s=flying();
  S.catchLine(s,left,Math.PI/2);const l=s.rope;
  S.catchLine(s,right,Math.PI/2);run(s,{assist:false},.65,Math.PI/2);
  const q=v(s);assert.ok(S.releaseHand(s,1));assert.deepEqual(v(s),q);
  assert.deepEqual(s.ropes,[l]);assert.equal(s.rope,l);assert.equal(s.mode,"swing");
  assert.equal(S.releaseHand(s,1),false);
  const pos=p(s);run(s,{forward:1,assist:false},.35,Math.PI/2);
  assert.ok(Math.hypot(...p(s).map((n,i)=>n-pos[i]))>2);assert.ok(s.rope);
  const q2=v(s);assert.ok(S.release(s));assert.deepEqual(v(s),q2);
  assert.deepEqual(s.ropes,[]);assert.equal(s.rope,null);
});
test("a same-side retarget replaces only its own hand and incompatible catches never alter the other",()=>{
  const s=flying();
  assert.ok(S.catchLine(s,left));const l=s.rope;
  assert.ok(S.catchLine(s,right));const r=s.rope;
  const last=v(s),serial=s._serial,oldP=p(s);
  assert.equal(S.catchLine(s,{...right,side:-1}),false);
  assert.equal(S.catchLine(s,{x:1000,y:1000,z:0,side:-1}),false);
  assert.deepEqual(s.ropes,[l,r]);assert.deepEqual(v(s),last);assert.equal(s._serial,serial);
  assert.ok(S.catchLine(s,{x:-59,y:137,z:21,side:-1}));
  assert.equal(s.ropes[0],r);assert.equal(s.rope.side,-1);assert.notEqual(s.rope,l);
  assert.deepEqual(p(s),oldP);assert.ok(s.speed<=Math.hypot(...last)+1e-7);
  const flat=S.create(empty(),{x:0,y:0,elevation:60});
  assert.ok(S.catchLine(flat,{x:-140,y:71,z:0,side:-1}));
  const existing=flat.rope;const vel=v(flat);
  assert.equal(S.catchLine(flat,{x:140,y:71,z:0,side:1}),false);
  assert.deepEqual(flat.ropes,[existing]);assert.deepEqual(v(flat),vel);
});
test("manual simultaneous reeling does not collapse the feasible intersection",()=>{
  const s=flying();
  assert.ok(S.catchLine(s,left));assert.ok(S.catchLine(s,right));
  const first=s.ropes.map(r=>r.length);
  for(let i=0;i<164;i++){
    S.step(s,{reelIn:1,assist:false},1/120,Math.PI/2);
    assert.equal(s.ropes.length,2);
    assert.ok(s.ropes[0].length+s.ropes[1].length+.001>=Math.hypot(left.x-right.x,left.y-right.y,left.z-right.z));
    assert.ok(s.ropes.every(r=>dist(s,r)-r.length<.103));
  }
  assert.ok(s.ropes.every((r,i)=>r.length<first[i]-15));
});
test("neutral keyboard/touch web is never a third line; recovery and all-release really clear",()=>{
  const s=flying();
  assert.ok(S.catchLine(s,{...left,side:0}));
  assert.equal(s.rope.side,0);
  assert.ok(S.catchLine(s,left));
  assert.deepEqual(s.ropes.map(r=>r.side),[-1]);
  assert.ok(S.catchLine(s,right));
  assert.equal(S.catchLine(s,{x:25,y:160,z:35,side:0}),false);
  assert.ok(S.recover(s,{x:0,y:0,z:0}));
  assert.equal(s.rope,null);assert.deepEqual(s.ropes,[]);
});
const wall={id:"Tower",x:30,y:-30,w:55,h:78,height:57};
test("direct W has a deliberate contact latch, grace, and Space detach with anti-regrab",()=>{
  const s=S.create(empty(wall),{x:wall.x-S.RADIUS,y:0,angle:0});
  assert.equal(S.canAutoClimb(s,0),true);
  run(s,{forward:1},.10);
  assert.equal(s.mode,"ground");
  run(s,{forward:1},.14);
  assert.equal(s.mode,"climb");assert.ok(s.y>0);assert.ok(s.climb._automatic);
  run(s,{},.09);
  assert.ok(s.climb);
  S.step(s,{forward:1,jump:1},1/60,0);
  assert.equal(s.climb,null);assert.ok(s.vx<-20&&s.vy>30);
  run(s,{forward:1},.15);assert.equal(s.climb,null);
});
test("no W auto-grab at a glancing approach, deliberate strafe or running sprint",()=>{
  for(const [input,yaw] of [[{forward:1},Math.PI/3],[{forward:1,right:1},0],[{forward:1,sprint:1},0]]){
    const s=S.create(empty(wall),{x:wall.x-S.RADIUS,y:0,angle:yaw});
    for(let i=0;i<60;i++){
      S.step(s,input,1/120,yaw);
      assert.equal(s.climb,null);
    }
  }
});
test("automatic W can climb, round a corner with A/D, and safely mantle; S cancels auto",()=>{
  const s=S.create(empty(wall),{x:wall.x-S.RADIUS,y:wall.y+3,elevation:30,angle:0});
  run(s,{forward:1},.55);
  assert.equal(s.mode,"climb");
  run(s,{left:1},1);
  assert.ok(s.climb&&s.climb.nz<-.95);
  run(s,{forward:1},1.72);
  assert.equal(s.mode,"ground");assert.ok(Math.abs(s.y-wall.height)<1e-5);
  const q=S.create(empty(wall),{x:wall.x-S.RADIUS,y:0,elevation:30,angle:0});
  run(q,{forward:1},.52);assert.ok(q.climb);
  run(q,{back:1},.03);assert.equal(q.climb,null);
});
