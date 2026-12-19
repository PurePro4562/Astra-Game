/* Roofline traversal. Physics uses x east, y up, z south; legacy player.y remains south. */
(function(root,build){
  const api=build();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  (root.Midnight||(root.Midnight={})).SwingEngine=api;
})(globalThis,function(){
  "use strict";
  const H=1/120, HAND_HEIGHT=5.4, BODY_HEIGHT=8.3, RADIUS=2.75;
  const GRAVITY=48, JUMP_SPEED=33, FOOT_SPEED=16.5, SPRINT_SPEED=27;
  const MIN_REACH=13, MAX_REACH=230, MIN_ROPE=12, HEIGHT_MIN=5;
  const REEL_SPEED=28, PAYOUT_SPEED=34, AIR_MAX=157, FALL_MAX=145;
  const EPS=1e-5;
  const num=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const mag=Math.hypot;
  const axis=n=>clamp(num(+n),0,1);
  const boxes=new WeakMap();
  function locate(s){s.world.stream?.update(s.x,s.z);}
  function box(b){
    let hit=boxes.get(b);
    if(!hit||hit.x!==b.x||hit.z!==b.y||hit.ex!==b.x+b.w||hit.ez!==b.y+b.h||hit.top!==b.height){
      hit={x:b.x,z:b.y,ex:b.x+b.w,ez:b.y+b.h,top:b.height};boxes.set(b,hit);
    }
    return hit;
  }
  function stands(x,z,b){
    return x>=b.x-.17&&x<=b.ex+.17&&z>=b.z-.17&&z<=b.ez+.17;
  }
  function baseBelow(s,x,z,y){
    let floor=0;
    for(const building of s.world.buildings){
      const b=box(building);
      if(b.top>floor&&b.top<=y+.08&&stands(x,z,b))floor=b.top;
    }
    return floor;
  }
  function baseAt(s,x,z){
    let floor=0;
    for(const building of s.world.buildings){
      const b=box(building);
      if(b.top>floor&&stands(x,z,b))floor=b.top;
    }
    return floor;
  }
  function push(s,nx,nz,depth){
    if(depth<=0)return;
    s.x+=nx*depth;s.z+=nz*depth;
    const v=s.vx*nx+s.vz*nz;
    if(v<0){s.vx-=nx*v;s.vz-=nz*v;}
  }
  function walls(s){
    const w=s.world;
    if(!w.isOpen){
      if(Number.isFinite(w.width)){
        push(s,1,0,RADIUS-s.x);push(s,-1,0,s.x-((w.waterline??w.width)-RADIUS));
      }
      if(Number.isFinite(w.height)){
        push(s,0,1,RADIUS-s.z);push(s,0,-1,s.z-(w.height-RADIUS));
      }
    }
    for(const raw of w.buildings){
      const b=box(raw);
      if(s.y>=b.top-.014||s.y+BODY_HEIGHT<=0||
        s.x<=b.x-RADIUS||s.x>=b.ex+RADIUS||s.z<=b.z-RADIUS||s.z>=b.ez+RADIUS)continue;
      const dx=s.x-clamp(s.x,b.x,b.ex),dz=s.z-clamp(s.z,b.z,b.ez),d=mag(dx,dz);
      if(d>EPS){
        if(d<RADIUS)push(s,dx/d,dz/d,RADIUS-d);
      } else {
        const west=s.x-b.x,east=b.ex-s.x,north=s.z-b.z,south=b.ez-s.z;
        const low=Math.min(west,east,north,south);
        if(low===west)push(s,-1,0,west+RADIUS);
        else if(low===east)push(s,1,0,east+RADIUS);
        else if(low===north)push(s,0,-1,north+RADIUS);
        else push(s,0,1,south+RADIUS);
      }
    }
  }
  function contacts(s,lastY){
    const floor=baseBelow(s,s.x,s.z,lastY);
    if(s.y<=floor+.014 && s.vy<=.001){
      s.y=floor;s.vy=0;
    }
    if(s.y<0){s.y=0;if(s.vy<0)s.vy=0;}
    walls(s);
    const support=baseBelow(s,s.x,s.z,s.y);
    s.grounded=s.y<=support+.014&&s.vy<=.001;
    s.groundY=support;
    if(s.grounded){s.y=support;s.vy=0;}
  }
  function ropeDistance(s,a){
    return mag(s.x-a.x,s.y+HAND_HEIGHT-a.y,s.z-a.z);
  }
  const ropeSide=n=>n===-1?-1:n===1?1:0;
  const BALL_EPS=.001, ROPE_NEAR=.035;
  function refreshHands(s){s.rope=s.ropes[s.ropes.length-1]||null;}
  function clearHands(s){s.ropes.length=0;refreshHands(s);}
  function onRope(s,r){
    const dx=s.x-r.anchor.x,dy=s.y+HAND_HEIGHT-r.anchor.y,dz=s.z-r.anchor.z;
    const d=mag(dx,dy,dz);
    return d<EPS?null:{x:dx/d,y:dy/d,z:dz/d,d};
  }
  function planeDot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
  function removeNormal(v,n,d){return {x:v.x-n.x*d,y:v.y-n.y*d,z:v.z-n.z*d};}
  // Euclidean projection against the intersection of at most two velocity
  // half-spaces. Constraint impulses never increase speed.
  function clipPlanes(v,a,b){
    if(!a)return v;
    const da=planeDot(v,a);
    if(!b)return da>0?removeNormal(v,a,da):v;
    const db=planeDot(v,b);
    if(da<=0&&db<=0)return v;
    const va=removeNormal(v,a,Math.max(0,da)),vb=removeNormal(v,b,Math.max(0,db));
    if(da>0&&planeDot(va,b)<=EPS)return va;
    if(db>0&&planeDot(vb,a)<=EPS)return vb;
    const c=clamp(planeDot(a,b),-1,1),det=1-c*c;
    if(det>1e-8){
      const l=(da-c*db)/det,q=(db-c*da)/det;
      if(l>=-EPS&&q>=-EPS)return removeNormal(removeNormal(v,a,Math.max(0,l)),b,Math.max(0,q));
    }
    return da>=db?va:vb;
  }
  function gripNormals(s){
    const ns=[];
    for(const r of s.ropes){
      const n=onRope(s,r);
      const near=n&&n.d>=r.length-ROPE_NEAR;
      r.tense=!!(near&&(n.d>=r.length-BALL_EPS||s.vx*n.x+s.vy*n.y+s.vz*n.z>0));
      if(near)ns.push(n);
    }
    return ns;
  }
  function constrainVelocity(s){
    const [a,b]=gripNormals(s);
    if(!a)return;
    const v=clipPlanes({x:s.vx,y:s.vy,z:s.vz},a,b);
    s.vx=v.x;s.vy=v.y;s.vz=v.z;
  }
  function radiusFrom(p,a){return mag(p.x-a.x,p.y-a.y,p.z-a.z);}
  function spherePoint(p,a,len,d){
    if(d<=len||d<EPS)return p;
    const scale=len/d;
    return {x:a.x+(p.x-a.x)*scale,y:a.y+(p.y-a.y)*scale,z:a.z+(p.z-a.z)*scale};
  }
  // Project directly onto the shared convex volume. Two independent ropes do
  // not alternately pull the actor farther from each other in a solver loop.
  function constrainPosition(s,previous){
    const [first,second]=s.ropes;
    if(!first)return;
    const p={x:s.x,y:s.y+HAND_HEIGHT,z:s.z},a=first.anchor,ra=first.length;
    const da=radiusFrom(p,a);
    let q=spherePoint(p,a,ra,da);
    if(second){
      const b=second.anchor,rb=second.length,db=radiusFrom(p,b);
      if(da<=ra&&db<=rb)return;
      if(radiusFrom(q,b)>rb+BALL_EPS){
        q=spherePoint(p,b,rb,db);
        if(radiusFrom(q,a)>ra+BALL_EPS){
          const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=mag(dx,dy,dz);
          if(d<EPS||d>ra+rb+BALL_EPS)return;
          const ux=dx/d,uy=dy/d,uz=dz/d,along=(ra*ra-rb*rb+d*d)/(2*d);
          const cx=a.x+ux*along,cy=a.y+uy*along,cz=a.z+uz*along;
          const radius=Math.sqrt(Math.max(0,ra*ra-along*along));
          let px=p.x-cx,py=p.y-cy,pz=p.z-cz,dot=px*ux+py*uy+pz*uz;
          px-=dot*ux;py-=dot*uy;pz-=dot*uz;
          let length=mag(px,py,pz);
          if(length<EPS&&previous){
            px=previous.x-cx;py=previous.y+HAND_HEIGHT-cy;pz=previous.z-cz;
            dot=px*ux+py*uy+pz*uz;px-=dot*ux;py-=dot*uy;pz-=dot*uz;
            length=mag(px,py,pz);
          }
          if(length<EPS){
            px=Math.abs(uy)<.85?uz:0;py=Math.abs(uy)<.85?0:-uz;pz=Math.abs(uy)<.85?-ux:uy;
            length=mag(px,py,pz)||1;
          }
          q={x:cx+radius*px/length,y:cy+radius*py/length,z:cz+radius*pz/length};
        }
      }
    }
    s.x=q.x;s.y=q.y-HAND_HEIGHT;s.z=q.z;
  }
  function webError(s){
    let error=0;
    for(const r of s.ropes)error=Math.max(error,ropeDistance(s,r.anchor)-r.length);
    return error;
  }
  function removeNewest(s){s.ropes.pop();refreshHands(s);}
  function syncView(s,sprinting=s._sprint){
    const p=s.player;
    s.speed=mag(s.vx,s.vy,s.vz);
    s.mode=s.rope?"swing":s.climb?"climb":s.grounded?"ground":"air";
    s.elevation=s.y;
    p.x=s.x;p.y=s.z;p.angle=s.angle;
    p.vx=s.vx;p.vy=s.vz;p.verticalSpeed=s.vy;
    p.elevation=s.y;p.speed=mag(s.vx,s.vz);
    p.grounded=s.grounded;p.sprinting=!!(s.grounded&&sprinting&&p.speed>FOOT_SPEED*.85);
    p.movementMode=s.mode;
    return s;
  }
  function create(world,player={}){
    if(!world||!Array.isArray(world.buildings)||!world.spawn||!player||typeof player!=="object")
      throw new TypeError("SwingEngine requires a populated city and an actor object.");
    const p=player,a=world.spawn;
    const s={world,player:p,x:num(p.x,a.x),y:num(p.elevation),z:num(p.y,a.y),angle:num(p.angle,num(a.angle)),
      vx:0,vy:0,vz:0,speed:0,grounded:true,groundY:0,rope:null,ropes:[],climb:null,mode:"ground",time:0,
      _carry:0,_jumpHeld:false,_serial:0,_sprint:false,_safe:null,_climbLockUntil:0,_wallIntent:0,_wallCandidate:null};
    locate(s);
    // An explicit player elevation can start airborne or on a roof.
    const floor=baseAt(s,s.x,s.z);
    s.y=Math.max(s.y,floor);s.groundY=floor;s.grounded=s.y<=floor+.014;
    s._safe={x:s.x,y:floor,z:s.z};
    return syncView(s);
  }
  function jump(s){
    if(leaveClimb(s,true)){syncView(s);return true;}
    if(!s.grounded)return false;
    s.vy=Math.max(s.vy,JUMP_SPEED);s.grounded=false;
    syncView(s);return true;
  }
  function levelFace(s,a){
    if(a.predictive!==true||a.levelAssist!==true||a.surface!=="facade"||s.grounded||s.climb)return false;
    const vx=num(s.vx),vz=num(s.vz),speed=mag(vx,vz),dx=a.x-s.x,dz=a.z-s.z,planar=mag(dx,dz);
    if(speed<65||planar<MIN_REACH||(vx*dx+vz*dz)/(speed*planar)<.66)return false;
    const id=String(a.buildingId??"");
    if(!id)return false;
    const raw=s.world.buildings.find(item=>buildingId(item)===id);
    if(!raw)return false;
    const b=box(raw),pad=.45;
    if(a.x<b.x-pad||a.x>b.ex+pad||a.z<b.z-pad||a.z>b.ez+pad||a.y<=0||a.y>b.top+.08)return false;
    // Match one real accessible side of the authored building; even predictive
    // mode can't invent a hovering point or a back-face line through a tower.
    return (Math.abs(a.x-b.x)<=pad&&s.x<=b.x+.15)||(Math.abs(a.x-b.ex)<=pad&&s.x>=b.ex-.15)||
      (Math.abs(a.z-b.z)<=pad&&s.z<=b.z+.15)||(Math.abs(a.z-b.ez)<=pad&&s.z>=b.ez-.15);
  }
  function reach(s,a){
    if(!a||![a.x,a.y,a.z,s.x,s.y,s.z].every(Number.isFinite))return {ok:false,reason:"invalid",length:0};
    const length=ropeDistance(s,a);
    if(length<MIN_REACH||length>MAX_REACH)return {ok:false,reason:"range",length};
    const lift=a.y-s.y-HAND_HEIGHT;
    if(lift<HEIGHT_MIN){
      if(lift<1.25||!levelFace(s,a))return {ok:false,reason:"below-hand",length};
      return {ok:true,reason:"available",length,levelAssist:true};
    }
    return {ok:true,reason:"available",length,levelAssist:false};
  }
  function canAttach(s,a){return reach(s,a).ok;}
  function inspectHand(s,a,slot){
    const measure=reach(s,a),side=ropeSide(slot??a?.side);
    const out={...measure,side};
    if(!out.ok)return out;
    const neutral=s.ropes.find(r=>r.side===0),previous=s.ropes.find(r=>r.side===side);
    if(side===0&&s.ropes.some(r=>r.side!==0))return {...out,ok:false,reason:"hands-active"};
    if(previous&&radiusFrom(a,previous.anchor)<4)return {...out,ok:false,reason:"same-anchor"};
    const mate=s.ropes.find(r=>r!==previous&&!(side!==0&&r===neutral));
    if(mate){
      const sep=radiusFrom(a,mate.anchor);
      if(sep<4)return {...out,ok:false,reason:"occupied"};
      if(sep>mate.length+out.length-.35)return {...out,ok:false,reason:"dual-conflict"};
      if(ropeDistance(s,mate.anchor)>mate.length+.08)return {...out,ok:false,reason:"mate-strain"};
    }
    // Only a stationary or running actor can use the intentional launch
    // assist. Reacquiring immediately after a fast ground brush is passive.
    const groundLaunch=!s.ropes.length&&s.grounded&&mag(s.vx,s.vz)<SPRINT_SPEED+9;
    return {...out,previous,neutral,mate,groundLaunch};
  }
  function canCatchLine(s,a,side){return inspectHand(s,a,side).ok;}
  function catchPlan(s,a,slot){
    const out=inspectHand(s,a,slot),{ok,reason,length,side,groundLaunch=false,levelAssist=false}=out;
    if(!ok)return {ok,reason,length,side,groundLaunch};
    const v={x:num(s.vx),y:num(s.vy),z:num(s.vz)},speed=mag(v.x,v.y,v.z);
    const n=onRope(s,{anchor:a}),m=out.mate&&onRope(s,out.mate);
    const projected=m&&m.d>=out.mate.length-ROPE_NEAR?clipPlanes(v,m,n):clipPlanes(v,n);
    const radialSpeed=planeDot(v,n),projectedSpeed=mag(projected.x,projected.y,projected.z);
    return {ok,reason,length,side,groundLaunch,levelAssist,
      retention:speed>EPS?clamp(projectedSpeed/speed,0,1):1,
      approach:speed>EPS?clamp(-radialSpeed/speed,-1,1):0,
      radialSpeed,projectedSpeed};
  }
  function trajectory(s,seconds=.095){
    // A short, bounded lead for search ranking only, never a permission to
    // shoot from the future. Both endpoints use the actual shoulder Y frame.
    const horizon=clamp(num(seconds,.095),0,.18);
    const from={x:s.x,y:s.y+HAND_HEIGHT,z:s.z};
    const velocity={x:num(s.vx),y:num(s.vy),z:num(s.vz)};
    const drag=s.grounded?horizon:(1-Math.exp(-.032*horizon))/.032;
    const y=s.grounded?from.y:Math.max(HAND_HEIGHT,from.y+velocity.y*horizon-.5*GRAVITY*horizon*horizon);
    const to={x:from.x+velocity.x*drag,y,z:from.z+velocity.z*drag};
    return {from,to,velocity,horizon,speed:mag(velocity.x,velocity.y,velocity.z),planarSpeed:mag(velocity.x,velocity.z)};
  }
  function handLine(s,a,yaw,assisted){
    const plan=inspectHand(s,a);
    if(!plan.ok)return false;
    const {side,length,previous,neutral,groundLaunch}=plan;
    const anchor=Object.assign({},a,{x:a.x,y:a.y,z:a.z});
    const r={anchor,length,side,tense:true,age:0,serial:++s._serial,attachedAt:s.time};
    if(assisted)r.assisted=true;
    for(let n=s.ropes.length-1;n>=0;n--){
      if(s.ropes[n]===previous||(side!==0&&s.ropes[n]===neutral))s.ropes.splice(n,1);
    }
    s.ropes.push(r);refreshHands(s);
    s.climb=null;resetWallIntent(s);
    if(groundLaunch){
      // An intentional street/roof launch is the only time a catch adds speed.
      const f=num(yaw,s.angle),cx=Math.cos(f),cz=Math.sin(f),v=s.vx*cx+s.vz*cz;
      const boost=Math.max(0,25-v);
      s.vx+=cx*boost;s.vz+=cz*boost;
      s.vy=Math.max(s.vy,29);s.grounded=false;
      if(assisted){
        const lateral=Math.abs((a.x-s.x)*-cz+(a.z-s.z)*cx);
        const launchSide=18+Math.min(14,Math.max(0,a.y-s.y-20)*.18+lateral*.14);
        s.vx+=cx*12-cz*side*launchSide;
        s.vz+=cz*12+cx*side*launchSide;
        s.vy=Math.max(s.vy,Math.min(62,43+Math.max(0,a.y-s.y)*.63));
      }
    }
    // A second hand (or retarget) never changes actor position and only removes
    // infeasible radial velocity. There is no tangent rescaling or launch kick.
    constrainVelocity(s);
    syncView(s);return true;
  }
  function attach(s,a,yaw){return !s.ropes.length&&handLine(s,a,yaw,false);}
  function catchLine(s,a,yaw){return handLine(s,a,yaw,true);}
  function releaseHand(s,side){
    const found=s.ropes.findIndex(r=>r.side===ropeSide(side));
    if(found<0)return false;
    s.ropes.splice(found,1);refreshHands(s);syncView(s);return true;
  }
  function release(s){
    if(!s.ropes.length)return false;
    clearHands(s);syncView(s);return true;
  }
  function recover(s,point){
    const a=s.world.spawn,q=point||s._safe||{x:a.x,y:0,z:a.y};
    if(!q||![q.x,q.y,q.z].every(Number.isFinite))return false;
    s.x=q.x;s.z=q.z;s.y=q.y;locate(s);
    s.y=baseAt(s,s.x,s.z);s.groundY=s.y;
    s.vx=s.vy=s.vz=0;clearHands(s);s.climb=null;resetWallIntent(s);s._climbLockUntil=0;s._carry=0;s._jumpHeld=false;s.grounded=true;
    contacts(s,s.y);
    s._safe={x:s.x,y:s.y,z:s.z};syncView(s);return true;
  }
  function syncGround(s,p=s.player){
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return false;
    const x=p.x,z=p.y,e=num(p.elevation),a=num(p.angle,s.angle),v=Math.max(0,num(p.speed));
    s.player=p;s.x=x;s.z=z;s.angle=a;locate(s);
    const floor=baseAt(s,x,z);
    s.y=Math.max(e,floor);
    s.vx=Math.cos(a)*v;s.vz=Math.sin(a)*v;s.vy=0;
    clearHands(s);s.climb=null;resetWallIntent(s);s._climbLockUntil=0;s._carry=0;s._jumpHeld=false;s.grounded=s.y<=floor+.014;s.groundY=floor;
    s._safe={x,y:floor,z};syncView(s);return true;
  }
  // Walk the rounded, capsule-offset envelope of one box. Positive distance is
  // the climber's right while facing inward, including around outside corners.
  const CLIMB_PAD=.08, CLIMB_OFFSET=RADIUS+CLIMB_PAD, CLIMB_REACH=2.4;
  const CLIMB_UP=32, CLIMB_DOWN=15, CLIMB_SIDE=15, CLIMB_REGRAB=.33;
  const WALL_PRESS=.16,WALL_GRACE=.18;
  const MANTLE_TIME=.46, MANTLE_LIFT=3.25, MANTLE_INSET=RADIUS+4.6;
  const ARC=CLIMB_OFFSET*Math.PI/2;
  const fade=t=>(t=clamp(t,0,1),t*t*(3-2*t));
  const buildingId=b=>String(b.id??b.name??[b.x,b.y,b.w,b.h].join(":"));
  function perimeter(b,u){
    const w=b.ex-b.x,d=b.ez-b.z,q=2*(w+d)+4*ARC;
    u=((u%q)+q)%q;
    if(u<w)return {x:b.ex-u,z:b.z-CLIMB_OFFSET,nx:0,nz:-1};
    u-=w;
    if(u<ARC){
      const nx=-Math.sin(u/CLIMB_OFFSET),nz=-Math.cos(u/CLIMB_OFFSET);
      return {x:b.x+nx*CLIMB_OFFSET,z:b.z+nz*CLIMB_OFFSET,nx,nz};
    }
    u-=ARC;
    if(u<d)return {x:b.x-CLIMB_OFFSET,z:b.z+u,nx:-1,nz:0};
    u-=d;
    if(u<ARC){
      const nx=-Math.cos(u/CLIMB_OFFSET),nz=Math.sin(u/CLIMB_OFFSET);
      return {x:b.x+nx*CLIMB_OFFSET,z:b.ez+nz*CLIMB_OFFSET,nx,nz};
    }
    u-=ARC;
    if(u<w)return {x:b.x+u,z:b.ez+CLIMB_OFFSET,nx:0,nz:1};
    u-=w;
    if(u<ARC){
      const nx=Math.sin(u/CLIMB_OFFSET),nz=Math.cos(u/CLIMB_OFFSET);
      return {x:b.ex+nx*CLIMB_OFFSET,z:b.ez+nz*CLIMB_OFFSET,nx,nz};
    }
    u-=ARC;
    if(u<d)return {x:b.ex+CLIMB_OFFSET,z:b.ez-u,nx:1,nz:0};
    u-=d;
    const nx=Math.cos(u/CLIMB_OFFSET),nz=-Math.sin(u/CLIMB_OFFSET);
    return {x:b.ex+nx*CLIMB_OFFSET,z:b.z+nz*CLIMB_OFFSET,nx,nz};
  }
  function perimeterAt(b,x,z){
    const qx=clamp(x,b.x,b.ex),qz=clamp(z,b.z,b.ez),dx=x-qx,dz=z-qz;
    const gap=mag(dx,dz),w=b.ex-b.x,d=b.ez-b.z;
    if(gap<EPS)return null;
    let u;
    if(dx<0&&dz<0)u=w+CLIMB_OFFSET*Math.atan2(-dx,-dz);
    else if(dx<0&&dz>0)u=w+d+ARC+CLIMB_OFFSET*Math.atan2(dz,-dx);
    else if(dx>0&&dz>0)u=2*w+d+2*ARC+CLIMB_OFFSET*Math.atan2(dx,dz);
    else if(dx>0&&dz<0)u=2*w+2*d+3*ARC+CLIMB_OFFSET*Math.atan2(-dz,dx);
    else if(dz<0)u=b.ex-qx;
    else if(dx<0)u=w+ARC+(qz-b.z);
    else if(dz>0)u=w+d+2*ARC+(qx-b.x);
    else u=2*w+d+3*ARC+(b.ez-qz);
    return {gap,u,nx:dx/gap,nz:dz/gap};
  }
  function climbClear(s,x,y,z,skip){
    const w=s.world;
    if(!w.isOpen&&((Number.isFinite(w.width)&&(x<RADIUS||x>(w.waterline??w.width)-RADIUS))||
       (Number.isFinite(w.height)&&(z<RADIUS||z>w.height-RADIUS))))return false;
    for(const raw of w.buildings){
      if(raw===skip)continue;
      const b=box(raw);
      if(y>=b.top-.011||y+BODY_HEIGHT<=0||
         x<=b.x-RADIUS||x>=b.ex+RADIUS||z<=b.z-RADIUS||z>=b.ez+RADIUS)continue;
      if(mag(x-clamp(x,b.x,b.ex),z-clamp(z,b.z,b.ez))<RADIUS-.015)return false;
    }
    return true;
  }
  function resetWallIntent(s){s._wallIntent=0;s._wallCandidate=null;}
  function climbCandidate(s,yaw,automatic=false){
    if(s.rope||s.time<s._climbLockUntil)return null;
    let best=null,rank=Infinity;
    const fx=Math.cos(yaw),fz=Math.sin(yaw);
    for(const raw of s.world.buildings){
      const b=box(raw);
      if(!Number.isFinite(b.top)||b.top<BODY_HEIGHT||s.y>b.top-.18||s.y+BODY_HEIGHT<0||
         s.x<b.x-CLIMB_OFFSET-CLIMB_REACH||s.x>b.ex+CLIMB_OFFSET+CLIMB_REACH||
         s.z<b.z-CLIMB_OFFSET-CLIMB_REACH||s.z>b.ez+CLIMB_OFFSET+CLIMB_REACH)continue;
      const hit=perimeterAt(b,s.x,s.z);
      if(!hit||hit.gap<.65||hit.gap>CLIMB_OFFSET+CLIMB_REACH)continue;
      const facing=-(fx*hit.nx+fz*hit.nz),toward=-(s.vx*hit.nx+s.vz*hit.nz);
      if(automatic&&(facing<.86||hit.gap>RADIUS+1.45||(hit.gap>RADIUS+.34&&toward<2.6)))continue;
      if(!automatic&&facing<-.27&&toward<3.5&&hit.gap>RADIUS+.85)continue;
      const score=hit.gap-.72*facing-.025*Math.max(0,toward);
      if(score>=rank)continue;
      const p=perimeter(b,hit.u);
      if(!climbClear(s,p.x,s.y,p.z,raw))continue;
      rank=score;
      best={id:buildingId(raw),nx:p.nx,nz:p.nz,mantle:null,_raw:raw,_u:hit.u,_mx:null,_rise:0,_side:0,_automatic:automatic,_grace:WALL_GRACE};
    }
    return best;
  }
  function canClimb(s,yaw=s.angle){return !!(s.climb||climbCandidate(s,num(yaw,s.angle)));}
  function canAutoClimb(s,yaw=s.angle){return !!(s.climb||climbCandidate(s,num(yaw,s.angle),true));}
  function leaveClimb(s,leap){
    const c=s.climb;
    if(!c)return false;
    if(leap){
      s.vx=c.nx*24+c.nz*c._side*.24;
      s.vz=c.nz*24-c.nx*c._side*.24;
      s.vy=35;
    } else s.vy=Math.min(0,s.vy);
    s.climb=null;s.grounded=false;resetWallIntent(s);s._climbLockUntil=s.time+(leap?CLIMB_REGRAB:.19);
    return true;
  }
  function faceClimb(s,c,dt){
    const target=Math.atan2(-c.nz,-c.nx);
    const a=Math.atan2(Math.sin(target-s.angle),Math.cos(target-s.angle));
    s.angle+=a*(1-Math.exp(-14*dt));
  }
  function mantleTarget(s,b){
    const inset=Math.min(MANTLE_INSET,(b.ex-b.x)*.45,(b.ez-b.z)*.45);
    if(inset<RADIUS+.25)return null;
    const x=clamp(s.x,b.x+inset,b.ex-inset),z=clamp(s.z,b.z+inset,b.ez-inset);
    if(!climbClear(s,x,b.top,z)||!climbClear(s,x,b.top+MANTLE_LIFT,z))return null;
    for(let i=1;i<5;i++){
      const t=i/5;
      if(!climbClear(s,s.x+(x-s.x)*t,b.top+MANTLE_LIFT,s.z+(z-s.z)*t))return null;
    }
    return {x,z,sx:s.x,sz:s.z,sy:s.y,top:b.top};
  }
  function mantleTick(s,c,b,dt){
    const m=c._mx;
    if(!m||Math.abs(b.top-m.top)>.9){leaveClimb(s,false);return false;}
    const t=Math.min(1,c.mantle+dt/MANTLE_TIME), across=fade((t-.38)/.49);
    const x=m.sx+(m.x-m.sx)*across,z=m.sz+(m.z-m.sz)*across;
    const y=t<.38?m.sy+(b.top+MANTLE_LIFT-m.sy)*fade(t/.38)
      :b.top+MANTLE_LIFT*(1-fade((t-.86)/.14));
    if(!climbClear(s,x,y,z)){leaveClimb(s,false);return false;}
    s.vx=(x-s.x)/dt;s.vz=(z-s.z)/dt;s.vy=(y-s.y)/dt;
    s.x=x;s.z=z;s.y=y;c.mantle=t;faceClimb(s,c,dt);
    if(t>=1){
      s.climb=null;s.grounded=true;s.groundY=b.top;s.vx=s.vy=s.vz=0;
      s._safe={x,y:b.top,z};s._climbLockUntil=s.time+.18;
    }
    return true;
  }
  function climbStep(s,k,dt,yaw){
    if(s.rope)return false;
    let c=s.climb;
    const up=axis(k.forward??k.throttle)-axis(k.back??k.brake);
    const sideways=axis(k.right)-axis(k.left);
    if(!c){
      if(k.climb){
        resetWallIntent(s);
        if(s.grounded&&up<-.05)return false;
        c=climbCandidate(s,yaw);
      } else {
        if(k.autoClimb===false||k.sprint||s._jumpHeld||up<.65||Math.abs(sideways)>.26){resetWallIntent(s);return false;}
        c=climbCandidate(s,yaw,true);
        if(!c){resetWallIntent(s);return false;}
        if(s._wallCandidate!==c.id){s._wallCandidate=c.id;s._wallIntent=0;}
        s._wallIntent+=dt;
        if(s._wallIntent+1e-8<WALL_PRESS)return false;
        resetWallIntent(s);
      }
      if(!c)return false;
      s.climb=c;
      s.vx=s.vy=s.vz=0;
    } else if(!k.climb&&c.mantle==null){
      if(c._automatic&&up>=-.14){
        if(up>.17||Math.abs(sideways)>.17)c._grace=WALL_GRACE;
        else c._grace-=dt;
        if(c._grace<=0){leaveClimb(s,false);return false;}
      } else {
        leaveClimb(s,false);return false;
      }
    }
    let raw=c._raw;
    if(!s.world.buildings.includes(raw)){
      raw=s.world.buildings.find(b=>buildingId(b)===c.id);
      if(!raw){leaveClimb(s,false);return false;}
      c._raw=raw;
    }
    const b=box(raw);
    if(s.y>b.top+.75&&c.mantle==null){leaveClimb(s,false);return false;}
    s.grounded=false;s._sprint=false;s.groundY=baseBelow(s,s.x,s.z,s.y);
    if(c.mantle!=null)return mantleTick(s,c,b,dt);
    const norm=Math.max(1,mag(up,sideways)),grip=1-Math.exp(-18*dt);
    c._rise+=((up>0?CLIMB_UP:CLIMB_DOWN)*up/norm-c._rise)*grip;
    c._side+=(CLIMB_SIDE*sideways/norm-c._side)*grip;
    const nextU=c._u+c._side*dt;
    let pt=perimeter(b,nextU);
    const floor=baseBelow(s,pt.x,pt.z,s.y);
    const y=Math.max(floor,Math.min(b.top-.08,s.y+c._rise*dt));
    if(!climbClear(s,pt.x,y,pt.z,raw)){
      pt=perimeter(b,c._u);c._side=0;
      if(!climbClear(s,pt.x,y,pt.z,raw)){leaveClimb(s,false);return false;}
    }else c._u=nextU;
    c.nx=pt.nx;c.nz=pt.nz;
    s.x=pt.x;s.z=pt.z;s.y=y;
    s.vx=pt.nz*c._side;s.vz=-pt.nx*c._side;s.vy=c._rise;
    faceClimb(s,c,dt);
    if(y<=floor+.014&&up<-.05){
      s.climb=null;s.grounded=true;s.groundY=floor;s.vx=s.vy=s.vz=0;
      s._safe={x:s.x,y:s.y,z:s.z};s._climbLockUntil=s.time+.18;
      return true;
    }
    if(up>.17&&y>=b.top-.78){
      const p=mantleTarget(s,b);
      if(p){c._mx=p;c.mantle=0;s.vx=s.vy=s.vz=0;}
      else s.vy=0;
    }
    return true;
  }
  function approachAssist(s,ix,iz){
    // Gentle, local obstacle guidance stops a dead-center forward hold from
    // stalling under a facade. Direct strafe input takes precedence.
    const look=48+mag(s.vx,s.vz)*.85;
    const farX=s.x+ix*look,farZ=s.z+iz*look;
    let nearest=look,lateralX=0,lateralZ=0;
    for(const raw of s.world.buildings){
      const b=box(raw);
      if(s.y>b.top+3||s.y+BODY_HEIGHT<0||
         Math.min(s.x,farX)>b.ex+RADIUS||Math.max(s.x,farX)<b.x-RADIUS||
         Math.min(s.z,farZ)>b.ez+RADIUS||Math.max(s.z,farZ)<b.z-RADIUS)continue;
      let tx=-Infinity,tz=-Infinity,fx=Infinity,fz=Infinity;
      if(Math.abs(ix)>EPS){const a=(b.x-RADIUS-s.x)/ix,c=(b.ex+RADIUS-s.x)/ix;tx=Math.min(a,c);fx=Math.max(a,c);}
      else if(s.x<b.x-RADIUS||s.x>b.ex+RADIUS)continue;
      if(Math.abs(iz)>EPS){const a=(b.z-RADIUS-s.z)/iz,c=(b.ez+RADIUS-s.z)/iz;tz=Math.min(a,c);fz=Math.max(a,c);}
      else if(s.z<b.z-RADIUS||s.z>b.ez+RADIUS)continue;
      const enter=Math.max(tx,tz),exit=Math.min(fx,fz);
      if(exit<0||enter>exit||enter<-.3||enter>=nearest)continue;
      const txNormal=tx>tz;
      const hit=txNormal?s.z+iz*enter:s.x+ix*enter;
      const low=txNormal?b.z:b.x,high=txNormal?b.ez:b.ex;
      const sideways=txNormal?s.vz:s.vx;
      const lateral=Math.abs(sideways)>8?Math.sign(sideways):hit<(low+high)*.5?-1:1;
      const power=Math.min(48,17+34*(1-Math.max(0,enter)/look));
      lateralX=txNormal?0:lateral*power;lateralZ=txNormal?lateral*power:0;
      nearest=enter;
    }
    return [lateralX,lateralZ];
  }
  function facadeGap(b,x,z){
    return mag(x-clamp(x,b.x,b.ex),z-clamp(z,b.z,b.ez));
  }
  function catchWallOnSwing(s,previous,k,dt,yaw){
    if(!s.rope||s.time<s._climbLockUntil||s._jumpHeld||(k.autoClimb===false&&!k.climb))return false;
    const deliberate=!!k.climb,up=axis(k.forward??k.throttle)-axis(k.back??k.brake);
    const side=axis(k.right)-axis(k.left);
    if(!deliberate&&(up<.65||Math.abs(side)>.33||k.sprint))return false;
    const dx=s.x-previous.x,dy=s.y-previous.y,dz=s.z-previous.z;
    const pace=mag(dx,dz)/dt,fx=Math.cos(yaw),fz=Math.sin(yaw),reach=RADIUS+.105;
    let best=null,rank=Infinity;
    for(const raw of s.world.buildings){
      const b=box(raw);
      if(!Number.isFinite(b.top)||b.top<BODY_HEIGHT||
         Math.min(s.y,previous.y)>b.top-.15||Math.max(s.y,previous.y)+BODY_HEIGHT<0||
         s.x<b.x-reach||s.x>b.ex+reach||s.z<b.z-reach||s.z>b.ez+reach||
         facadeGap(b,s.x,s.z)>reach)continue;
      const startGap=facadeGap(b,previous.x,previous.z);
      let t=1;
      if(startGap>reach){
        let lo=0,hi=1;
        // Check actual capsule contact along the resolved substep, not the
        // wider street-grab reach or an unconstrained web trajectory.
        for(let i=0;i<9;i++){
          const m=(lo+hi)/2;
          if(facadeGap(b,previous.x+dx*m,previous.z+dz*m)<=reach)hi=m;else lo=m;
        }
        t=hi;
      }
      const y=Math.max(0,previous.y+dy*t);
      if(y>b.top-.15)continue;
      const x=previous.x+dx*t,z=previous.z+dz*t;
      const hit=perimeterAt(b,x,z)||perimeterAt(b,previous.x,previous.z);
      if(!hit)continue;
      const facing=-(fx*hit.nx+fz*hit.nz);
      const closing=-(dx*hit.nx+dz*hit.nz)/dt;
      if(closing<-.8)continue;
      if(deliberate){
        if(pace>12&&closing/pace<.30)continue;
        if(facing<-.28&&closing<6)continue;
      } else if(facing<.77||(pace>11&&closing/pace<.89))continue;
      // A line that is pulling us back just clear of the face stays attached.
      if(closing<.25&&Math.min(startGap,facadeGap(b,s.x,s.z))>RADIUS+.055)continue;
      const p=perimeter(b,hit.u),score=t-.035*facing;
      if(score>=rank||!climbClear(s,p.x,y,p.z,raw))continue;
      rank=score;best={raw,p,y,u:hit.u};
    }
    if(!best)return false;
    const {raw,p,y,u}=best;
    const rise=up>.17?clamp(s.vy,0,CLIMB_UP*.70):0;
    clearHands(s);resetWallIntent(s);
    s.climb={id:buildingId(raw),nx:p.nx,nz:p.nz,mantle:null,_raw:raw,_u:u,_mx:null,_rise:rise,_side:0,
      _automatic:!deliberate,_grace:WALL_GRACE};
    s.x=p.x;s.y=y;s.z=p.z;s.vx=s.vz=0;s.vy=rise;
    s.grounded=false;s._sprint=false;s.groundY=baseBelow(s,p.x,p.z,y);
    return true;
  }
  function solveWebContacts(s,previous,lengths,k,dt,yaw){
    constrainPosition(s,previous);
    if(catchWallOnSwing(s,previous,k,dt,yaw))return true;
    constrainVelocity(s);
    contacts(s,previous.y);
    if(!s.ropes.length)return;
    const max=s.ropes.length===2?3:1;
    for(let pass=0;pass<max&&webError(s)>.025;pass++){
      constrainPosition(s,previous);constrainVelocity(s);contacts(s,previous.y);
    }
    if(webError(s)>.1&&s.ropes.length===2){
      // A blocking wall can prevent a reeled solution. Prefer the previous safe
      // pose, undo only this substep's reel, and retain both established grips.
      s.x=previous.x;s.y=previous.y;s.z=previous.z;
      s.ropes.forEach((rope,i)=>{rope.length=lengths[i];});
      contacts(s,previous.y);
      if(webError(s)>.1){
        removeNewest(s);constrainPosition(s,previous);contacts(s,previous.y);
      }
    } else if(webError(s)>.1&&s.ropes.length===1)removeNewest(s);
    constrainVelocity(s);
  }
  function updateRopes(s,k,dt){
    const reel=k.reelIn?-1:k.reelOut?1:clamp(num(k.reel),-1,1);
    for(const r of s.ropes){
      const other=s.ropes.find(line=>line!==r);
      let len=r.length,l=ropeDistance(s,r.anchor);
      if(r.assisted&&!reel&&k.assist!==false){
        const clearance=Math.max(MIN_ROPE,r.anchor.y-HAND_HEIGHT-9);
        const slack=Math.max(0,len-Math.max(32,l+1.3));
        const danger=other?0:Math.max(0,len-clearance);
        const rate=Math.min(57,slack*9+Math.min(30,danger*2.4));
        len-=Math.min(rate*dt,Math.max(slack,danger));
      }
      const minimum=other?Math.min(MAX_REACH,Math.max(MIN_ROPE,radiusFrom(r.anchor,other.anchor)-other.length+.10)):MIN_ROPE;
      r.length=clamp(len+reel*(reel<0?REEL_SPEED:PAYOUT_SPEED)*dt,minimum,MAX_REACH);
      r.age+=dt;
    }
  }
  function tick(s,k,dt,yaw){
    if(!s.rope&&climbStep(s,k,dt,yaw)){s.time+=dt;return;}
    const auto=s.rope?.assisted&&!k.back&&!k.brake&&!k.forward&&!k.throttle;
    const forward=auto ? .64 : axis(k.forward??k.throttle)-axis(k.back??k.brake);
    const side=axis(k.right)-axis(k.left),norm=mag(forward,side)||1;
    const c=Math.cos(yaw),d=Math.sin(yaw),div=Math.max(1,norm);
    const ix=(c*forward-d*side)/div,iz=(d*forward+c*side)/div;
    const active=mag(ix,iz)>.001,r=s.rope;
    const onFoot=s.grounded&&!r;
    const lengths=s.ropes.length===2?s.ropes.map(line=>line.length):null;
    s._sprint=!!k.sprint;
    if(onFoot){
      const cruise=k.sprint?SPRINT_SPEED:FOOT_SPEED;
      const rate=mag(s.vx,s.vz)>cruise+6?7:active?13:18;
      const grip=1-Math.exp(-rate*dt);
      s.vx+=(cruise*ix-s.vx)*grip;s.vz+=(cruise*iz-s.vz)*grip;
      if(!active&&mag(s.vx,s.vz)<.035)s.vx=s.vz=0;
    } else {
      let ax=ix*(r?26:15),az=iz*(r?26:15),ay=0;
      if(r){
        if(r.assisted&&k.assist!==false){
          // Pump hardest near the bottom of the arc. Give steering authority
          // at speed and ease toward the camera heading without snapping.
          const speed=mag(s.vx,s.vz),along=s.vx*c+s.vz*d;
          const steering=side*(18+Math.min(30,speed*.35));
          const pump=forward>0?Math.max(0,1-along/113)*(12+13*Math.max(0,1-Math.abs(s.vy)/47)):0;
          ax+=c*pump-d*steering;az+=d*pump+c*steering;
        }
        if(k.assist!==false&&forward>.2&&Math.abs(side)<.16){const [x,z]=approachAssist(s,ix/norm,iz/norm);ax+=x;az+=z;}
        if(s.ropes.length===1){
          const n=onRope(s,r);
          if(n&&(r.tense||n.d>r.length-.75)){
            const radial=ax*n.x+ay*n.y+az*n.z;
            ax-=radial*n.x;ay-=radial*n.y;az-=radial*n.z;
          }
        } else {
          const [a,b]=gripNormals(s),v=clipPlanes({x:ax,y:ay,z:az},a,b);
          ax=v.x;ay=v.y;az=v.z;
        }
        updateRopes(s,k,dt);
      }
      const drag=Math.exp(-.032*dt);
      s.vx=s.vx*drag+ax*dt;s.vz=s.vz*drag+az*dt;s.vy+=ay*dt;
      const v=mag(s.vx,s.vz);
      if(v>AIR_MAX){s.vx*=AIR_MAX/v;s.vz*=AIR_MAX/v;}
    }
    s.vy=clamp(s.vy-GRAVITY*dt,-FALL_MAX,112);
    const previous={x:s.x,y:s.y,z:s.z};
    s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
    if(r){
      if(solveWebContacts(s,previous,lengths,k,dt,yaw)){s.time+=dt;return;}
    }else contacts(s,previous.y);
    if(s.grounded&&!s.rope)s._safe={x:s.x,y:s.y,z:s.z};
    const planar=mag(s.vx,s.vz);
    if(planar>.18||active){
      const goal=planar>.18?Math.atan2(s.vz,s.vx):Math.atan2(iz,ix);
      const a=Math.atan2(Math.sin(goal-s.angle),Math.cos(goal-s.angle));
      s.angle+=a*(1-Math.exp(-(s.grounded?13:7)*dt));
    }
    s.time+=dt;
  }
  function step(s,input,dt,yaw){
    if(!Number.isFinite(dt)||dt<=0)return s;
    if(![s.x,s.y,s.z,s.vx,s.vy,s.vz].every(Number.isFinite)){recover(s);return s;}
    const k=input||{},f=num(yaw,s.angle);
    if(k.jump&&!s._jumpHeld)jump(s);
    s._jumpHeld=!!k.jump;
    locate(s);
    s._carry+=Math.min(dt,.15);
    while(s._carry+1e-10>=H){
      tick(s,k,H,f);s._carry=Math.max(0,s._carry-H);
    }
    locate(s);return syncView(s);
  }
  return {create,step,jump,attach,catchLine,canAttach,canCatchLine,catchPlan,trajectory,releaseHand,release,recover,syncGround,canClimb,canAutoClimb,
    HAND_HEIGHT,BODY_HEIGHT,RADIUS,GRAVITY,JUMP_SPEED,MIN_REACH,MAX_REACH,MIN_ROPE,FOOT_SPEED,SPRINT_SPEED};
});
