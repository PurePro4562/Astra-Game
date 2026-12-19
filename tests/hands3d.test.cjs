'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const h=require('../hands3d.js');

const view={width:1280,height:720};
const cam={firstPerson:true,x:10,y:30,z:60,tx:10,ty:30,tz:70,fov:.93,yaw:0,pitch:0};
function game(extra={},rope=null){return {mode:'foot',player:{x:10,y:60},swing:{grounded:true,time:2,rope,...extra}};}
function ref(side){return {side,age:.25,anchor:{x:13,y:75,z:125}};}
function center(a,b){return a.map((x,i)=>(x+b[i])*.5);}
function delta(a,b){return a.map((x,i)=>x-b[i]);}
function dot(a,b){return a.reduce((s,x,i)=>s+x*b[i],0);}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}

test('first-person sleeves and articulated hands are finite, connected to camera and clipped safely',()=>{
  const hands=h.build(game(),cam,1.5,view),stride=h.vertexStride;
  assert(stride===10 && hands instanceof Float32Array && hands.length%30===0);
  assert(hands.length/30>800&&hands.length/30<2150);
  const box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=0;i<hands.length;i+=stride){
    const x=[...hands.slice(i,i+stride)];
    assert(x.every(Number.isFinite));
    assert(x[2]>.45&&x[2]<3);
    assert(Math.abs(Math.hypot(...x.slice(3,6))-1)<.001);
    assert(x.slice(6).every(n=>n>=0&&n<=1));
    for(let k=0;k<3;k++){box[k]=Math.min(box[k],x[k]);box[3+k]=Math.max(box[3+k],x[k]);}
  }
  assert(box[0]<-.45&&box[3]>.45&&box[1]<-.7&&box[4]<0);
  assert.equal(h.build(game(),{...cam,firstPerson:false},1.5,view).length,0);
  assert.equal(h.build({...game(),mode:'car'},cam,1.5,view).length,0);
});

test('web inputs pose the real side; explicit dual state raises both',()=>{
  const l=h.viewPose(game({},ref(-1)),cam,1.5,view).hands;
  const r=h.viewPose(game({},ref(1)),cam,1.5,view).hands;
  const both=h.viewPose(game({},ref(2)),cam,1.5,view).hands;
  assert.deepEqual(l.map(q=>q.stance),['web','brace']);
  assert.deepEqual(r.map(q=>q.stance),['brace','web']);
  assert.deepEqual(both.map(q=>q.stance),['web','web']);
  assert(l[0].emitter[1]-l[1].emitter[1]>.11);
  assert(r[1].emitter[1]-r[0].emitter[1]>.11);
  assert(l[0].curl<l[1].curl&&r[1].curl<r[0].curl);
});
test('climbing alternates and the normalized mantle state plants two separate hands',()=>{
  const climbing=a=>h.viewPose(game({mode:'climb',climb:{id:'wall',age:a,nx:-1,nz:0,mantle:null}}),cam,a,view);
  const a=climbing(Math.PI/9.8).hands,b=climbing(3*Math.PI/9.8).hands;
  assert(a[0].wrist[1]>a[1].wrist[1]+.2);
  assert(b[1].wrist[1]>b[0].wrist[1]+.2);
  const m=h.viewPose(game({mode:'climb',climb:{id:'wall',nx:-1,nz:0,mantle:.43}}),cam,.43,view).hands;
  assert.deepEqual(m.map(i=>i.stance),['mantle','mantle']);
  assert(m[0].wrist[0]<0&&m[1].wrist[0]>0&&Math.abs(m[0].wrist[1]-m[1].wrist[1])<.001);
});
test('world emitters use the same eye-target basis as the view model',()=>{
  const s=game({},ref(-1)), a=h.viewPose(s,cam,2,view).hands;
  const p=h.handPoints(s,cam,2,view);
  // Looking +Z: screen-right is world -X.
  for(const [i,key] of ['left','right'].entries()){
    const t=a[i].emitter, q=p[key];
    assert(Math.abs(q.x-(cam.x-t[0]))<1e-6);
    assert(Math.abs(q.y-(cam.y+t[1]))<1e-6);
    assert(Math.abs(q.z-(cam.z+t[2]))<1e-6);
  }
  assert.equal(h.handPoints(s,{...cam,firstPerson:false},2,view),null);
});

