const test=require("node:test"),assert=require("node:assert/strict");
const A=require("../swing-anchors"),Engine=require("../swing-engine");
const Core=require("../world3d"),Stream=require("../worldstream");
const box=(name,x,z,w,d,height)=>({id:name,name,x,y:z,w,h:d,height});
const camera=(x,y,z,tx,ty,tz)=>({x,y,z,tx,ty,tz,fov:1,aspect:1.6});
const p={x:0,y:0,z:0};
const opts={allowAssist:false};
function close(a,b){assert.ok(Math.abs(a-b)<1e-5,`expected ${a} near ${b}`);}
function aimed(hit,x,y,z){assert.equal(hit.status,"available");close(hit.point.x,x);close(hit.point.y,y);close(hit.point.z,z);close(hit.point.sx,0);close(hit.point.sy,0);}
test("exact arbitrary near-window and other mid-facade pixels are different static anchors",()=>{
 const world={buildings:[box("Facade",-20,80,80,20,70)]};
 const a=camera(0,12,0,17.3,24.85,80);
 const b=camera(0,12,0,-12.6,50.1,80);
 const h=A.queryAim(world,p,a,opts);
 aimed(h,17.3,24.85,80);assert.equal(h.point.surface,"facade");assert.equal(h.point.assisted,false);
 aimed(A.queryAim(world,p,b,opts),-12.6,50.1,80);
 assert.deepEqual(A.pick(world,p,a,opts),h.point);
});
test("visible near-edge roof point is kept exactly on top",()=>{
 const world={buildings:[box("Roof",-20,80,80,20,70)]};
 const q=A.queryAim(world,{x:0,y:65,z:20},camera(0,120,20,9.2,70,80.001),{...opts,handHeight:0,minLift:1});
 aimed(q,9.2,70,80.001);assert.equal(q.point.surface,"roof");
});
test("too-low first face and out-of-range first face cannot be skipped",()=>{
 const world={buildings:[box("Low",-16,32,32,14,42),box("Tall",-20,80,42,30,110)]};
 const a=A.queryAim(world,{x:0,y:30,z:0},camera(0,40,0,0,35,32),{minLift:12});
 assert.deepEqual([a.status,a.reason,a.hit,a.point],["blocked","below-hand","Low",null]);
 const b=A.queryAim({buildings:[box("Far",-15,168,30,18,110)]},p,camera(0,11,0,0,43,168),{maxRange:90});
 assert.deepEqual([b.status,b.reason,b.hit,b.point],["blocked","range","Far",null]);
});
test("visible to the offset camera but occluded from the shoulder is blocked",()=>{
 const world={buildings:[box("Obstacle",4,31,10,24,42),box("Target",-20,100,70,25,80)]};
 const h=A.queryAim(world,p,camera(25,20,-5,20,30,100));
 assert.deepEqual([h.status,h.reason,h.hit,h.point],["blocked","occluded","Target",null]);
});
test("empty sky offers nothing; near-corner ray gets only narrow assist",()=>{
 const world={buildings:[box("Corner",2,55,36,35,90)]};
 const a=A.queryAim(world,p,camera(0,24,0,0,83,8));
 assert.deepEqual([a.status,a.reason,a.point],["miss","sky",null]);
 const b=A.queryAim(world,p,camera(0,24,0,0,24,65),{side:-1});
 assert.equal(b.reason,"nearby");assert.ok(b.point.assisted);
 close(b.point.z,55);assert.ok(b.point.x>=2&&b.point.x<6);
 assert.equal(A.queryAim(world,p,camera(0,24,0,0,24,65),opts).point,null);
});
test("second hand chooses a nearby distinct first-hit point and releases independently",()=>{
 const world={spawn:{x:0,y:0},buildings:[box("Facade",-50,80,100,28,70)],isOpen:true};
 const s=Engine.create(world,{x:0,y:0,elevation:0,angle:Math.PI/2});
 const view=camera(0,25,0,0,30,80);
 const a=A.queryAim(world,s,view,{side:-1}).point;
 const b=A.queryAim(world,s,view,{side:1,avoid:[a]}).point;
 assert.ok(a&&b&&b.assisted);assert.equal(a.z,80);close(b.z,80);
 assert.ok(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)>=4.25);
 assert.ok(Engine.catchLine(s,a,Math.PI/2)&&Engine.catchLine(s,b,Math.PI/2));
 assert.deepEqual(s.ropes.map(r=>r.side),[-1,1]);
 assert.ok(Engine.releaseHand(s,1));assert.deepEqual(s.ropes.map(r=>r.side),[-1]);
 assert.ok(Engine.releaseHand(s,-1));assert.equal(s.ropes.length,0);
});
test("same collider query targets exact mid-face of a generated city lot",()=>{
 const stream=Stream.create(Core,{seed:"aim-test"});stream.update(Core.width+145,305);
 let point,example;
 const generated=stream.world.buildings.filter(b=>b.generated&&b.x>Core.width);
 assert.ok(generated.length>0);
 for(const b of generated){
   const x=b.x+b.w*.371,y=31.75,z=b.y;
   const aim=A.queryAim(stream.world,{x,y:0,z:z-27},camera(x,19,z-27,x,y,z),opts);
   if(aim.point?.buildingId===b.id){point=aim;example={x,y,z};break;}
 }
 assert.ok(point&&example,"at least one real streamed façade is visibly reachable");
 aimed(point,example.x,example.y,example.z);
});
