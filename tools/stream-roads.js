/* Shared Midtown finishes for streamed streets. This pass owns geometry, not a reflection target. */
import * as T from 'three';

const ROAD_Y=-.018, WALK_Y=.664, CURB_Y=.762, SEAM=.045, PAINT_Y=.018;
const WHITE=[.35,.35,.315],YELLOW=[.39,.275,.075];
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const inRect=(r,x,z,e=0)=>x>=r.x0-e&&x<=r.x1+e&&z>=r.z0-e&&z<=r.z1+e;
const interval=(a,b)=>[Math.min(a,b),Math.max(a,b)];
const mod=(x,m)=>(x%m+m)%m;
function rect(x0,z0,x1,z1){return {x0,z0,x1,z1};}

function topology(chunk,core) {
  const b=chunk.bounds;
  const edge=rect(b.minX,b.minY,b.maxX,b.maxY);
  const roads=[];
  for(const r of chunk.roads||[]){
    const dx=r.x2-r.x1,dz=r.y2-r.y1,vertical=dx===0;
    if(!Number.isFinite(r.width)||r.width<=0||(!vertical&&dz!==0)||(!dx&&!dz))continue;
    const center=vertical?r.x1:r.y1;
    const [lo,hi]=interval(vertical?r.y1:r.x1,vertical?r.y2:r.x2);
    const min=vertical?edge.z0:edge.x0,max=vertical?edge.z1:edge.x1;
    let a=clamp(lo,min,max),s=clamp(hi,min,max);
    const transverse=vertical?core.width:core.height;
    const innerLane=center>0&&center<transverse;
    if(innerLane&&(lo<min||hi>max)) {
      // Core authored pavement reaches its boundary, while WorldStream routes overlap
      // the original navigation endpoints to avoid a gameplay gap. Only the rendered
      // surface is clipped, with a small underlap below the actual core road plane.
      if(lo<min)a=min-SEAM;
      if(hi>max)s=max+SEAM;
    }
    if(s<=a)continue;
    const h=r.width*.5;
    const box=vertical?rect(center-h,a,center+h,s):rect(a,center-h,s,center+h);
    roads.push({box,vertical,center,width:r.width,start:a,end:s});
  }
  return {edge,roads};
}

function buckets(){
  const make=()=>({p:[],n:[],u:[],c:[]});
  return {asphalt:make(),paving:make(),paint:make()};
}
function face(data,a,b,c,d,n,uv,col){
  for(const p of [a,b,c,a,c,d]){
    data.p.push(...p);data.n.push(...n);data.u.push(...uv(p,n));
    if(col)data.c.push(...col);
  }
}
const flat=[0,1,0];
function flatRect(data,r,y,uv,color) {
  if(r.x1<=r.x0||r.z1<=r.z0)return;
  face(data,[r.x0,y,r.z0],[r.x0,y,r.z1],[r.x1,y,r.z1],[r.x1,y,r.z0],flat,uv,color);
}
const within=(n,a,b)=>n>a&&n<b;
function across(r,a,b,off,span) {
  const c=r.center+off,h=span*.5;
  return r.vertical?rect(c-h,a,c+h,b):rect(a,c-h,b,c+h);
}
function walkRoadPaint(data,edge,roads,uv,core){
  const margin=9;
  for(const r of roads){
    const min=r.vertical?edge.z0:edge.x0,max=r.vertical?edge.z1:edge.x1;
    let a=Math.max(r.start,min),b=Math.min(r.end,max);
    const boundary=r.vertical?core.height:core.width;
    // Leave the last bit of authored core paint alone, including at the portal.
    const toInnerStart=Math.abs(a-boundary)<.05&&r.start<a-.01;
    const toInnerEnd=Math.abs(b)<.05&&r.end>b+.01;
    if(toInnerStart)a+=margin;if(toInnerEnd)b-=margin;
    const peers=roads.filter(p=>p!==r&&p.vertical!==r.vertical);
    const breaks=peers.filter(p=>r.center>=p.start&&r.center<=p.end)
      .map(p=>[p.center-p.width*.5-5.8,p.center+p.width*.5+5.8])
      .filter(([l,h])=>h>a&&l<b).sort((u,v)=>u[0]-v[0]);
    const emit=(u,v,off,span,col,colorY=PAINT_Y)=>{
      const q=across(r,u,v,off,span);
      flatRect(data,rect(Math.max(q.x0,edge.x0),Math.max(q.z0,edge.z0),
                          Math.min(q.x1,edge.x1),Math.min(q.z1,edge.z1)),colorY,uv,col);
    };
    const ranges=[]; let l=a;
    for(const [u,v] of breaks){if(u>l)ranges.push([l,Math.min(u,b)]);l=Math.max(l,v);}
    if(b>l)ranges.push([l,b]);
    for(const [u,v] of ranges){
      if(v-u<.04)continue;
      const h=r.width*.5;
      for(const sign of [-1,1]){
        emit(u,v,sign*(h-2.1),.24,WHITE);
        if(r.width>=54){
          emit(u,v,sign*.37,.21,YELLOW);
          for(let i=u-mod(u-2,17);i<v;i+=17){
            const aa=Math.max(i,u),bb=Math.min(i+6.6,v);
            if(bb>aa)emit(aa,bb,sign*h*.49,.25,WHITE);
          }
        }
      }
      if(r.width<54)for(let i=u-mod(u-2,17);i<v;i+=17){
        const aa=Math.max(i,u),bb=Math.min(i+6.6,v);
        if(bb>aa)emit(aa,bb,0,.31,YELLOW);
      }
    }
    // One across-road zebra at each approach, keeping all paint within its strip.
    for(const [u,v] of breaks)for(const center of [u+.9,v-.9]){
      if(!within(center,a+2,b-2))continue;
      for(let off=-r.width*.5+3;off<r.width*.5-3;off+=3.7)
        emit(center-1.05,center+1.05,off,1.9,WHITE,PAINT_Y+.004);
    }
  }
}