test('the WebGL view pass restores the previous depth, array, program and blend state',()=>{
  const enabled=new Set(['BLEND','CULL_FACE']);
  const settings={CURRENT_PROGRAM:'weather',ARRAY_BUFFER_BINDING:'worldBuffer',VAO:'atmosphere',DEPTH_FUNC:'worldFunc',DEPTH_WRITEMASK:false,DEPTH_RANGE:[.1,.9]};
  const calls=[];
  const gl={
    getParameter(key){return settings[key];},isEnabled(x){return enabled.has(x);},
    createShader(){return {};},shaderSource(){},compileShader(){},getShaderParameter(){return true;},deleteShader(){},
    createProgram(){return 'hands';},attachShader(){},bindAttribLocation(){},linkProgram(){},getProgramParameter(){return true;},getUniformLocation(){return 'project';},
    createVertexArray(){return 'handsVao';},bindVertexArray(a){settings.VAO=a;},deleteVertexArray(){},
    createBuffer(){return 'handsBuffer';},bindBuffer(t,b){settings.ARRAY_BUFFER_BINDING=b;},bufferData(){},
    enableVertexAttribArray(){},vertexAttribPointer(){},useProgram(p){settings.CURRENT_PROGRAM=p;},
    bufferSubData(t,o,v){assert(v.length%30===0);},uniform2f(){},
    enable(x){enabled.add(x);},disable(x){enabled.delete(x);},
    depthMask(x){settings.DEPTH_WRITEMASK=x;},depthRange(a,b){settings.DEPTH_RANGE=[a,b];},depthFunc(x){settings.DEPTH_FUNC=x;},
    drawArrays(mode,offset,count){assert(count>1000);calls.push([mode,offset,count]);}
  };
  for(const x of ['VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER','CURRENT_PROGRAM','ARRAY_BUFFER_BINDING','DEPTH_FUNC','DEPTH_WRITEMASK','DEPTH_RANGE','DEPTH_TEST','BLEND','CULL_FACE','LEQUAL','TRIANGLES','DYNAMIC_DRAW','FLOAT'])gl[x]=x;
  gl.VERTEX_ARRAY_BINDING='VAO';
  const expected=JSON.stringify(settings), renderer=h.create(gl);
  assert.equal(JSON.stringify(settings),expected);
  assert(renderer.draw(game({},ref(2)),cam,2,view));
  assert.equal(calls.length,1);
  assert.equal(JSON.stringify(settings),expected);
  assert.deepEqual([...enabled].sort(),['BLEND','CULL_FACE']);
});


test("actual simultaneous rope array raises both hands and releases one with an independent follow-through",()=>{
  const left=ref(-1),right={...ref(1),anchor:{x:-40,y:77,z:130},serial:10};
  const g=game({ropes:[right,left]},right);
  const both=h.viewPose(g,cam,3,view).hands;
  assert.deepEqual(both.map(i=>i.stance),["web","web"]);
  g.swing.ropes=[right];
  const single=h.viewPose(g,cam,3+1/60,view).hands;
  const target=h.viewPose(game({ropes:[right]},right),cam,3+1/60,view).hands;
  assert.deepEqual(single.map(i=>i.stance),["brace","web"]);
  assert(single[0].wrist[1]<both[0].wrist[1] && single[0].wrist[1]>target[0].wrist[1]+.055);
  assert(Math.abs(single[1].wrist[1]-both[1].wrist[1])<.03);
  for(let i=2;i<=28;i++)h.viewPose(g,cam,3+i/60,view);
  const final=h.viewPose(g,cam,3+29/60,view).hands;
  const atRest=h.viewPose(game({ropes:[right]},right),cam,3+29/60,view).hands;
  assert(Math.abs(final[0].wrist[1]-atRest[0].wrist[1])<.025);
});
test("entering the mantle does not teleport either wrist",()=>{
  const g=game({mode:"climb",climb:{id:"wall",nx:1,nz:0,age:.22,mantle:null}});
  const pull=h.viewPose(g,cam,8,view).hands;
  g.swing.climb.mantle=.21;
  const blend=h.viewPose(g,cam,8+1/60,view).hands;
  const target=h.viewPose(game({mode:"climb",climb:{...g.swing.climb}}),cam,8+1/60,view).hands;
  for(let i=0;i<2;i++){
    assert.equal(blend[i].stance,"mantle");
    const distance=(a,b)=>Math.hypot(...a.map((n,k)=>n-b[k]));
    assert(distance(blend[i].wrist,pull[i].wrist)<distance(target[i].wrist,pull[i].wrist)+1e-6);
  }
});


