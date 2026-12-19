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
    if(!hit){hit={x:b.x,z:b.y,ex:b.x+b.w,ez:b.y+b.h,top:b.height};boxes.set(b,hit);}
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
  function ropeConstraint(s){
    const r=s.rope;
    if(!r)return false;
    const a=r.anchor,dx=s.x-a.x,dy=s.y+HAND_HEIGHT-a.y,dz=s.z-a.z,d=mag(dx,dy,dz);
    if(d<r.length-.035||d<EPS){r.tense=false;return false;}
    const nx=dx/d,ny=dy/d,nz=dz/d,over=d-r.length;
    if(over>0){s.x-=nx*over;s.y-=ny*over;s.z-=nz*over;}
    const radial=s.vx*nx+s.vy*ny+s.vz*nz;
    if(radial>0){s.vx-=nx*radial;s.vy-=ny*radial;s.vz-=nz*radial;}
    r.tense=over>=0||radial>0;
    return over>.001;
  }
  function syncView(s,sprinting=s._sprint){
    const p=s.player;
    s.speed=mag(s.vx,s.vy,s.vz);
    s.mode=s.rope?"swing":s.grounded?"ground":"air";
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
      vx:0,vy:0,vz:0,speed:0,grounded:true,groundY:0,rope:null,mode:"ground",time:0,
      _carry:0,_jumpHeld:false,_serial:0,_sprint:false,_safe:null};
    locate(s);
    // An explicit player elevation can start airborne or on a roof.
    const floor=baseAt(s,s.x,s.z);
    s.y=Math.max(s.y,floor);s.groundY=floor;s.grounded=s.y<=floor+.014;
    s._safe={x:s.x,y:floor,z:s.z};
    return syncView(s);
  }
  function jump(s){
    if(!s.grounded)return false;
    s.vy=Math.max(s.vy,JUMP_SPEED);s.grounded=false;
    syncView(s);return true;
  }
  function canAttach(s,a){
    if(!a||![a.x,a.y,a.z].every(Number.isFinite))return false;
    const d=ropeDistance(s,a);
    return a.y>=s.y+HAND_HEIGHT+HEIGHT_MIN&&d>=MIN_REACH&&d<=MAX_REACH;
  }
  function attach(s,a,yaw){
    if(s.rope||!canAttach(s,a))return false;
    const anchor=Object.assign({},a,{x:a.x,y:a.y,z:a.z});
    const d=ropeDistance(s,anchor);
    s.rope={anchor,length:d,tense:true,age:0,serial:++s._serial,attachedAt:s.time};
    const f=num(yaw,s.angle),cx=Math.cos(f),cz=Math.sin(f);
    if(s.grounded||mag(s.vx,s.vz)<13){
      const v=s.vx*cx+s.vz*cz;
      const boost=Math.max(0,(s.grounded?25:14)-v);
      s.vx+=cx*boost;s.vz+=cz*boost;
      if(s.grounded){s.vy=Math.max(s.vy,29);s.grounded=false;}
    }
    // Do not remove inward or tangential velocity, and don't inject speed into an underway swing.
    ropeConstraint(s);syncView(s);return true;
  }
  function release(s){
    if(!s.rope)return false;
    s.rope=null;syncView(s);return true;
  }
  // Validate before dropping the previous hand. Redirect only the outward
  // component of a catch, keeping most of the energy along the new tangent.
  function catchLine(s,a,yaw){
    if(!canAttach(s,a))return false;
    const old=s.rope;
    if(old&&mag(a.x-old.anchor.x,a.y-old.anchor.y,a.z-old.anchor.z)<4)return false;
    const speed=mag(s.vx,s.vy,s.vz),ground=s.grounded;
    s.rope=null;
    attach(s,a,yaw);
    const r=s.rope;
    r.assisted=true;r.side=a.side||0;
    if(ground){
      const f=num(yaw,s.angle);
      s.vx+=Math.cos(f)*12-Math.sin(f)*r.side*18;
      s.vz+=Math.sin(f)*12+Math.cos(f)*r.side*18;
      s.vy=Math.max(s.vy,Math.min(62,43+Math.max(0,a.y-s.y)*.63));
    }else if(speed>20&&s.speed>9&&s.speed<speed){
      const scale=Math.min(1.65,1+.82*(speed/s.speed-1));
      s.vx*=scale;s.vy*=scale;s.vz*=scale;
    }
    syncView(s);return true;
  }
  function recover(s,point){
    const a=s.world.spawn,q=point||s._safe||{x:a.x,y:0,z:a.y};
    if(!q||![q.x,q.y,q.z].every(Number.isFinite))return false;
    s.x=q.x;s.z=q.z;s.y=q.y;locate(s);
    s.y=baseAt(s,s.x,s.z);s.groundY=s.y;
    s.vx=s.vy=s.vz=0;s.rope=null;s._carry=0;s._jumpHeld=false;s.grounded=true;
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
    s.rope=null;s._carry=0;s._jumpHeld=false;s.grounded=s.y<=floor+.014;s.groundY=floor;
    s._safe={x,y:floor,z};syncView(s);return true;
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
  function tick(s,k,dt,yaw){
    const auto=s.rope?.assisted&&!k.back&&!k.brake&&!k.forward&&!k.throttle;
    const forward=auto ? .64 : axis(k.forward??k.throttle)-axis(k.back??k.brake);
    const side=axis(k.right)-axis(k.left),norm=mag(forward,side)||1;
    const c=Math.cos(yaw),d=Math.sin(yaw),div=Math.max(1,norm);
    const ix=(c*forward-d*side)/div,iz=(d*forward+c*side)/div;
    const active=mag(ix,iz)>.001,r=s.rope;
    const onFoot=s.grounded&&!r;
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
        if(r.assisted){
          // Pump hardest near the bottom of the arc. Give steering authority
          // at speed and ease toward the camera heading without snapping.
          const speed=mag(s.vx,s.vz),along=s.vx*c+s.vz*d;
          const steering=side*(18+Math.min(30,speed*.35));
          const pump=forward>0?Math.max(0,1-along/113)*(12+13*Math.max(0,1-Math.abs(s.vy)/47)):0;
          ax+=c*pump-d*steering;az+=d*pump+c*steering;
        }
        if(k.assist!==false&&forward>.2&&Math.abs(side)<.16){const [x,z]=approachAssist(s,ix/norm,iz/norm);ax+=x;az+=z;}
        const a=r.anchor,dx=s.x-a.x,dy=s.y+HAND_HEIGHT-a.y,dz=s.z-a.z;
        const l=mag(dx,dy,dz)||1;
        if(r.tense||l>r.length-.75){
          const radial=(ax*dx+az*dz)/(l*l);
          ax-=radial*dx;ay-=radial*dy;az-=radial*dz;
        }
        const reel=k.reelIn?-1:k.reelOut?1:clamp(num(k.reel),-1,1);
        if(r.assisted&&!reel){
          // Take up slack during approach. Maintain ground clearance on
          // shallow catches without teleporting the hand toward the anchor.
          const clearance=Math.max(MIN_ROPE,a.y-HAND_HEIGHT-9);
          const slack=Math.max(0,r.length-Math.max(32,l+1.3));
          const danger=Math.max(0,r.length-clearance);
          const rate=Math.min(57,slack*9+Math.min(30,danger*2.4));
          r.length-=Math.min(rate*dt,Math.max(slack,danger));
        }
        r.length=clamp(r.length+reel*(reel<0?REEL_SPEED:PAYOUT_SPEED)*dt,MIN_ROPE,MAX_REACH);
        r.age+=dt;
      }
      const drag=Math.exp(-.032*dt);
      s.vx=s.vx*drag+ax*dt;s.vz=s.vz*drag+az*dt;s.vy+=ay*dt;
      const v=mag(s.vx,s.vz);
      if(v>AIR_MAX){s.vx*=AIR_MAX/v;s.vz*=AIR_MAX/v;}
    }
    s.vy=clamp(s.vy-GRAVITY*dt,-FALL_MAX,112);
    const lastY=s.y;
    s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
    // Solve contacts and the unilateral rope together. A corner that makes the two
    // constraints genuinely incompatible releases instead of vibrating through a wall.
    if(r)ropeConstraint(s);
    contacts(s,lastY);
    if(r&&ropeDistance(s,r.anchor)>r.length+.025){
      ropeConstraint(s);contacts(s,lastY);
      if(ropeDistance(s,r.anchor)>r.length+.1)s.rope=null;
    }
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
  return {create,step,jump,attach,catchLine,canAttach,release,recover,syncGround,
    HAND_HEIGHT,BODY_HEIGHT,RADIUS,GRAVITY,JUMP_SPEED,MIN_REACH,MAX_REACH,MIN_ROPE,FOOT_SPEED,SPRINT_SPEED};
});