export function roadUv(p,n,origin=[414,462],scale=5,period=2.65) {
  const x=(p[0]-origin[0])/scale,z=(p[2]-origin[1])/scale,y=p[1]/scale;
  if(Math.abs(n[1])>.71)return [x/period,-z*Math.sign(n[1])/period];
  if(Math.abs(n[0])>Math.abs(n[2]))return [-z*Math.sign(n[0])/period,y/period];
  return [x*Math.sign(n[2])/period,y/period];
}
function compileChunk(chunk,core,origin,scale){
  const {edge,roads}=topology(chunk,core), data=buckets();
  const aUV=(p,n)=>roadUv(p,n,origin,scale,2.65), pUV=(p,n)=>roadUv(p,n,origin,scale,1.86);
  const xs=new Set([edge.x0,edge.x1]),zs=new Set([edge.z0,edge.z1]);
  for(const {box} of roads){
    xs.add(clamp(box.x0,edge.x0,edge.x1));xs.add(clamp(box.x1,edge.x0,edge.x1));
    zs.add(clamp(box.z0,edge.z0,edge.z1));zs.add(clamp(box.z1,edge.z0,edge.z1));
    if(box.x0<edge.x0)flatRect(data.asphalt,rect(box.x0,box.z0,edge.x0,box.z1),ROAD_Y,aUV);
    if(box.x1>edge.x1)flatRect(data.asphalt,rect(edge.x1,box.z0,box.x1,box.z1),ROAD_Y,aUV);
    if(box.z0<edge.z0)flatRect(data.asphalt,rect(box.x0,box.z0,box.x1,edge.z0),ROAD_Y,aUV);
    if(box.z1>edge.z1)flatRect(data.asphalt,rect(box.x0,edge.z1,box.x1,box.z1),ROAD_Y,aUV);
  }
  const x=[...xs].sort((a,b)=>a-b),z=[...zs].sort((a,b)=>a-b);
  const isRoad=(x,z)=>roads.some(r=>inRect(r.box,x,z));
  const curbStyle=(a,b,n)=>{
    const [x0,z0]=a,[x1,z1]=b, top=.37;
    face(data.paving,[x0,ROAD_Y,z0],[x1,ROAD_Y,z1],[x1,CURB_Y,z1],
      [x0,CURB_Y,z0],n,pUV);
    const x2=x0-n[0]*top,z2=z0-n[2]*top,x3=x1-n[0]*top,z3=z1-n[2]*top;
    flatRect(data.paving,rect(Math.min(x0,x1,x2,x3),Math.min(z0,z1,z2,z3),
      Math.max(x0,x1,x2,x3),Math.max(z0,z1,z2,z3)),CURB_Y,pUV);
  };
  for(let i=1;i<x.length;i++)for(let j=1;j<z.length;j++){
    const q=rect(x[i-1],z[j-1],x[i],z[j]), cx=(q.x0+q.x1)*.5,cz=(q.z0+q.z1)*.5;
    if(isRoad(cx,cz)){flatRect(data.asphalt,q,ROAD_Y,aUV);continue;}
    flatRect(data.paving,q,WALK_Y,pUV);
    if(i>1&&isRoad((x[i-2]+x[i-1])*.5,cz))curbStyle([q.x0,q.z0],[q.x0,q.z1],[-1,0,0]);
    if(i<x.length-1&&isRoad((x[i]+x[i+1])*.5,cz))curbStyle([q.x1,q.z1],[q.x1,q.z0],[1,0,0]);
    if(j>1&&isRoad(cx,(z[j-2]+z[j-1])*.5))curbStyle([q.x1,q.z0],[q.x0,q.z0],[0,0,-1]);
    if(j<z.length-1&&isRoad(cx,(z[j]+z[j+1])*.5))curbStyle([q.x0,q.z1],[q.x1,q.z1],[0,0,1]);
  }
  walkRoadPaint(data.paint,edge,roads,aUV,core);
  return data;
}

