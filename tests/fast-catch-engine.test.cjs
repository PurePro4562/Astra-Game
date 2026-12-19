"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../swing-engine.js");
const Core=require("../world3d.js");
const W={isOpen:true,spawn:{x:0,y:0,angle:0},buildings:[]};
const pos=s=>[s.x,s.y,s.z],vel=s=>[s.vx,s.vy,s.vz];
const approach=(x,y,z,side=0)=>({x,y,z,side});
const close=(n,m,t=1e-6)=>assert.ok(Math.abs(n-m)<t,n+" vs "+m);
function air(vx=125,vy=5,vz=0){
  const s=R.create(W,{x:0,y:0,elevation:93,angle:0});
  s.vx=vx;s.vy=vy;s.vz=vz;return s;
}

test("fast release and regrapple chain inherits all current momentum toward real in-range targets",()=>{
  const s=air(128,-5,12);
  for(let i=0;i<10;i++){
    const before=vel(s),position=pos(s),speed=Math.hypot(...before);
    const p={x:s.x+98,y:s.y+44,z:s.z+12,side:i%2?1:-1};
    const plan=R.catchPlan(s,p,p.side);
    assert.ok(plan.ok&&plan.approach>.73&&plan.retention>.999999);
    assert.ok(R.canCatchLine(s,p,p.side)&&R.catchLine(s,p,0));
    assert.deepEqual(pos(s),position);
    assert.deepEqual(vel(s),before);
    close(s.rope.length,plan.length);
    for(let n=0;n<6;n++)R.step(s,{assist:false},1/120,0);
    assert.ok(s.speed<=speed+3,"no artificial boost over ballistic gravity/drag");
    const moved=vel(s);
    assert.ok(R.releaseHand(s,p.side));
    assert.deepEqual(vel(s),moved);
    assert.ok(s.speed>115&&s.ropes.length===0);
  }
});
test("prediction and candidate plan are pure; hard reach uses current shoulder, not future position",()=>{
  const s=air(137,12,-14),before=JSON.stringify(s);
  const projected=R.trajectory(s,8);
  assert.equal(projected.horizon,.18);
  assert.deepEqual(projected.from,{x:s.x,y:s.y+R.HAND_HEIGHT,z:s.z});
  assert.ok(projected.to.x>projected.from.x+24&&projected.to.z<projected.from.z);
  assert.deepEqual(projected.velocity,{x:137,y:12,z:-14});
  const outside={x:230,y:s.y+R.HAND_HEIGHT+6,z:18,side:-1,predictive:true,levelAssist:true};
  assert.equal(R.canAttach(s,outside),false);
  assert.equal(R.catchPlan(s,outside).reason,"range");
  assert.equal(R.canCatchLine(s,outside),false);
  assert.equal(R.catchLine(s,outside),false);
  assert.equal(JSON.stringify(s),before);
});
test("availability rejects exactly the same occupied, opposing, and strained dual targets as the catch",()=>{
  const s=air(),p=approach(102,155,26,-1);
  assert.ok(R.catchLine(s,p,0));const left=s.rope,n=s._serial;
  assert.ok(R.canAttach(s,p));
  assert.equal(R.catchPlan(s,p,-1).reason,"same-anchor");
  assert.equal(R.catchPlan(s,p,1).reason,"occupied");
  assert.equal(R.canCatchLine(s,p,1),false);
  assert.equal(R.catchLine(s,{...p,side:1},0),false);
  assert.equal(s._serial,n);assert.equal(s.rope,left);
  const mate=approach(105,160,-37,1),ready=R.catchPlan(s,mate,1);
  assert.ok(ready.ok&&R.catchLine(s,mate,0));
  close(s.speed,ready.projectedSpeed);
  const newest=s.rope;
  const retarget=approach(101,160,43,-1);
  assert.ok(R.canCatchLine(s,retarget,-1)&&R.catchLine(s,retarget,0));
  assert.equal(s.ropes[0],newest);
  assert.equal(s.rope.side,-1);
  const v=vel(s);assert.ok(R.releaseHand(s,-1));assert.deepEqual(vel(s),v);assert.equal(s.rope,newest);
  s.rope.length-=3;
  assert.equal(R.catchPlan(s,retarget,-1).reason,"mate-strain");
  assert.equal(R.catchLine(s,retarget,0),false);assert.equal(s.rope,newest);
  const opposed=air(125,0,0);
  assert.ok(R.catchLine(opposed,approach(-150,104,0,-1),0));
  assert.equal(R.catchPlan(opposed,approach(150,104,0,1)).reason,"dual-conflict");
  assert.equal(opposed.ropes.length,1);
});
test("a braking catch only removes radial energy, and a fast street brush does not trigger launch boost",()=>{
  const s=air(126,5,12),before=Math.hypot(...vel(s));
  const back=approach(-90,140,35,-1),plan=R.catchPlan(s,back);
  assert.ok(plan.ok&&plan.approach<0&&plan.retention<.85);
  assert.ok(R.catchLine(s,back,Math.PI));
  close(s.speed,plan.projectedSpeed);assert.ok(s.speed<=before);
  const street=R.create(W,{});street.vx=121;
  const p=approach(110,94,-18,1),ground=R.catchPlan(street,p);
  assert.ok(!ground.groundLaunch);
  assert.ok(R.catchLine(street,p,0));assert.deepEqual(vel(street),[121,0,0]);assert.equal(street.y,0);
});
test("only vetted fast forward level cues may attach to a real accessible facade above the shoulder",()=>{
  const b=Core.buildings.find(q=>q.name==="Idle Hour Arcade");
  const x=b.x+b.w*.5,z=b.y+b.h+46,y=b.height-35;
  function athlete(speed=-110){
    const s=R.create(Core,{x,y:z,elevation:y,angle:-Math.PI/2});
    s.vz=speed;return s;
  }
  const s=athlete();
  const low={x,y:y+R.HAND_HEIGHT+2.1,z:b.y+b.h,side:-1,buildingId:b.name,surface:"facade"};
  assert.equal(R.catchPlan(s,low).reason,"below-hand");
  assert.equal(R.catchPlan(s,{...low,assisted:true}).reason,"below-hand");
  const a={...low,predictive:true,levelAssist:true};
  const plan=R.catchPlan(s,a);
  assert.ok(plan.ok&&plan.levelAssist&&plan.length<R.MAX_REACH&&plan.retention>.999999);
  for(const p of [{...a,surface:"roof"},{...a,buildingId:"not real"},{...a,z:a.z-12},
                 {...a,y:y+R.HAND_HEIGHT+1.2},{...a,z:a.z-300}]){
    assert.equal(R.canCatchLine(s,p),false);
  }
  assert.equal(R.canCatchLine(athlete(-45),a),false);
  assert.equal(R.canCatchLine(athlete(115),a),false);
  const v=vel(s),p=pos(s);
  assert.ok(R.catchLine(s,a,-Math.PI/2));assert.deepEqual(vel(s),v);assert.deepEqual(pos(s),p);
  close(s.rope.anchor.y,a.y);
});