test("cast plainly goes through load, reach, catch, then rate-dependent reel and release",()=>{
  const g=game({grounded:false,vy:-24,vx:29,vz:46,ropes:[]});
  const p=t=>h.viewPose(g,cam,10+t,view).hands;
  const free=p(0);
  const r={...ref(1),anchor:{x:-15,y:71,z:164},serial:1,age:0,length:105,tense:true};
  g.swing.ropes=[r];g.swing.rope=r;
  const frames=new Map();
  for(let i=1;i<=20;i++){
    r.age=i/60;
    if(i>=12)r.length-=28/60;
    frames.set(i,p(r.age));
  }
  const load=frames.get(2),reach=frames.get(5),contact=frames.get(8),reel=frames.get(20);
  assert.equal(load[1].beat,"load");
  assert(load[1].wrist[2]<free[1].wrist[2]-.04,"cast takes a discernible backswing");
  assert.equal(reach[1].beat,"reach");
  assert(contact[1].wrist[1]>load[1].wrist[1]+.16 && contact[1].wrist[2]>load[1].wrist[2]+.24);
  assert.equal(contact[1].beat,"catch");
  assert.equal(reel[1].beat,"reel"); assert(reel[1].reel>.65&&reel[1].wrist[2]<contact[1].wrist[2]-.12);
  assert.equal(reel[0].beat,"counterbalance");
  assert(Math.abs(reel[0].wrist[0]-free[0].wrist[0])>.05);
  g.swing.ropes=[];g.swing.rope=null;
  const release=p(21/60)[1];
  assert.equal(release.beat,"release");
  assert(Math.abs(release.wrist[2]-reel[1].wrist[2])<.18,"follow-through blends on release");
  for(let i=22;i<=48;i++)p(i/60);
  assert.equal(p(49/60)[1].beat,"drift");
});
test("swing acceleration shifts open palms and only the shortened line gets the strong reel tug",()=>{
  const a={...ref(-1),length:109,age:.5,serial:2,tense:true},b={...ref(1),length:109,age:.5,serial:3,tense:true};
  const g=game({grounded:false,vx:0,vy:0,vz:0,ropes:[a,b]},b);
  const first=h.viewPose(g,cam,5,view).hands;
  let now;
  for(let j=1;j<=15;j++){
    g.swing.vx=10+j*5;g.swing.vy=-j*1.8;
    b.length-=28/60;a.age+=1/60;b.age+=1/60;
    now=h.viewPose(g,cam,5+j/60,view).hands;
  }
  assert(now[0].reel===0&&now[1].reel>.75);
  assert(Math.abs(now[0].wrist[0]-first[0].wrist[0])>.015,"lateral inertia moves the held pose");
  assert(now[1].wrist[2]<now[0].wrist[2]-.061,"right reel pulls in while left holds");
});
test("climbing exposes hand plant, pull, and distinct ledge load and push silhouette",()=>{
  const cm={id:"wall",nx:-1,nz:0,age:0,mantle:null};
  const p=a=>h.viewPose(game({mode:"climb",climb:{...cm,age:a}}),cam,3,view).hands[0];
  const raised=p(.26),plant=p(.40),pulled=p(.73);
  assert.equal(raised.beat,"raise");assert.equal(plant.beat,"plant");assert.equal(pulled.beat,"pull");
  assert(plant.wrist[1]>pulled.wrist[1]+.15);
  assert(plant.curl>raised.curl+.16);
  const mp=t=>h.viewPose(game({mode:"climb",climb:{...cm,mantle:t}}),cam,3,view).hands;
  const contact=mp(.34),push=mp(.73);
  for(let i=0;i<2;i++){
    assert.equal(contact[i].beat,"ledge-load");assert.equal(push[i].beat,"ledge-push");
    assert(push[i].wrist[1]<contact[i].wrist[1]-.12);
  }
});
