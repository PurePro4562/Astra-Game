/* Deterministic, obstacle-aware web anchors for the streamed city. */
(function(root,factory){
  "use strict";
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  (root.Midnight||(root.Midnight={})).SwingAnchors=api;
})(globalThis,function(){
  "use strict";
  const EPS=1e-7, EDGE=.12, CONTACT=.48;
  const finite=Number.isFinite, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const number=(n,fallback)=>finite(n)?n:fallback;
  function asPoint(p){
    if(!p||!finite(p.x))return null;
    if(finite(p.z)&&finite(p.y))return {x:p.x,y:p.y,z:p.z};
    // Existing on-foot state uses X/Y for the ground plane.
    if(finite(p.y))return {x:p.x,y:number(p.elevation,number(p.altitude,0)),z:p.y};
    return null;
  }
  function bounds(b){
    if(!b||![b.x,b.y,b.w,b.h,b.height].every(finite)||b.w<=.2||b.h<=.2||b.height<=.2)return null;
    return {x0:b.x,x1:b.x+b.w,z0:b.y,z1:b.y+b.h,h:b.height,
      id:String(b.id??b.name??[b.x,b.y,b.w,b.h].join(":")),source:b};
  }
  function length(a,b){return Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);}
  function firstIntersection(a,d,b){
    let enter=0,leave=1;
    // Open interiors allow grazing along a facade, not passing through it.
    const inset=.006;
    const minX=b.x0+inset,maxX=b.x1-inset,minZ=b.z0+inset,maxZ=b.z1-inset;
    const minY=inset,maxY=b.h-inset;
    if(Math.abs(d.x)<EPS){if(a.x<=minX||a.x>=maxX)return Infinity;}
    else{const l=(minX-a.x)/d.x,h=(maxX-a.x)/d.x;enter=Math.max(enter,Math.min(l,h));leave=Math.min(leave,Math.max(l,h));if(enter>=leave)return Infinity;}
    if(Math.abs(d.z)<EPS){if(a.z<=minZ||a.z>=maxZ)return Infinity;}
    else{const l=(minZ-a.z)/d.z,h=(maxZ-a.z)/d.z;enter=Math.max(enter,Math.min(l,h));leave=Math.min(leave,Math.max(l,h));if(enter>=leave)return Infinity;}
    if(Math.abs(d.y)<EPS){if(a.y<=minY||a.y>=maxY)return Infinity;}
    else{const l=(minY-a.y)/d.y,h=(maxY-a.y)/d.y;enter=Math.max(enter,Math.min(l,h));leave=Math.min(leave,Math.max(l,h));if(enter>=leave)return Infinity;}
    return enter;
  }
  function visibility(a,p,boxes,own=null){
    const d={x:p.x-a.x,y:p.y-a.y,z:p.z-a.z};
    const len=Math.hypot(d.x,d.y,d.z);
    if(len<EPS)return true;
    for(const b of boxes){
      // Cheap projection rejection preserves the real 3D test for near boxes.
      if(Math.max(a.x,p.x)<b.x0||Math.min(a.x,p.x)>b.x1||
         Math.max(a.z,p.z)<b.z0||Math.min(a.z,p.z)>b.z1||
         Math.max(a.y,p.y)<0||Math.min(a.y,p.y)>b.h)continue;
      const entry=firstIntersection(a,d,b);
      if(entry<1-EPS && !(b===own&&(1-entry)*len<=CONTACT))return false;
    }
    return true;
  }
  function lineClear(world,from,to){
    const a=asPoint(from),p=asPoint(to);
    if(!a||!p||!Array.isArray(world?.buildings))return false;
    const boxes=world.buildings.map(bounds).filter(Boolean);
    return visibility(a,p,boxes);
  }
  function cameraFrame(cam,a,aspect){
    cam=cam||{};
    const supplied=[cam.x,cam.y,cam.z,cam.tx,cam.ty,cam.tz].every(finite);
    const usable=supplied&&Math.hypot(cam.tx-cam.x,cam.ty-cam.y,cam.tz-cam.z)>EPS;
    const cx=usable?cam.tx-cam.x:0,cy=usable?cam.ty-cam.y:0,cz=usable?cam.tz-cam.z:0;
    const yaw=number(cam.yaw,Math.atan2(cz,cx)),fx=Math.cos(yaw),fz=Math.sin(yaw);
    const horiz=Math.hypot(cx,cz);
    const pitch=usable?Math.atan2(cy,horiz):-.105;
    const cp=Math.cos(pitch),sp=Math.sin(pitch);
    const actualX=horiz>EPS?cx/horiz:fx,actualZ=horiz>EPS?cz/horiz:fz;
    const eye=usable?{x:cam.x,y:cam.y,z:cam.z}:{x:a.x-fx*21,y:a.y+10,z:a.z-fz*21};
    const vfov=clamp(number(cam.fov,.925),.45,1.75),tf=Math.tan(vfov*.5);
    return {eye,fx,fz,forward:[actualX*cp,sp,actualZ*cp],
      right:[-actualZ,0,actualX],up:[-actualX*sp,cp,-actualZ*sp],tf,
      aspect:clamp(number(aspect,number(cam.aspect,1.6)),.54,2.5)};
  }
  function dot(x,y,z,f){return x*f[0]+y*f[1]+z*f[2];}
  function pick(world,pos,cam,options={}){
    const a=asPoint(pos);
    if(!a||!Array.isArray(world?.buildings)||world.buildings.length===0)return null;
    options=options||{};
    const minRange=clamp(number(options.minRange,12),.1,300);
    const maxRange=clamp(number(options.maxRange,185),minRange,360);
    const minLift=clamp(number(options.minLift,12),1,80);
    const overscan=options.allowOverscan!==false;
    const frame=cameraFrame(cam,a,options.aspect),eye=frame.eye;
    const side=Math.sign(number(options.side,0));
    const shoulder={x:a.x,y:a.y+clamp(number(options.handHeight,5.2),0,15),z:a.z};
    const boxes=[],candidates=[];
    const queryMinX=Math.min(shoulder.x-maxRange,eye.x),queryMaxX=Math.max(shoulder.x+maxRange,eye.x);
    const queryMinZ=Math.min(shoulder.z-maxRange,eye.z),queryMaxZ=Math.max(shoulder.z+maxRange,eye.z);
    for(const b of world.buildings){
      const q=bounds(b);
      if(q&&q.x1>=queryMinX&&q.x0<=queryMaxX&&q.z1>=queryMinZ&&q.z0<=queryMaxZ)boxes.push(q);
    }
    function add(b,x,y,z,type){
      if(y<a.y+minLift)return;
      const px=x-a.x,pz=z-a.z,dist=length(shoulder,{x,y,z});
      if(dist<minRange||dist>maxRange)return;
      const planar=Math.hypot(px,pz),forward=px*frame.fx+pz*frame.fz;
      if(!(forward>Math.max(2,planar*.20)))return;
      const ex=x-eye.x,ey=y-eye.y,ez=z-eye.z;
      const depth=dot(ex,ey,ez,frame.forward);
      if(depth<3)return;
      const sx=dot(ex,ey,ez,frame.right)/(depth*frame.tf*frame.aspect);
      const sy=dot(ex,ey,ez,frame.up)/(depth*frame.tf);
      const onScreen=Math.abs(sx)<=1.03&&sy>=-.38&&sy<=1.05;
      if(!onScreen&&(!overscan||Math.abs(sx)>1.72||sy>2.8||sy<-.55||
        forward<Math.max(8,.32*planar)))return;
      const ideal=type==="roof"?.68:.41;
      const angleCost=Math.abs(sx)*1.14+Math.abs(ideal-sy)*.47;
      const rangeCost=Math.abs(dist-clamp(number(options.idealRange,88),minRange,maxRange))/maxRange*.52;
      // Aim toward the requested shoulder. A forward, visible fallback is
      // better than refusing the catch on a one-sided street.
      const handCost=side?1.62*Math.abs(sx-side*.49)+(sx*side<-.04?1.03:0):0;
      const liftCost=options.traverse?clamp((32-y+shoulder.y)/32,0,1)*.7:0;
      const rank=angleCost*(side?.38:1)+handCost+liftCost+rangeCost+
        (onScreen?0:options.traverse?.91:2.7)+(type==="roof"?-.09:0);
      candidates.push({x,y,z,b,type,sx,sy,assisted:!onScreen,rank});
    }
    for(const b of boxes){
      if(options.excludeBuildingId!==undefined&&String(options.excludeBuildingId)===b.id)continue;
      if(Math.hypot(a.x-clamp(a.x,b.x0,b.x1),a.z-clamp(a.z,b.z0,b.z1))>maxRange)continue;
      const anchors=[
        // Only target exterior faces a player is on the accessible side of.
        {valid:a.x<=b.x0+.05,c:b.x0-EDGE,lo:b.z0,hi:b.z1,xFace:true},
        {valid:a.x>=b.x1-.05,c:b.x1+EDGE,lo:b.z0,hi:b.z1,xFace:true},
        {valid:a.z<=b.z0+.05,c:b.z0-EDGE,lo:b.x0,hi:b.x1,xFace:false},
        {valid:a.z>=b.z1-.05,c:b.z1+EDGE,lo:b.x0,hi:b.x1,xFace:false}
      ];
      for(const f of anchors){
        if(!f.valid&&a.y<b.h+.75)continue;
        const u=f.xFace?a.z:a.x;
        const len=f.hi-f.lo,inset=Math.min(1.8,len*.16);
        const looking=clamp(u+(f.xFace?frame.fz:frame.fx)*32,f.lo+inset,f.hi-inset);
        const samples=[f.lo+inset,looking,f.lo+len*.5,f.hi-inset];
        // Mid-facade keeps starting attaches reachable on tall Midtown towers.
        const low=clamp(Math.max(a.y+minLift+3,b.h*.31),2,b.h-.45);
        const mid=clamp(Math.max(a.y+minLift+9,b.h*.51),3,b.h-.35);
        for(const v of samples){
          const x=f.xFace?f.c:v,z=f.xFace?v:f.c;
          add(b,x,low,z,"wall");
          if(mid-low>4)add(b,x,mid,z,"wall");
          add(b,x,b.h+.22,z,"roof");
        }
      }
      if(a.y>b.h+.75){
        add(b,clamp(a.x+frame.fx*30,b.x0+.3,b.x1-.3),b.h+.22,
          clamp(a.z+frame.fz*30,b.z0+.3,b.z1-.3),"roof");
      }
    }
    candidates.sort((p,q)=>p.rank-q.rank||(p.b.id<q.b.id?-1:p.b.id>q.b.id?1:0)||
      p.x-q.x||p.z-q.z||p.y-q.y);
    for(const hit of candidates){
      if(!visibility(shoulder,hit,boxes,hit.b)||!visibility(eye,hit,boxes,hit.b))continue;
      return {x:hit.x,y:hit.y,z:hit.z,sx:hit.sx,sy:hit.sy,side,buildingId:hit.b.id,score:1/(1+Math.max(0,hit.rank)),assisted:hit.assisted};
    }
    return null;
  }
  return {pick,lineClear,MIN_RANGE:12,MAX_RANGE:185};
});

