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
  function cameraFrame(cam,a,aspect,liveAim=false){
    cam=cam||{};
    const supplied=[cam.x,cam.y,cam.z,cam.tx,cam.ty,cam.tz].every(finite);
    const usable=supplied&&Math.hypot(cam.tx-cam.x,cam.ty-cam.y,cam.tz-cam.z)>EPS;
    const fresh=liveAim&&finite(cam.yaw)&&finite(cam.pitch);
    const cx=fresh?Math.cos(cam.yaw)*Math.cos(cam.pitch):usable?cam.tx-cam.x:0;
    const cy=fresh?-Math.sin(cam.pitch):usable?cam.ty-cam.y:0;
    const cz=fresh?Math.sin(cam.yaw)*Math.cos(cam.pitch):usable?cam.tz-cam.z:0;
    const yaw=number(cam.yaw,Math.atan2(cz,cx)),fx=Math.cos(yaw),fz=Math.sin(yaw);
    const horiz=Math.hypot(cx,cz);
    const pitch=fresh||usable?Math.atan2(cy,horiz):-.105;
    const cp=Math.cos(pitch),sp=Math.sin(pitch);
    const actualX=horiz>EPS?cx/horiz:fx,actualZ=horiz>EPS?cz/horiz:fz;
    // A press between renders must see current angles and simulation position.
    const eye=fresh&&cam.firstPerson?{x:a.x,y:a.y+7.55,z:a.z}:
      usable?{x:cam.x,y:cam.y,z:cam.z}:{x:a.x-fx*21,y:a.y+10,z:a.z-fz*21};
    const vfov=clamp(number(cam.fov,.925),.45,1.75),tf=Math.tan(vfov*.5);
    return {eye,fx,fz,forward:[actualX*cp,sp,actualZ*cp],
      right:[-actualZ,0,actualX],up:[-actualX*sp,cp,-actualZ*sp],tf,
      aspect:clamp(number(aspect,number(cam.aspect,1.6)),.34,3.7)};
  }
  function dot(x,y,z,f){return x*f[0]+y*f[1]+z*f[2];}

  // Camera targeting is independent of authored ledge samples. Use the first
  // solid intersection, then confirm that the character's shoulder sees it.
  function viewerRay(frame,sx,sy){
    const x=frame.forward[0]+frame.right[0]*sx*frame.tf*frame.aspect+frame.up[0]*sy*frame.tf;
    const y=frame.forward[1]+frame.up[1]*sy*frame.tf;
    const z=frame.forward[2]+frame.right[2]*sx*frame.tf*frame.aspect+frame.up[2]*sy*frame.tf;
    const n=Math.hypot(x,y,z);
    return {x:x/n,y:y/n,z:z/n};
  }
  function rayBox(eye,ray,b,limit){
    let near=-Infinity,far=limit,axis="",facing=0;
    for(const [name,min,max] of [["x",b.x0,b.x1],["y",0,b.h],["z",b.z0,b.z1]]){
      const p=eye[name],d=ray[name];
      if(Math.abs(d)<EPS){if(p<min-EPS||p>max+EPS)return null;continue;}
      const from=(min-p)/d,to=(max-p)/d;
      const a=Math.min(from,to),c=Math.max(from,to);
      if(a>near){near=a;axis=name;facing=from<to?-1:1;}
      far=Math.min(far,c);
      if(near>far+EPS)return null;
    }
    if(far<=EPS||near>limit)return null;
    if(near<0)return {t:0,axis,facing,inside:true};
    return {t:near,axis,facing,inside:false};
  }
  function firstSolid(eye,ray,boxes,limit){
    const floor=ray.y< -EPS&&eye.y>=0?eye.y/-ray.y:Infinity;
    let hit=floor<=limit?{t:floor,ground:true}:null;
    for(const b of boxes){
      const q=rayBox(eye,ray,b,hit?hit.t:limit);
      if(!q)continue;
      if(!hit||q.t<hit.t-EPS||(Math.abs(q.t-hit.t)<=EPS&&hit.b&&b.id<hit.b.id))hit={...q,b};
    }
    if(!hit)return null;
    return {...hit,x:eye.x+ray.x*hit.t,y:eye.y+ray.y*hit.t,z:eye.z+ray.z*hit.t};
  }
  function nearEdge(q){
    if(q.axis==="y")return Math.min(q.x-q.b.x0,q.b.x1-q.x,q.z-q.b.z0,q.b.z1-q.z);
    const edge=q.axis==="x"?Math.min(q.z-q.b.z0,q.b.z1-q.z):Math.min(q.x-q.b.x0,q.b.x1-q.x);
    return Math.min(edge,q.b.h-q.y);
  }
  // The optional travel assist searches nearby real faces in a bounded region of
  // the current view. Project forward briefly for ranking only: every selected
  // point must still be a real first hit, visible and reachable *right now*.
  function travelSearch(pos,a,frame,shoulder,boxes,options,side,center,sample,minRange,maxRange,minLift){
    if(options.allowAssist===false||options.travelAssist===false||pos?.grounded!==false)return null;
    if(!["sky","below-hand","occupied","range","unreachable"].includes(center.reason))return null;
    const motion=options.motion||pos, vx=number(motion.vx,0),vy=number(motion.vy,0),vz=number(motion.vz,0);
    const speed=Math.hypot(vx,vz);
    if(speed<43)return null;
    const dx=vx/speed,dz=vz/speed,looking=dx*frame.fx+dz*frame.fz;
    if(looking<.38||frame.forward[1]>.87)return null;
    const gain=clamp((speed-43)/100,0,1);
    const dt=clamp(number(options.stepSeconds,1/60),1/120,1/30);
    const horizon=clamp(dt*3.5+gain*.096+(options.urgent?.027:0),.06,.18);
    const lead=Math.min(24,speed*horizon);
    const future={x:shoulder.x+dx*lead,y:shoulder.y+clamp(vy,-74,74)*horizon,z:shoulder.z+dz*lead};
    const xr=(.185+gain*.175)/Math.max(.82,frame.aspect/1.6),yr=.235+gain*.17;
    const targetLen=clamp(88+speed*.43,minRange+10,175);
    const shortlist=[];
    for(const b of boxes){
      // If a precise ray hit something too low, don't look past that building.
      if(center.reason==="below-hand"&&center.q?.b&&b!==center.q.b)continue;
      if(options.excludeBuildingId!==undefined&&String(options.excludeBuildingId)===b.id)continue;
      const canLevel=speed>=65&&options.levelAssist!==false;
      if(b.h<(canLevel?shoulder.y+1.25:a.y+minLift)-.015)continue;
      const bx=clamp(shoulder.x,b.x0,b.x1),bz=clamp(shoulder.z,b.z0,b.z1);
      if(Math.hypot(bx-shoulder.x,bz-shoulder.z)>maxRange)continue;
      const faces=[
        {axis:"x",u:"z",c:b.x0,v0:b.z0,v1:b.z1,ok:frame.eye.x<b.x0-.012},
        {axis:"x",u:"z",c:b.x1,v0:b.z0,v1:b.z1,ok:frame.eye.x>b.x1+.012},
        {axis:"z",u:"x",c:b.z0,v0:b.x0,v1:b.x1,ok:frame.eye.z<b.z0-.012},
        {axis:"z",u:"x",c:b.z1,v0:b.x0,v1:b.x1,ok:frame.eye.z>b.z1+.012}
      ];
      for(const f of faces){
        if(!f.ok)continue;
        const xi=f.axis==="x"?0:2,ui=f.u==="x"?0:2;
        const extent=f.v1-f.v0,inset=Math.min(.18,extent*.12);
        const t=Math.abs(frame.forward[xi])>.015?(f.c-frame.eye[f.axis])/frame.forward[xi]:targetLen;
        const aim=clamp(t,3,maxRange);
        const lowY=(canLevel?shoulder.y+1.25:a.y+minLift)+.018,highY=b.h-.045;
        if(lowY>highY)continue;
        const rayY=clamp(frame.eye.y+frame.forward[1]*aim,lowY,highY);
        const reachY=clamp(future.y+8,lowY,highY);
        const lineU=clamp(frame.eye[f.u]+frame.forward[ui]*aim,f.v0+inset,f.v1-inset);
        const flowU=clamp(future[f.u]+(ui===0?dx:dz)*Math.min(24,aim*.16),f.v0+inset,f.v1-inset);
        for(const u of [lineU,flowU,f.v0+inset,f.v1-inset]){
          for(const y of [rayY,reachY,highY]){
            const x=f.axis==="x"?f.c:u,z=f.axis==="z"?f.c:u;
            const px=x-shoulder.x,pz=z-shoulder.z,py=y-shoulder.y;
            const planar=Math.hypot(px,pz),chord=Math.hypot(px,py,pz);
            if(chord<minRange-.01||chord>maxRange+.01||px*dx+pz*dz<Math.max(5,planar*.24))continue;
            const ex=x-frame.eye.x,ey=y-frame.eye.y,ez=z-frame.eye.z;
            const depth=dot(ex,ey,ez,frame.forward);
            if(depth<4)continue;
            const sx=dot(ex,ey,ez,frame.right)/(depth*frame.tf*frame.aspect);
            const sy=dot(ex,ey,ez,frame.up)/(depth*frame.tf);
            const aimPenalty=Math.hypot(sx/xr,sy/yr);
            if(aimPenalty>1.06)continue;
            const leadChord=Math.hypot(x-future.x,y-future.y,z-future.z);
            const course=(px*dx+pz*dz)/Math.max(1,planar);
            const liftToFuture=Math.max(0,future.y+2-y);
            const rank=aimPenalty*.93+Math.abs(leadChord-targetLen)/maxRange*.39
              +(1-course)*.16+liftToFuture*.022+Math.abs(sx-side*.075)*.18+(y<a.y+minLift?.15:0);
            shortlist.push({sx,sy,b,rank});
          }
        }
      }
    }
    shortlist.sort((p,q)=>p.rank-q.rank||p.sx-q.sx||p.sy-q.sy||
      (p.b.id<q.b.id?-1:p.b.id>q.b.id?1:0));
    const seen=new Set();
    let best=null,bestRank=Infinity,count=0;
    for(const c of shortlist){
      const bin=Math.round(c.sx*150)+":"+Math.round(c.sy*150);
      if(seen.has(bin))continue;
      seen.add(bin);
      if(++count>13||c.rank>bestRank+.24)break;
      const probed=sample(c.sx,c.sy,true);
      // Do not accept a proxy point or skip an intervening building.
      if(probed.status!=="available"||probed.q.b!==c.b)continue;
      const q=probed.q,passive=typeof options.catchPlan==="function"?options.catchPlan({x:q.x,y:q.y,z:q.z,side,buildingId:q.b.id,surface:q.axis==="y"?"roof":"facade",predictive:true,levelAssist:probed.levelAssist}):null;
      if(passive&&passive.ok===false)continue;
      const rank=c.rank+(1-clamp(number(passive?.retention,1),0,1))*.35;
      if(rank<bestRank){best=probed;bestRank=rank;}
    }
    return best;
  }
  function queryAim(world,pos,cam,options={}){
    const a=asPoint(pos);
    if(!a||!Array.isArray(world?.buildings))return {point:null,status:"blocked",reason:"no-world"};
    options=options||{};
    const frame=cameraFrame(cam,a,options.aspect,options.liveAim===true),eye=frame.eye;
    const side=Math.sign(number(options.side,0));
    const hand=clamp(number(options.handHeight,5.2),0,15);
    const shoulder={x:a.x,y:a.y+hand,z:a.z};
    const minRange=clamp(number(options.minRange,13),.1,300);
    const maxRange=clamp(number(options.maxRange,230),minRange,360);
    const minLift=clamp(number(options.minLift,hand+5),.2,80);
    const reachRadius=length(eye,shoulder)+maxRange;
    const limit=clamp(number(options.searchRange,Math.max(330,reachRadius+42)),reachRadius,1100);
    const boxes=[];
    for(const building of world.buildings){
      const b=bounds(building);
      if(b&&b.x1>=eye.x-limit&&b.x0<=eye.x+limit&&b.z1>=eye.z-limit&&b.z0<=eye.z+limit)boxes.push(b);
    }
    const avoid=(Array.isArray(options.avoid)?options.avoid:[]).map(asPoint).filter(Boolean);
    const duplicateDistance=clamp(number(options.duplicateDistance,4.25),4,16);
    function sample(sx,sy,predictive=false){
      const q=firstSolid(eye,viewerRay(frame,sx,sy),boxes,limit);
      if(!q)return {status:"miss",reason:"sky"};
      if(q.ground||q.inside)return {status:"blocked",reason:q.ground?"street":"inside-solid",q};
      if(q.axis==="y"&&q.facing<0)return {status:"blocked",reason:"underside",q};
      if(options.excludeBuildingId!==undefined&&String(options.excludeBuildingId)===q.b.id)return {status:"blocked",reason:"excluded",q};
      const dist=length(shoulder,q);
      if(dist<minRange)return {status:"blocked",reason:"too-close",q};
      if(dist>maxRange)return {status:"blocked",reason:"range",q};
      let levelAssist=false;
      if(q.y<a.y+minLift){
        const v=options.motion||pos,vx=number(v.vx,0),vz=number(v.vz,0),speed=Math.hypot(vx,vz);
        const px=q.x-a.x,pz=q.z-a.z,den=Math.max(.001,speed*Math.hypot(px,pz));
        levelAssist=predictive&&options.levelAssist!==false&&pos?.grounded===false&&q.axis!=="y"&&
          speed>=65&&q.y>=shoulder.y+1.25&&(vx*px+vz*pz)/den>=.66;
        if(!levelAssist)return {status:"blocked",reason:"below-hand",q};
      }
      if(!visibility(shoulder,q,boxes,q.b))return {status:"blocked",reason:"occluded",q};
      if(avoid.some(p=>length(p,q)<duplicateDistance))return {status:"blocked",reason:"occupied",q};
      const candidate={...q,side,buildingId:q.b.id,surface:q.axis==="y"?"roof":"facade",predictive,levelAssist};
      if(typeof options.eligible==="function"&&!options.eligible(candidate))return {status:"blocked",reason:"unreachable",q};
      return {status:"available",q,sx,sy,levelAssist};
    }
    function result(hit,assisted=false,predictive=false){
      const q=hit.q;
      return {status:"available",reason:predictive?"travel":assisted?"nearby":"direct",point:{
        x:q.x,y:q.y,z:q.z,sx:hit.sx,sy:hit.sy,side,buildingId:q.b.id,
        surface:q.axis==="y"?"roof":"facade",assisted,predictive,levelAssist:!!hit.levelAssist,score:predictive?.66:assisted?.8:1
      }};
    }
    const center=sample(0,0);
    if(center.status==="available")return result(center);
    if(options.allowAssist!==false&&center.reason==="occupied"&&side){
      // Only an already-held point permits a larger sideways sample. Every
      // fallback remains a visible, solid first hit, not a preset anchor.
      for(const [sx,sy] of [[side*.09,0],[side*.15,0],[side*.22,0],[side*.17,.07],[side*.17,-.06],[0,.12]]){
        const next=sample(sx,sy);
        if(next.status==="available")return result(next,true);
      }
    }else if(options.allowAssist!==false&&center.status==="miss"){
      // A small "fat finger" cone forgives passing just beside a corner.
      // No arbitrary attachment across empty sky or past an invalid first hit.
      const sign=side||1;
      for(const [sx,sy] of [[sign*.055,0],[-sign*.055,0],[0,.055],[0,-.055],[sign*.08,.05],[-sign*.08,.05],[0,-.09]]){
        const next=sample(sx,sy);
        if(next.status==="available"&&nearEdge(next.q)<=Math.min(6,1.5+next.q.t*.025))return result(next,true);
      }
    }
    const travel=travelSearch(pos,a,frame,shoulder,boxes,options,side,center,sample,minRange,maxRange,minLift);
    if(travel)return result(travel,true,true);
    return {point:null,status:center.status,reason:center.reason,hit:center.q?.b?.id};
  }
  function pick(world,pos,cam,options={}){
    if(options?.aimed===true || (options?.aimed!==false&&cam&&[cam.x,cam.y,cam.z,cam.tx,cam.ty,cam.tz].every(finite)))return queryAim(world,pos,cam,options).point;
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
    function add(b,x,y,z,type,edgeCost=0){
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
        (onScreen?0:options.traverse?.91:2.7)+(options.traverse?edgeCost*.8:0)+(type==="roof"?-.09:0);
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
          // Favor a visible exterior corner on a forward pass. A center facade
          // can be attachable yet force the player's arc straight into a wall.
          const edgeCost=clamp((Math.min(v-f.lo,f.hi-v)-inset)/Math.max(8,len*.32),0,1);
          add(b,x,low,z,"wall",edgeCost);
          if(mid-low>4)add(b,x,mid,z,"wall",edgeCost);
          add(b,x,b.h+.22,z,"roof",edgeCost);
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
  return {pick,queryAim,lineClear,MIN_RANGE:12,MAX_RANGE:230};
});

