"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const World=require("../world3d.js"),Stream=require("../worldstream.js");
require("../runtime3d.js");
const View=globalThis.Midnight.Runtime3D;
test("authored Roofline roofs are taller than their source asset and keep landmark footprints",()=>{
  assert.equal(World.buildings.length,30);
  const theatre=World.buildings.find(x=>x.name==="West End Theater");
  assert.deepEqual([theatre.x,theatre.y,theatre.w,theatre.h,theatre.artHeight,theatre.height],[270,497,98,110,98,166]);
  assert.ok(World.buildings.every(b=>b.height-b.artHeight>=42));
});
test("generated lots retain seeded realistic archetypes and height on bounded revisits",()=>{
  const s=Stream.create(World),before=s.getChunk(-2,1);
  assert.ok(before.buildings.length);
  const expected=before.buildings.map(b=>[b.id,b.artVariant,b.artTurn,b.height]);
  for(let i=0;i<52;i++)s.getChunk(8+i,i-4);
  const after=s.getChunk(-2,1);
  assert.notEqual(before,after);
  assert.deepEqual(after.buildings.map(b=>[b.id,b.artVariant,b.artTurn,b.height]),expected);
  assert.ok(after.buildings.every(b=>b.artVariant>=0&&b.artVariant<6&&b.artTurn>=0&&b.artTurn<4&&b.height>=84));
  assert.ok(s.stats().cached<=s.maxCache);
});
test("first-person eyes remain with the actor during climbing and respond naturally to relative look",()=>{
  const c=View.camera(-Math.PI/2),planet={mode:"foot",player:{x:324,y:496,elevation:148,speed:0,angle:-Math.PI/2},swing:{grounded:false,climb:{nx:0,nz:-1}}};
  c.firstPerson=true;View.align(c,planet.player,0);
  for(let n=0;n<120;n++)View.update(c,planet,World,n/120,1/120,16/9);
  assert.equal(c.x,324);assert.equal(c.z,496);
  assert.ok(Math.abs(c.y-155.55)<1e-6);
  const y=c.yaw,p=c.pitch;
  View.mouseLook(c,40,-25,1);
  assert.ok(c.yaw>y&&c.pitch<p);
  View.update(c,planet,World,1,1/60,16/9);
  assert.ok(c.ty>c.y&&c.fov>1.1);
});

test("Roofline look directions survive tether, handoff, climb, landing and view switches",()=>{
  const pi=Math.PI,state={mode:"foot",player:{x:414,y:485,elevation:166,speed:0,angle:-pi/2},
    swing:{grounded:true,vx:0,vz:0,vy:0,ropes:[]}},c=View.camera(-pi/2);
  c.firstPerson=true;View.align(c,state.player,0);
  View.mouseLook(c,71,-32,0);
  const yaw=c.yaw,pitch=c.pitch;
  const frames=(n=60)=>{
    for(let i=0;i<n;i++){
      View.update(c,state,World,10+i/60,1/60,16/9);
      assert.equal(c.yaw,yaw);assert.equal(c.pitch,pitch);
      assert.ok([c.x,c.y,c.z,c.tx,c.ty,c.tz,c.fov].every(Number.isFinite));
      assert.ok(Math.abs(Math.atan2(c.tz-c.z,c.tx-c.x)-yaw)<1e-6);
      assert.ok(Math.abs(-Math.atan2(c.ty-c.y,Math.hypot(c.tx-c.x,c.tz-c.z))-pitch)<1e-6);
    }
  };
  frames();
  state.swing.grounded=false;
  state.swing.vx=40;state.swing.vz=-58;state.swing.vy=-12;
  state.swing.ropes=[{side:-1},{side:1}];
  state.player.angle=pi/2;frames();
  state.swing.ropes.shift();
  c.firstPerson=false;frames();
  state.swing.ropes.length=0;
  state.swing.climb={nx:1,nz:0,mantle:.5};
  c.firstPerson=true;frames();
  state.swing.climb=null;state.swing.grounded=true;
  state.player.x=336;state.player.y=509;state.player.elevation=166;frames();
  View.mouseLook(c,17,25,20);
  assert.ok(c.yaw>yaw&&c.pitch>pitch,"still manually steerable");
});
