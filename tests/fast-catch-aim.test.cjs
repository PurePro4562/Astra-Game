"use strict";
const test=require("node:test"),a=require("node:assert/strict");
const A=require("../swing-anchors"),R=require("../swing-engine"),S=require("../worldstream"),Core=require("../world3d");
function eye(p,yaw=0,pitch=0){
  const y=p.y+7.55,cp=Math.cos(pitch);
  return {x:p.x,y,z:p.z,tx:p.x+Math.cos(yaw)*cp,ty:y-Math.sin(pitch),tz:p.z+Math.sin(yaw)*cp,
    yaw,pitch,firstPerson:true,fov:1.15};
}
const fast={x:0,y:24,z:0,vx:118,vy:9,vz:0,grounded:false};
const stone={id:"stone",x:84,y:16,w:38,h:42,height:95};
const opts=(p,extra={})=>({motion:p,liveAim:true,handHeight:5.4,stepSeconds:1/60,urgent:true,...extra});
function hitbox(q,b){const e=.002;return q.y>=-e&&q.y<=b.height+e&&q.x>=b.x-e&&q.x<=b.x+b.w+e&&q.z>=b.y-e&&q.z<=b.y+b.h+e&&
 [q.x-b.x,q.x-b.x-b.w,q.z-b.y,q.z-b.y-b.h,q.y-b.height].some(n=>Math.abs(n)<e);}
test("new press catches where the mouse aims now, not previous render vectors",()=>{
  const w={buildings:[{...stone,y:-14,h:28}]};
  const aimed=eye(fast,0,-.2),stale={...aimed,x:fast.x-12,tx:fast.x-12,ty:fast.y+8,tz:fast.z+1};
  a.equal(A.queryAim(w,fast,stale,{...opts(fast),liveAim:false,travelAssist:false}).reason,"sky");
  const q=A.queryAim(w,fast,stale,opts(fast));
  a.equal(q.reason,"direct");a.ok(hitbox(q.point,w.buildings[0]));a.equal(q.point.z,0);a.ok(q.point.y>42);
});
test("high speed view lead catches a real facade beyond the tiny old near-miss cone",()=>{
  const world={buildings:[stone]};
  const c=eye(fast);
  a.equal(A.queryAim(world,fast,c,opts(fast,{travelAssist:false})).reason,"sky");
  const q=A.queryAim(world,fast,c,opts(fast));
  a.equal(q.reason,"travel");a.ok(q.point.predictive&&hitbox(q.point,stone));
  a.ok(q.point.x<230&&Math.abs(q.point.sx)<.36);
  const calm={...fast,vx:17};
  a.equal(A.queryAim(world,calm,c,opts(calm)).reason,"sky");
});
test("a genuine direct upper-wall ray always beats a predictive candidate",()=>{
  const world={buildings:[stone,{id:"other",x:88,y:-24,w:38,h:19,height:110}]};
  const q=A.queryAim(world,fast,eye(fast,.32,-.22),opts(fast));
  a.equal(q.reason,"direct");a.equal(q.point.x,84);a.equal(q.point.sx,0);a.equal(q.point.predictive,false);
});
test("empty sky, a rearward travel direction, a too-distant face, and an occluding low wall do not acquire",()=>{
  const c=eye(fast);
  a.equal(A.queryAim({buildings:[]},fast,c,opts(fast)).point,null);
  const away={...fast,vx:-118};
  a.equal(A.queryAim({buildings:[stone]},away,c,opts(away)).point,null);
  a.equal(A.queryAim({buildings:[{...stone,x:246}]},fast,c,opts(fast)).point,null);
  const blocker={id:"lower",x:28,y:-14,w:27,h:28,height:30};
  a.equal(A.queryAim({buildings:[blocker,stone]},fast,eye(fast,0,.16),opts(fast)).point,null);
  // If the near face offers a valid higher point, it cannot skip to stone.
  a.equal(A.queryAim({buildings:[{...blocker,height:37.9},stone]},fast,c,opts(fast)).point.buildingId,"lower");
});
test("live generated portal uses the same visible predictive hand check and passive release",()=>{
  const stream=S.create(Core);
  stream.update(930,462);
  const p={x:930,y:33,z:462,vx:118,vy:4,vz:0,grounded:false};
  const state=R.create(stream.world,{x:p.x,y:p.z,elevation:p.y,angle:0});
  state.grounded=false;state.vx=p.vx;state.vy=p.vy;
  const options=opts(p,{side:1,eligible:q=>R.canCatchLine(state,q,1),catchPlan:q=>R.catchPlan(state,q,1)});
  a.equal(A.queryAim(stream.world,p,eye(p),{...options,travelAssist:false}).reason,"sky");
  const q=A.queryAim(stream.world,p,eye(p),options);
  a.equal(q.reason,"travel");
  const b=stream.world.buildings.find(b=>b.id===q.point.buildingId);
  a.ok(b?.generated&&hitbox(q.point,b));
  a.ok(R.catchLine(state,q.point,0));
  a.ok(Math.hypot(state.vx,state.vy,state.vz)<=Math.hypot(p.vx,p.vy,p.vz)+.00001);
  const speed=[state.vx,state.vy,state.vz];
  a.ok(R.releaseHand(state,1));a.deepEqual([state.vx,state.vy,state.vz],speed);
});
