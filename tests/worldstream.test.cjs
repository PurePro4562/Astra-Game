"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const Stream=require("../worldstream.js");
const Core=require("../world3d.js");
const Classic=require("../world.js");
const Drive=require("../engine.js");
const Foot=require("../engine3d.js");

function drive(state,keys,seconds){for(let i=0;i<60*seconds;i++)Drive.step(state,keys,1/60);}
function walk(state,keys,seconds,yaw){for(let i=0;i<60*seconds;i++)Foot.step(state,keys,1/60,yaw);}
const sourceBuildings=JSON.stringify(Core.buildings),sourceRoads=JSON.stringify(Core.roads);
const roadIsAt=(r,x,y)=>r.x1===r.x2 ? Math.abs(r.x1-x)<1e-7&&y>=Math.min(r.y1,r.y2)&&y<=Math.max(r.y1,r.y2) :
  r.y1===r.y2&&Math.abs(r.y1-y)<1e-7&&x>=Math.min(r.x1,r.x2)&&x<=Math.max(r.x1,r.x2);
function onRoad(x,y,w){return w.roads.some(r=>roadIsAt(r,x,y));}
function inSolid(x,y,w,r=0) {
  return w.buildings.some(b=>x>b.x-r&&x<b.x+b.w+r&&y>b.y-r&&y<b.y+b.h+r);
}
test("world projection is opt-in and permanently retains exact Manhattan anchors and source arrays",()=>{
  const stream=Stream.create(Core),w=stream.world;
  assert.equal(w.width,Core.width);assert.equal(w.height,Core.height);
  assert.equal(w.waterline,Core.waterline);assert.equal(w.pois,Core.pois);assert.equal(w.spawn,Core.spawn);
  assert.equal(w.plaza,Core.plaza);assert.equal(w.isOpen,true);assert.equal(w.stream,stream);
  const roads=w.roads, buildings=w.buildings;
  const spawn=Core.spawn, rev=stream.revision;
  assert.equal(stream.update(spawn.x+1,spawn.y+1),false);assert.equal(stream.revision,rev);
  assert.ok(stream.update(-1300,-1300));
  assert.equal(w.buildings,buildings);assert.equal(w.roads,roads);
  assert.deepEqual(roads.slice(0,Core.roads.length),Core.roads);
  assert.deepEqual(buildings.slice(0,Core.buildings.length),Core.buildings);
  assert.equal(JSON.stringify(Core.buildings),sourceBuildings);assert.equal(JSON.stringify(Core.roads),sourceRoads);
  assert.equal(Core.isOpen,undefined);assert.equal(Classic.isOpen,undefined);
});

test("each authored exterior gate joins the generated road at the exact original centerline",()=>{
  const stream=Stream.create(Core);
  const xys=[
    ...[142,414,760].flatMap(x=>[[x,-5,x,12],[x,Core.height+5,x,776]]),
    ...[120,283,462,640].flatMap(y=>[[-5,y,12,y],[Core.width+5,y,908,y]])
  ];
  const carR=10;
  for(const [x,y,innerX,innerY] of xys){
    assert.ok(onRoad(innerX,innerY,Core),"authored road endpoint");
    const c=stream.chunkAt(x,y);
    assert.ok(c&&!c.isCore&&c.roads.some(r=>roadIsAt(r,x,y)&&roadIsAt(r,innerX,innerY)),"seam road "+x+","+y);
    assert.equal(inSolid(x,y,c,carR),false,"no building across street seam "+x+","+y);
  }
  const nw=stream.chunkAt(-4,-4);
  const east=stream.getChunk(nw.ix+1,nw.iy),south=stream.getChunk(nw.ix,nw.iy+1);
  const horizontal=nw.roads.find(r=>r.y1===r.y2),vertical=nw.roads.find(r=>r.x1===r.x2);
  assert.ok(east.roads.some(r=>r.y1===horizontal.y1&&r.width===horizontal.width&&r.x1===horizontal.x2));
  assert.ok(south.roads.some(r=>r.x1===vertical.x1&&r.width===vertical.width&&r.y1===vertical.y2));
});