const attrs={p:['position',3],n:['normal',3],u:['uv',2],c:['color',3]};
function batch(group,material,color){
  let geo=new T.BufferGeometry(),capacity=0;
  const mesh=new T.Mesh(geo,material);mesh.frustumCulled=false;
  // Receives the same authored shadows; no ground shadow caster.
  mesh.receiveShadow=!color;
  mesh.visible=false;group.add(mesh);
  return {mesh,write(parts){
    const count=parts.reduce((n,p)=>n+p.p.length/3,0);
    if(count>capacity){
      capacity=2**Math.ceil(Math.log2(Math.max(64,count)));
      const next=new T.BufferGeometry();
      for(const [k,[name,n]] of Object.entries(attrs))if(k!=='c'||color){
        next.setAttribute(name,new T.BufferAttribute(new Float32Array(capacity*n),n).setUsage(T.DynamicDrawUsage));
      }
      geo.dispose();geo=next;mesh.geometry=geo;
    }
    if(capacity)for(const [k,[name]] of Object.entries(attrs))if(k!=='c'||color){
      const attr=geo.getAttribute(name);let offset=0;
      for(const p of parts){attr.array.set(p[k],offset);offset+=p[k].length;}
      attr.clearUpdateRanges();if(offset)attr.addUpdateRange(0,offset);attr.needsUpdate=true;
    }
    geo.setDrawRange(0,count);geo.boundingBox=null;geo.boundingSphere=null;mesh.visible=count>0;return count;
  },dispose(){group.remove(mesh);geo.dispose();}};
}

export function createStreamRoads(scene,stream,{wet,paving,coreOrigin=[414,462],coreScale=5}={}){
  if(!scene||!stream||!wet||!paving)throw new TypeError('Streamed streets need the dressed Midtown pavement and sidewalk.');
  const group=new T.Group();group.name='Midtown shared wet streets';scene.add(group);
  const marking=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0,
    roughnessMap:wet.roughnessMap,normalMap:wet.normalMap,normalScale:new T.Vector2(.21,.21)});
  marking.name='Worn lane paint';marking.polygonOffset=true;marking.polygonOffsetFactor=-1;
  marking.polygonOffsetUnits=-2;
  let revision=-1, coverage=null, info=null;
  const cache=new Map();
  const layers={asphalt:batch(group,wet,false),paving:batch(group,paving,false),paint:batch(group,marking,true)};
  function sync(){
    if(stream.revision===revision)return;
    const visible=stream.activeChunks();
    const cells=new Set(visible.map(c=>c.id));
    const data=visible.map(chunk=>{
      if(cache.has(chunk.id)){
        const item=cache.get(chunk.id);cache.delete(chunk.id);cache.set(chunk.id,item);return item;
      }
      const item=compileChunk(chunk,stream.core,coreOrigin,coreScale);
      cache.set(chunk.id,item);return item;
    });
    const limit=Math.max(visible.length,stream.maxCache||36);
    for(const id of cache.keys()){
      if(cache.size<=limit)break;
      if(!cells.has(id))cache.delete(id);
    }
    const triangles={};
    for(const [type,layer] of Object.entries(layers))triangles[type]=layer.write(data.map(x=>x[type]))/3;
    coverage={cells};revision=stream.revision;
    info={revision,cells:cells.size,cached:cache.size,triangles,
      wetSource:wet.name,pavingSource:paving.name,materialShared:layers.asphalt.mesh.material===wet};
  }
  return {
    sync,
    get coverage(){return coverage;},
    get info(){return info;},
    reflectionVisible(visible){
      // The shared reflection target cannot sample itself.
      layers.asphalt.mesh.visible=visible&&(info?.triangles.asphalt||0)>0;
      layers.paint.mesh.visible=visible&&(info?.triangles.paint||0)>0;
    },
    dispose(){for(const l of Object.values(layers))l.dispose();scene.remove(group);cache.clear();marking.dispose();}
  };
}



