"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const Visual=require("../swing-visual.js");
test("first-person web at the casting hand is a thin line without shrinking the chase view",()=>{
  const state={mode:"foot",player:{x:0,y:0,elevation:0},swing:{x:0,y:0,z:0,rope:{
    anchor:{x:2,y:15,z:-65},tense:true,length:65,age:.25,side:1
  }}};
  const eye={x:0,y:7.55,z:0,tx:0,ty:7.55,tz:-1,fov:1.15,viewportHeight:800};
  const hand={x:.38,y:7.2,z:-.75};
  const tiny=Visual.build(state,{...eye,firstPerson:true},1,hand);
  const wide=Visual.build(state,eye,1,hand);
  const span=d=>Math.hypot(d[0]-d[6],d[1]-d[7],d[2]-d[8]);
  assert.ok(tiny.length>60&&wide.length===tiny.length);
  assert.ok(span(tiny)<.004,"first-person world strip is scaled by eye depth");
  assert.ok(span(wide)>.03,"chase camera keeps the existing ribbon treatment");
});


test("independent web ribbons cast from their matching hands and release only that side",()=>{
  const left={side:-1,anchor:{x:-29,y:25,z:-87,id:"left-ledge"},age:.34,serial:21,length:94,tense:true};
  const right={side:1,anchor:{x:46,y:35,z:-75,id:"right-ledge"},age:.48,serial:22,length:96,tense:true};
  const state={mode:"foot",player:{x:0,y:0,elevation:0},swing:{x:0,y:0,z:0,rope:right,ropes:[right,left]}};
  const camera={x:0,y:7.55,z:0,tx:0,ty:7.55,tz:-1,fov:1.10,viewportHeight:800,firstPerson:true};
  const at={left:{x:-.38,y:7.22,z:-1.31},right:{x:.39,y:7.24,z:-1.33}};
  const cast=(ropes,orig=at)=>Visual.build({...state,swing:{...state.swing,ropes}},camera,1,orig);
  const loneL=cast([left]),loneR=cast([right]),two=Visual.build(state,camera,1,at);
  const firstCenter=arr=>[0,1,2].map(k=>(arr[k]+arr[19*6+k])*.5);
  const toArray=p=>[p.x,p.y,p.z];
  const compare=(p,q)=>p.forEach((v,i)=>assert(Math.abs(v-q[i])<1e-5));
  compare(firstCenter(loneL),toArray(at.left));compare(firstCenter(loneR),toArray(at.right));
  assert.deepEqual([...two],[...loneL,...loneR]);
  state.swing.ropes=[right];
  assert.deepEqual(Visual.build(state,camera,1.01,at),loneR);
  state.swing.ropes=[{...left,age:0,serial:23},right];
  assert.deepEqual(Visual.build(state,camera,1.02,at),loneR);
  state.swing.ropes[0].age=.06;
  const recurring=Visual.build(state,camera,1.08,at);
  assert(recurring.length>loneR.length&&recurring.length<two.length);
  assert.deepEqual(recurring.slice(recurring.length-loneR.length),loneR);
  state.swing.ropes=[];
  assert.equal(Visual.build(state,camera,1.1,at).length,0,"empty authoritative array defeats stale primary");
});
test("legacy frame-clock hitch or retarget on one side cannot reset the other side",()=>{
  const l={side:-1,anchor:{x:-44,y:17,z:-75,id:"ledge-a"},serial:20,length:95,tense:true};
  const r={side:1,anchor:{x:44,y:17,z:-75,id:"ledge-b"},serial:21,length:95,tense:true};
  const camera={x:0,y:8,z:0,tx:0,ty:8,tz:-1,firstPerson:true,fov:1.09,viewportHeight:800};
  const hands={left:{x:-.36,y:7.66,z:-1.40},right:{x:.36,y:7.66,z:-1.40}};
  const s={mode:"foot",player:{x:0,y:0,elevation:0},swing:{x:0,y:0,z:0,ropes:[l,r],rope:l}};
  assert.equal(Visual.build(s,camera,0,hands).length,0);
  const two=Visual.build(s,camera,.30,hands);
  assert(two.length>0);
  s.swing.ropes=[{...l,serial:22},r];
  const rightOnly=Visual.build(s,camera,.32,hands);
  assert(rightOnly.length>0 && rightOnly.length<two.length);
  const stillRight=two.slice(two.length-rightOnly.length);
  for(let i=0;i<rightOnly.length;i++)if(i%6<3)assert.equal(rightOnly[i],stillRight[i]);
  assert(rightOnly.some((n,i)=>i%6>=3&&n!==stillRight[i]),"travelling light varies without a recast");
});


test("web leaves a little firing anticipation, then stays a thin 2-3.5 px strip with a luminous core",()=>{
  const r={side:-1,anchor:{x:-37,y:30,z:-128},age:.014,length:136,serial:7,tense:true};
  const g={mode:"foot",player:{x:0,y:0},swing:{x:0,y:0,z:0,ropes:[r]}};
  const camera={x:0,y:8,z:0,tx:0,ty:8,tz:-1,firstPerson:true,viewportHeight:800,fov:1.1};
  const emit={left:{x:-.44,y:7.64,z:-1.46}};
  assert.equal(Visual.build(g,camera,1,emit).length,0);
  r.age=.064;
  const cast=Visual.build(g,camera,1.05,emit);
  assert(cast.length>0);
  r.age=.37;
  const rope=Visual.build(g,camera,1.37,emit);
  assert(rope.length>cast.length);
  const n=rope.length/(6*24);
  const projection=p=>[p[0]/(-p[2])*400/Math.tan(camera.fov/2),(p[1]-camera.y)/(-p[2])*400/Math.tan(camera.fov/2)];
  const width=[];
  for(let i=0;i<n;i++){
    const j=i*144,k=j+19*6;
    const a=projection(rope.slice(j,j+3)),b=projection(rope.slice(k,k+3));
    width.push(Math.hypot(a[0]-b[0],a[1]-b[1]));
  }
  assert(width[0]<2.4 && width[0]>.9);
  assert(width.slice(2).every(px=>px>2&&px<3.7),JSON.stringify(width));
  assert(rope.some((v,i)=>i%6===5&&v>.982),"core catches light");
});
test("reeling animates the strip color without widening it or disturbing anchor geometry",()=>{
  const r={side:1,anchor:{x:31,y:27,z:-120},age:.5,length:138,serial:2,tense:true};
  const g={mode:"foot",player:{x:0,y:0},swing:{x:0,y:0,z:0,ropes:[r]}};
  const c={x:0,y:8,z:0,tx:0,ty:8,tz:-1,firstPerson:true,viewportHeight:800,fov:1.12};
  const hand={right:{x:.5,y:7.6,z:-1.45}};
  const a=Visual.build(g,c,5,hand);let b;
  for(let i=1;i<=10;i++){r.length-=28/60;b=Visual.build(g,c,5+i/60,hand);}
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++)if(i%6<3)assert.equal(a[i],b[i]);
  const mean=(mesh)=>mesh.filter((_,i)=>i%6===5).reduce((a,b)=>a+b,0)/(mesh.length/6);
  assert(mean(b)>mean(a)+.003);
});