test("revisits regenerate the same identities after eviction; active geometry and cache stay bounded",()=>{
  const w=Stream.create(Core,{seed:"test",radius:2,maxCache:25});
  const c=w.chunkAt(-300,-300), before=JSON.stringify(c);
  assert.ok(Object.isFrozen(c)&&Object.isFrozen(c.buildings));
  for(let i=1;i<=55;i++){
    const x=Core.width+i*340, y=-i*211;
    assert.ok(w.update(x,y));
    assert.ok(w.stats().active<=25 && w.stats().cached<=25);
    assert.ok(w.stats().roads<=Core.roads.length+4*25);
    assert.ok(w.stats().buildings<=Core.buildings.length+9*25);
    for(const tile of w.activeChunks())for(const b of tile.buildings){
      assert.ok(b.x>=tile.x && b.y>=tile.y && b.x+b.w<=tile.x+tile.width && b.y+b.h<=tile.y+tile.height);
      assert.ok(b.id.startsWith(tile.id));
    }
  }
  const c2=w.chunkAt(c.x+10,c.y+10);
  assert.equal(JSON.stringify(c2),before);assert.notEqual(c,c2);
  const c3=Stream.create(Core,{seed:"different"}).chunkAt(-300,-300);
  assert.notEqual(JSON.stringify(c3.buildings),JSON.stringify(c2.buildings));
  assert.equal(w.chunkAt(NaN,0),null);assert.equal(w.update(Infinity,0),false);
  assert.equal(w.update(1e100,0),false);
});

test("on-foot travel crosses the original north boundary and returns across it without teleporting",()=>{
  const stream=Stream.create(Core),g=Foot.create(stream.world);
  const start=Foot.focus(g);
  assert.ok(start.y>500);
  walk(g,{forward:1,sprint:true},27,-Math.PI/2);
  assert.ok(g.player.y<-150,"north edge remains walkable");
  assert.equal(inSolid(g.player.x,g.player.y,stream.world,2.9),false);
  assert.ok(stream.stats().focus.iy<0);
  walk(g,{forward:1,sprint:true},27,Math.PI/2);
  assert.ok(g.player.y>480 && g.player.y<Core.height,"returned to authored city");
  assert.equal(g.drive.phase,"pickup");
});

test("stock vehicle crosses the original core and two chunk seams with no damage; parked-car recovery loads its own cell",()=>{
  const stream=Stream.create(Core),g=Drive.create(stream.world);
  drive(g,{throttle:1},12);
  assert.ok(g.car.y<-550&&g.car.onRoad,"crosses multiple seamless generated lanes");
  assert.equal(g.damage,0);assert.ok(stream.stats().focus.iy<=-3);
  drive(g,{handbrake:true},2);
  const parked=g.car.y;
  stream.update(5500,6000);  // Model explorer leaving the parked coupe behind.
  assert.match(Drive.recover(g),/nearby street/);
  assert.ok(Math.abs(g.car.y-parked)<2 && Math.abs(g.car.x-414)<1.01);
  assert.ok(g.car.y<0 && g.car.onRoad);
  assert.ok(stream.stats().focus.iy<0);assert.equal(g.phase,"pickup");
});

test("the east boundary and streamed collision work, while legacy quay boundaries still block",()=>{
  const stream=Stream.create(Core),g=Foot.create(stream.world);
  Object.assign(g.player,{x:899,y:462,angle:0});
  walk(g,{forward:1,sprint:true},6,0);
  assert.ok(g.player.x>1030);
  const wall=stream.activeChunks().flatMap(c=>c.buildings).find(b=>b.x>Core.width&&b.w>40);
  assert.ok(wall,"expected field collision fixture");
  Object.assign(g.player,{x:wall.x-9,y:wall.y+wall.h/2,vx:0,vy:0});
  walk(g,{forward:1,sprint:true},1,0);
  assert.ok(g.player.x<=wall.x-Foot.PLAYER_RADIUS+1e-6);
  const legacy=Drive.create(Classic);
  legacy.car.x=Classic.waterline-12;legacy.car.y=580;legacy.car.angle=0;
  drive(legacy,{throttle:1},3);
  assert.ok(legacy.car.x<=Classic.waterline-10+1e-7);
});


test("an actual drive can park outside the core, exit, and re-board without an origin shift",()=>{
  const stream=Stream.create(Core),g=Foot.create(stream.world);
  assert.equal(stream.world.isOpen,true);
  assert.match(Foot.interact(g),/ready/);
  walk(g,{throttle:1},9,0);
  assert.ok(g.mode==="car" && g.drive.car.y<-230 && g.drive.car.onRoad);
  walk(g,{handbrake:true},2,0);
  const x=g.drive.car.x,y=g.drive.car.y,damage=g.drive.damage;
  assert.match(Foot.interact(g),/On foot/);
  assert.ok(g.player.y<0&&Math.hypot(g.player.x-x,g.player.y-y)<17);
  assert.ok(!inSolid(g.player.x,g.player.y,stream.world,2.8));
  assert.match(Foot.interact(g),/ready/);
  assert.equal(g.mode,"car");
  assert.deepEqual([g.drive.car.x,g.drive.car.y,g.drive.damage],[x,y,damage]);
});
