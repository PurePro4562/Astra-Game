/* Roofline first-person view model. Authored sleeve/skin topology, no external assets. */
(function(root){
  "use strict";
  const api=root.Midnight||(root.Midnight={});
  const TAU=Math.PI*2, FINISH=1/60;
  const valid=Number.isFinite;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
  const v=(x=0,y=0,z=0)=>[x,y,z];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
  const lerp=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=(a,fallback)=>{
    const k=Math.hypot(...a);
    return k>1e-8?scale(a,1/k):(fallback||[0,0,1]);
  };
  const point=o=>o&&valid(o.x)&&valid(o.y)&&valid(o.z)?[o.x,o.y,o.z]:
    Array.isArray(o)&&o.length>=3&&o.slice(0,3).every(valid)?o.slice(0,3):null;
  const frame=d=>{
    const crossUp=cross([0,1,0],d);
    const u=norm(crossUp,norm(cross([0,0,-1],d),[1,0,0]));
    return [u,norm(cross(d,u),[0,1,0])];
  };
  function cameraBasis(c){
    const eye=v(c.x||0,c.y||0,c.z||0);
    const aim=valid(c.tx)&&valid(c.ty)&&valid(c.tz)?sub(v(c.tx,c.ty,c.tz),eye):null;
    const yaw=c.yaw||0, pitch=c.pitch||0;
    const fallback=v(Math.cos(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch));
    const f=norm(aim||fallback,fallback);
    const r=norm(cross(f,[0,1,0]),[-Math.sin(yaw),0,Math.cos(yaw)]);
    return {eye,f,r,u:norm(cross(r,f),[0,1,0])};
  }
  function activePhase(x){
    return x===true || typeof x==="string"&&x!=="idle"&&x!=="none"&&x!=="ground"&&x!=="off" ||
      !!(x&&typeof x==="object"&&x.active!==false&&x.phase!=="idle"&&x.phase!=="none");
  }
  function sideCode(s){
    if(s==="left"||s==="L"||s===-1)return -1;
    if(s==="right"||s==="R"||s===1)return 1;
    if(s==="dual"||s==="both"||s==="bothHands"||s==="b"||s===2)return 2;
    return 0;
  }
  const memories=new WeakMap();
  const ready=(s,c)=>!!(s&&s.player&&c&&c.firstPerson&&s.mode!=="car");
  function getPose(s,c,seconds,view){
    if(!ready(s,c)){ if(s&&typeof s==="object")memories.delete(s); return null; }
    const p=s.player, swing=s.swing||{};
    const rawAspect=(view&&view.height>0?view.width/view.height:0)||c.aspect||c.viewportAspect||1.78;
    const t=valid(seconds)?seconds:valid(swing.time)?swing.time:0, aspect=clamp(rawAspect,.54,3);
    let old=memories.get(s);
    if(old&&(t<old.t || t-old.t>.3))old=null;
    if(old&&old.t===t&&old.yaw===c.yaw&&old.pitch===c.pitch&&old.aspect===aspect)return old.pose;
    const yaw=c.yaw||0, pitch=c.pitch||0;
    const dt=old&&t>old.t?clamp(t-old.t,.004,.075):FINISH;
    const dy=old?angle(old.yaw||0,yaw):0,dp=old?angle(old.pitch||0,pitch):0;
    const k=1-Math.exp(-dt*15);
    const lagX=mix(old?.lagX||0,clamp(-dy/dt*.022,-.074,.074),k);
    const lagY=mix(old?.lagY||0,clamp(dp/dt*.018,-.061,.061),k);
    const motion=Math.hypot(swing.vx||p.vx||0,swing.vz||p.vz||p.vy||0);
    const grounded=swing.grounded!==false;
    const walk=grounded?clamp((motion-1.5)/26,0,1):0;
    const gait=(old?.gait||0)+dt*(5.3+walk*6.5);
    const clock=swing.time??t;
    const rope=swing.rope, secondary=rope?.secondary||swing.rope2||swing.secondRope||swing.secondaryRope||null;
    const independent=Array.isArray(swing.ropes);
    const list=independent?swing.ropes:rope?[rope,...(secondary?[secondary]:[])]:[];
    let left=null,right=null;
    for(const r of list){
      if(!r)continue;
      const side=sideCode(r.side);
      if(side===2){left||=r;right||=secondary||r;}
      else if(side===-1)left||=r;
      else if(!side&&right)left||=r;
      else right||=r;
    }
    if(!independent&&swing.dualWeb===true&&rope&&!left)left=secondary||rope;
    const cm=swing.climb??s.climb??s.climbState;
    const mm=swing.mantle??s.mantle??s.mantleState;
    const mode=String(swing.mode||p.mode||s.mode||"");
    const mantle=valid(cm?.mantle)||activePhase(mm)||/mantle/.test(mode)||cm?.phase==="mantle";
    const climb=mantle||activePhase(cm)||swing.climbing===true||/climb|wall/.test(mode);
    const gripMotion=clamp(Math.hypot(cm?._rise??swing.vy??0,cm?._side??0)/21,0,1.2);
    const climbClock=climb?(valid(cm?.age)?cm.age*4.9:valid(cm?.time)?cm.time*4.9:
      (old?.climbClock||0)+dt*(.20+gripMotion*7.3)):0;
    const climbTime=climbClock/4.9, sinWeight=Math.sin(climbClock+.45)*gripMotion;
    const mantleT=clamp(valid(cm?.mantle)?cm.mantle:valid(mm?.progress)?mm.progress:valid(cm?.progress)?cm.progress:valid(mm?.age)?mm.age/.45:.3,0,1);
    // At narrow aspect ratios, the same shoulders remain visible, not behind the viewport edges.
    const xFactor=clamp(aspect/1.72,.52,1.20), fb=cameraBasis(c);
    const worldVel=v(swing.vx??p.vx??0,swing.vy??p.verticalSpeed??0,swing.vz??p.vz??p.vy??0);
    const vel=v(dot(worldVel,fb.r),dot(worldVel,fb.u),dot(worldVel,fb.f));
    const accel=old?.vel?scale(sub(vel,old.vel),1/Math.max(dt,.009)):v();
    const desiredMotion=v(clamp(-vel[0]/113-accel[0]/1250,-.95,.95),
      clamp(-vel[1]/136-accel[1]/1820,-.94,.94),clamp(-vel[2]/163-accel[2]/2400,-.84,.84));
    const inertia=lerp(old?.inertia||v(),desiredMotion,1-Math.exp(-dt*9.8));
    function poseHand(side, r){
      const previous=old?.pose.hands[side<0?0:1];
      const wave=Math.sin(gait+(side<0?0:Math.PI)), breath=Math.sin(t*1.73+side*.85);
      const off=side*Math.sin(t*2.27+side)*.006;
      let wrist=v(side*(.405*xFactor)+lagX+off,-.385+lagY+breath*.009+wave*walk*.035,1.15+wave*walk*.087);
      let elbow=v(side*(.57*xFactor)+lagX*.35,-.667+lagY*.35,.65-wave*walk*.025);
      let d=norm(v(-side*.11,.067+walk*.13*wave,1));
      let curl=.64+walk*.12, roll=-side*.29;
      let stance="idle";
      if(!grounded){
        wrist[0]+=side*.022*xFactor; wrist[1]+=.018;
        d=norm(v(-side*.16,.22+clamp(-(swing.vy||0)*.003,-.10,.20),1));
        curl=.44; stance="air";
      }
      let beat=stance, tension=0, reel=0, serial=null, ropeLength=null, releaseAge=Infinity;
      const opposite=side<0?right:left;
      const flutter=Math.sin((t*6.1)+side*1.05);
      if(r){
        const age=valid(r.age)?r.age:valid(r.attachedAt)?Math.max(0,clock-r.attachedAt):.25;
        serial=r.serial??r.anchor?.id??side;
        ropeLength=valid(r.length)?r.length:null;
        const same=previous?.stance==="web"&&previous.serial===serial;
        const wind=smooth(age/.026)*(1-smooth((age-.032)/.081));
        const deploy=smooth((age-.019)/.089);
        const settle=smooth((age-.115)/.20);
        const catchHit=smooth((age-.092)/.047)*(1-smooth((age-.146)/.16));
        const source=point(r.anchor), target=source?norm(sub(source,fb.eye)):fb.f;
        const local=v(clamp(dot(target,fb.r),-.74,.74),clamp(dot(target,fb.u),-.25,.95),Math.max(.40,dot(target,fb.f)));
        const stretch=clamp(-dot(worldVel,target)/105,-.25,.38);
        const demand=r.tense?clamp(.72+stretch,.26,1):clamp(.08+stretch*.34,0,.28);
        tension=mix(same?(previous.tension??demand):demand,demand,1-Math.exp(-dt*13));
        const rate=same&&ropeLength!==null&&previous.ropeLength!==null
          ?clamp((previous.ropeLength-ropeLength)/Math.max(dt,.008)/28,-1,1):0;
        reel=mix(same?(previous.reel||0):0,rate,1-Math.exp(-dt*16));
        const both=!!left&&!!right, counter=both?.72:1;
        const pull=clamp(Math.abs(tension)*settle,0,1);
        const kick=(1-settle)*deploy;
        const short=clamp(reel,0,1), pay=clamp(-reel,0,1);
        const braceTilt=local[0]*.045 + tension*side*.025;
        const launchWrist=grounded
          ?v(wrist[0]+side*.103*xFactor,wrist[1]-.148,wrist[2])
          :v(wrist[0],wrist[1]-.035,wrist[2]-.02);
        const loadingWrist=v(launchWrist[0]+side*.065*xFactor*wind,
          launchWrist[1]-.057*wind,launchWrist[2]-.18*wind);
        const targetWrist=v(
          side*((both?.30:.237)*xFactor)+lagX*.66+local[0]*.065+braceTilt
            +counter*inertia[0]*(.045+.032*pull)+counter*flutter*.012,
          -.181+local[1]*.075+lagY*.61 + inertia[1]*(.035+.025*pull)
            +flutter*(.008+.012*(1-tension)) +.088*kick-.076*catchHit-.074*pull-.112*short+.037*pay,
          1.45+.193*kick-.155*catchHit-.106*pull-.158*short+.087*pay+.074*inertia[2]
        );
        wrist=lerp(loadingWrist,targetWrist,deploy);
        elbow=lerp(elbow,v(side*(.52*xFactor)+lagX*.27 +inertia[0]*.032,
          -.63+.091*kick-.044*pull-.071*short +inertia[1]*.022,.74+.036*kick-.041*short),deploy);
        d=norm(lerp(norm(v(d[0],d[1]-.16*wind,d[2])),
          norm(v(-side*.19+local[0]*.72+inertia[0]*.09,.11+local[1]*.92+.19*kick-.15*short-.07*pull,
            local[2]+.19)),deploy));
        curl=clamp(mix(.56+.20*wind,.12+.46*pull+.24*short+.15*catchHit-.08*pay,deploy),.08,.88);
        roll=mix(roll-side*.18*wind,-side*(.36+.16*pull+.23*short) + inertia[0]*.11+local[0]*.18,deploy);
        stance="web";
        beat=age<.05?"load":age<.12?"reach":age<.25?"catch":short>.24?"reel":pay>.24?"pay":tension>.37?"taut":"slack";
      }else if(climb){
        const cycleDelta=(climbTime*4.9/TAU)+(side<0?0:.5);
        const phase=((cycleDelta%1)+1)%1;
        const lift=smooth((phase-.015)/.240);
        const weight=smooth((phase-.29)/.205);
        const letGo=smooth((phase-.73)/.24);
        const press=smooth((phase-.22)/.085)*(1-smooth((phase-.74)/.14));
        const pull=weight*(1-letGo);
        const reach=lift*(1-.77*weight)*(1-letGo);
        if(mantle){
          const plant=smooth(mantleT/.275), shift=smooth((mantleT-.22)/.235),
            push=smooth((mantleT-.46)/.30), drop=smooth((mantleT-.76)/.23);
          wrist=v(side*(.355+.095*shift-.028*drop)*xFactor+lagX*.24,
            -.205+.336*plant-.093*shift-.258*push-.216*drop+lagY*.36,
            1.13+.395*plant-.115*shift-.12*push+.045*drop);
          elbow=v(side*(.575+.046*shift)*xFactor+lagX*.17,-.61+.21*plant-.15*push-.117*drop,.71+.105*plant-.025*drop);
          d=norm(v(-side*(.08+.13*shift),.31+.62*plant-.84*push-.12*drop,.88+.32*push));
          curl=clamp(.44-.30*plant+.34*shift-.31*push+.15*drop,.07,.60);
          roll=-side*(.22+.45*shift-.19*push);
          beat=mantleT<.28?"ledge-reach":mantleT<.52?"ledge-load":mantleT<.78?"ledge-push":"clear";
        }else{
          const sideStep=clamp((cm?._side||0)/15,-1,1);
          wrist=v(side*(.357+.054*reach+.039*pull)*xFactor + lagX*.24 -sideStep*.055 +sinWeight*.054,
            -.281+.337*reach-.119*pull+lagY*.38,1.125+.292*lift-.18*pull-.128*letGo);
          elbow=v(side*(.57+.065*pull)*xFactor +lagX*.20 +sinWeight*.035,
            -.64+.178*reach-.073*pull,.68+.08*reach+.043*pull);
          d=norm(v(-side*(.065+.20*reach)+sideStep*.11,.21+.66*reach-.13*pull,.83+.15*pull));
          curl=clamp(.29-.21*reach+.52*press+.08*pull,.10,.84);
          roll=-side*(.20+.43*press-.13*reach);
          beat=phase<.25?"raise":phase<.43?"plant":phase<.76?"pull":"recover";
        }
        stance=mantle?"mantle":"climb";
      }else if(opposite){
        const oppositeAge=valid(opposite.age)?opposite.age:.22;
        const waiting=clamp(1-oppositeAge/.28,0,1);
        const load=opposite.tense?1:.45;
        wrist=v(side*(.49+.05*load)*xFactor+lagX*.54+inertia[0]*.10,
          -.321+lagY*.55+inertia[1]*.10-.046*waiting+flutter*.017,
          1.12+.09*load+.071*inertia[2]+flutter*.014);
        elbow=v(side*(.61+.015*load)*xFactor+lagX*.36,-.691+.027*inertia[1],.68+.029*inertia[2]);
        d=norm(v(-side*.05+inertia[0]*.21,.03+inertia[1]*.24+.096*load,.89));
        curl=clamp(.26+.18*load-.10*waiting+flutter*.038,.12,.63);
        roll=-side*(.23+.26*load)+inertia[0]*.21;
        stance="brace";beat="counterbalance";
      }
      if(stance==="idle"){
        // Rest low and slightly out; this is the calm silhouette from the previous pass.
        wrist[0]+=side*.103*xFactor; wrist[1]-=.148;
        elbow[0]+=side*.072*xFactor; elbow[1]-=.155;
        d=norm(v(d[0],-.105+walk*.15*wave,d[2]));
        curl=.39+walk*.15;
      }else if(stance==="air"){
        wrist[0]+=inertia[0]*.081;
        wrist[1]+=inertia[1]*.096;wrist[2]+=inertia[2]*.061;
        roll+=inertia[0]*.19+flutter*.05;
        d=norm(v(d[0]+inertia[0]*.19,d[1]+inertia[1]*.19,d[2]));
        beat="drift";
      }
      if(!r && previous){
        if(previous.stance==="web")releaseAge=0;
        else if(valid(previous.releaseAge))releaseAge=previous.releaseAge+dt;
        if(releaseAge<.34){
          const peak=releaseAge/.34;
          const whip=smooth((peak+.115)/.235)*(1-smooth((peak-.27)/.68));
          wrist[0]+=side*.11*xFactor*whip;
          wrist[1]+=.191*whip;wrist[2]+=.073*whip;
          elbow[0]+=side*.049*xFactor*whip;
          d=norm(v(d[0]-side*.13*whip,d[1]+.13*whip,d[2]));
          curl=Math.max(.12,curl-.28*whip);roll+=side*.22*whip;
          beat="release";
        }
      }
      const [xU,yU]=frame(d);
      let u=add(scale(xU,Math.cos(roll)),scale(yU,Math.sin(roll)));
      if(previous && t>old.t){
        // Each arm carries its own inertia: shooting reacts quickly, release has follow-through,
        // and a new mantle follows the last planted pose instead of jumping both wrists.
        const rate=stance==="web"?(beat==="reach"?38:previous.stance==="web"?25:31)
          :beat==="release"?16:stance==="mantle"?23:stance==="climb"?28:stance==="brace"?21:17;
        const response=1-Math.exp(-dt*rate);
        wrist=lerp(previous.wrist,wrist,response);
        elbow=lerp(previous.elbow,elbow,response);
        d=norm(lerp(previous.d,d,response),d);
        const mixed=lerp(previous.u,u,response);
        u=norm(sub(mixed,scale(d,dot(mixed,d))),frame(d)[0]);
        curl=mix(previous.curl,curl,response);
      }
      const n=norm(cross(d,u),yU);
      const emitter=add(add(wrist,scale(d,.194)),scale(n,.019));
      return {side,wrist,elbow,d,u,n,curl,stance,beat,emitter,tension,reel,serial,ropeLength,releaseAge};
    }
    const pose={hands:[poseHand(-1,left),poseHand(1,right)],frame:fb,time:t,aspect};
    memories.set(s,{t,yaw,pitch,aspect,lagX,lagY,gait,climbClock,vel,inertia,pose});
    return pose;
  }
  function handPoints(state,c,time,view) {
    const p=getPose(state,c,time,view);
    if(!p)return null;
    const f=p.frame;
    const world=a=>{
      const q=add(f.eye,add(scale(f.r,a[0]),add(scale(f.u,a[1]),scale(f.f,a[2]))));
      return {x:q[0],y:q[1],z:q[2]};
    };
    return {left:world(p.hands[0].emitter),right:world(p.hands[1].emitter)};
  }

  // Profiled armor-free cloth and human hands, high enough tessellation for view-model silhouettes.
  const textile=[.130,.153,.179], panel=[.103,.127,.151], cuff=[.098,.116,.139],
    raised=[.164,.185,.208], skin=[.66,.433,.346], knuckle=[.653,.407,.325],
    nail=[.715,.494,.417];
  const mult=(c,t)=>c.map(x=>clamp(x*t,0,1));
  function writer(target){
    const data=target instanceof Float32Array?target:new Float32Array(65536); let i=0;
    const addVert=(p,n,c,g)=>{
      if(i+10>data.length)throw RangeError("First-person mesh capacity exceeded");
      data[i++]=p[0];data[i++]=p[1];data[i++]=p[2];
      data[i++]=n[0];data[i++]=n[1];data[i++]=n[2];
      data[i++]=c[0];data[i++]=c[1];data[i++]=c[2];data[i++]=g;
    };
    return {v:addVert,done:()=>data.subarray(0,i)};
  }
  const ring=(p,rx,ry,shade=1)=>({p,rx,ry,shade});
  function tube(output, rings, count, color, gloss, texture, basis=null, trim=true){
    const points=[];
    for(let a=0;a<rings.length;a++){
      const row=rings[a], prev=rings[Math.max(0,a-1)], next=rings[Math.min(rings.length-1,a+1)];
      const d=norm(sub(next.p,prev.p)), start=basis?.[0];
      const u=start?norm(sub(start,scale(d,dot(start,d))),frame(d)[0]):frame(d)[0];
      const n=norm(cross(d,u));
      const segment=[];
      for(let b=0;b<count;b++){
        const k=b*TAU/count, cs=Math.cos(k), sn=Math.sin(k);
        const style=texture?texture(k,a,b):1;
        const open=typeof style==="number" ? {f:style,d:1} : style;
        const radius=open.d??1, p=add(row.p,add(scale(u,cs*row.rx*radius),scale(n,sn*row.ry*radius)));
        const radial=norm(add(scale(u,cs/row.rx),scale(n,sn/row.ry)));
        const surf=norm(add(radial,scale(d,(prev.rx-next.rx)*.45)));
        const c=mult(open.color||color,row.shade*(open.f??1));
        segment.push({p,n:surf,c});
      }
      points.push(segment);
    }
    const out=a=>output.v(a.p,a.n,a.c,gloss);
    for(let i=0;i<points.length-1;i++)for(let j=0;j<count;j++){
      const k=(j+1)%count, a=points[i][j],b=points[i][k],c=points[i+1][k],d=points[i+1][j];
      out(a);out(b);out(c);out(a);out(c);out(d);
    }
    if(!trim)return;
    for(const idx of [0,points.length-1]){
      const d=idx===0?norm(sub(rings[0].p,rings[1].p)):norm(sub(rings[idx].p,rings[idx-1].p));
      const end=rings[idx].p, p=points[idx];
      for(let i=0;i<count;i++){
        const j=(i+1)%count, a=idx===0?p[j]:p[i],b=idx===0?p[i]:p[j];
        output.v(a.p,d,a.c,gloss);output.v(b.p,d,b.c,gloss);output.v(end,d,mult(color,.96),gloss);
      }
    }
  }
  function meshedHand(o,h){
    const {side,wrist,elbow,d,u,n,curl}=h;
    const sleeve=norm(sub(wrist,elbow)), sleeveU=frame(sleeve);
    const at=(p,t)=>add(p,scale(sleeve,t));
    const middle=lerp(elbow,wrist,.39), gather=lerp(elbow,wrist,.72);
    const clothRow=(k,i,j)=>{
      const crease=.026*Math.sin(k*3+i*.64)+.014*Math.cos(k*6-i*.87);
      const grip=i===0?0:i===5?.012:1;
      return {f:.96+.09*Math.sin(k+.68)+(.047*Math.sin(k*5+i*.5))*grip,d:1+crease,
        color:j===6||j===7?panel:textile};
    };
    tube(o,[ring(at(elbow,-.04),.158,.132,.79),ring(elbow,.151,.129,.84),ring(middle,.128,.106,.95),
      ring(gather,.107,.091,1.0),ring(at(wrist,-.097),.090,.079,.97),
      ring(at(wrist,-.054),.080,.066,.95)],12,textile,.10,clothRow,sleeveU);
    tube(o,[ring(at(wrist,-.102),.091,.081,.86),ring(at(wrist,-.091),.092,.082,.96),
      ring(at(wrist,-.055),.084,.072,1.06),ring(at(wrist,-.040),.078,.064,.84)],
      12,cuff,.14,(k,i,j)=>({f:j%3===0?1.15:.95,color:i===1?raised:cuff}),sleeveU);
    const pos=(z,x=0,y=0)=>add(wrist,add(scale(d,z),add(scale(u,x),scale(n,y))));
    tube(o,[
      ring(pos(-.069),.046,.039,.91),ring(pos(-.022),.050,.041,.99),ring(pos(.022,.002*side,-.002),.056,.042,1),
      ring(pos(.069,-.008*side,.003),.072,.042,.99),ring(pos(.107,-.001*side,.005),.069,.036,1.018),
      ring(pos(.133,.005*side,.002),.061,.028,1.008),ring(pos(.150,.006*side,-.002),.050,.020,.97)
    ],12,skin,.40,(k,i)=>({f:.94+.085*Math.max(0,Math.sin(k))+.029*Math.cos(k*3+i*.73),d:1+.025*Math.sin(k*4+i),color:i===5?knuckle:skin}),[u,n]);
    const digitData=[
      // index knuckle center, first-phalanx length scale, thickest radius, spread
      [-.048,.155,.019,-.13],[-.014,.171,.019,.012],[.022,.154,.018,.10],[.051,.121,.016,.20]
    ];
    function fingernail(near,distal,span,back,radius,l){
      const width=radius*.62, U=scale(span,width), Y=scale(back,radius*.59);
      const mid=add(near,Y), front=add(add(near,scale(distal,l)),scale(back,radius*.47));
      const normal=norm(add(back,scale(distal,.23)));
      const V=(p,z=1)=>o.v(p,normal,mult(nail,z),.58);
      const a=add(mid,scale(U,-.80)),b=add(mid,scale(U,.81)),c=add(front,scale(U,.49)),e=add(front,scale(U,-.47));
      V(a);V(b,.97);V(c);V(a);V(c);V(e,1.025);
    }
    for(let k=0;k<4;k++){
      const [x,size,r,splay]=digitData[k];
      const b0=pos(.131-(k===3?.015:0),x*side,.010), bend=curl*(1.02+k*.075);
      const dl=(a,b)=>norm(add(add(scale(d,Math.cos(a)),scale(n,-Math.sin(a))),scale(u,side*b)));
      const f0=dl(bend*.30,splay*(1-curl*.48)), f1=dl(bend*1.29,splay*.61), f2=dl(bend*2.10,splay*.24), f3=dl(bend*2.20,splay*.16);
      const b1=add(b0,scale(f0,size*.33)), b2=add(b1,scale(f1,size*.32)), b3=add(b2,scale(f2,size*.23));
      const tip=add(b3,scale(f3,size*.075));
      const back=norm(cross(f3,norm(sub(u,scale(f3,dot(u,f3))))),n);
      tube(o,[ring(b0,r*.98,r*.88,1.02),ring(lerp(b0,b1,.68),r*.95,r*.82,.99),
        ring(b1,r*.92,r*.86,.96),ring(b2,r*.76,r*.72,1.006),ring(b3,r*.59,r*.64,.99),
        ring(tip,r*.34,r*.43,.96)],8,skin,.45,(a,i)=>({f:.97+.065*Math.sin(a),color:i===2?knuckle:skin}),[u,n]);
      if(curl<.85)fingernail(lerp(b2,b3,.42),f3,u,back,r,size*.105);
    }
    const inner=scale(u,-side), t0=pos(.050,-side*.043,-.006);
    const td0=norm(add(add(scale(d,.55),scale(inner,.74)),scale(n,-.31)));
    const td1=norm(add(add(scale(d,.83),scale(inner,.44-.27*curl)),scale(n,-.40)));
    const td2=norm(add(add(scale(d,.69),scale(inner,.12-.46*curl)),scale(n,-.37-.21*curl)));
    const t1=add(t0,scale(td0,.044)),t2=add(t1,scale(td1,.051)),t3=add(t2,scale(td2,.035));
    const thumbU=norm(sub(u,scale(td2,dot(u,td2))),u),thumbN=norm(cross(td2,thumbU),n);
    tube(o,[ring(t0,.030,.025,.98),ring(t1,.026,.023,1.015),ring(t2,.021,.019,.995),
      ring(lerp(t2,t3,.70),.016,.015,.96),ring(t3,.010,.009,.95)],9,skin,.44,(k,i)=>({f:.97+.07*Math.sin(k),color:i===2?knuckle:skin}),[u,n]);
    fingernail(lerp(t2,t3,.34),td2,thumbU,thumbN,.018,.019);
  }
  function build(state,c,time,view){
    const pose=getPose(state,c,time,view);
    if(!pose)return new Float32Array();
    const out=writer();
    for(const h of pose.hands)meshedHand(out,h);
    return out.done();
  }

  const VS=[
    "attribute vec3 aPosition; attribute vec3 aNormal; attribute vec4 aFinish;",
    "uniform vec2 uProjection;",
    "varying vec3 vP; varying vec3 vN; varying vec4 vFinish;",
    "void main(){",
    "   vP=aPosition;vN=aNormal;vFinish=aFinish;",
    "   gl_Position=vec4(aPosition.xy*uProjection,1.04918*aPosition.z-.245902,aPosition.z);",
    "}"
  ].join("\n");
  const FS=[
    "precision mediump float;",
    "varying vec3 vP; varying vec3 vN; varying vec4 vFinish;",
    "void main(){",
    "  vec3 n=normalize(vN), view=normalize(-vP);",
    "  vec3 blue=normalize(vec3(.54,.79,-.46));",
    "  vec3 amber=normalize(vec3(-.66,.52,-.51));",
    "  float key=max(dot(n,blue),0.), warm=max(dot(n,amber),0.);",
    "  float rim=pow(1.-max(dot(view,n),0.),3.);",
    "  vec3 shade=vec3(.44,.48,.57)+vec3(.41,.49,.58)*key+vec3(.38,.26,.17)*warm;",
    "  float glint=pow(max(dot(n,normalize(view+blue)),0.),mix(11.,30.,vFinish.a));",
    "  float wristBounce=clamp(vP.y+.12,-.4,.8)*.06;",
    "  vec3 color=vFinish.rgb*(shade+wristBounce)+vec3(.39,.49,.62)*(vFinish.a*.16*glint+rim*.027);",
    "  gl_FragColor=vec4(color,1.);",
    "}"
  ].join("\n");
  function create(gl) {
    if(!gl)return null;
    function shader(type,src){
      const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){
        const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(msg||"Unable to initialize hand shading");
      }
      return s;
    }
    let vs,fs,prog,mesh,vao;
    let ext=null, bindVao=null, deleteVao=null, vaoBinding=null;
    const attrib=[0,1,2], scratch=new Float32Array(65536);
    try{
      vs=shader(gl.VERTEX_SHADER,VS);fs=shader(gl.FRAGMENT_SHADER,FS);
      prog=gl.createProgram();gl.attachShader(prog,vs);gl.attachShader(prog,fs);
      gl.bindAttribLocation(prog,attrib[0],"aPosition");
      gl.bindAttribLocation(prog,attrib[1],"aNormal");
      gl.bindAttribLocation(prog,attrib[2],"aFinish");
      gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog)||"Unable to link the hand shader");
    }catch(err){
      if(prog)gl.deleteProgram(prog);
      throw err;
    } finally {if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);}
    const projection=gl.getUniformLocation(prog,"uProjection");
    if(typeof gl.createVertexArray==="function"){
      vao=gl.createVertexArray();bindVao=x=>gl.bindVertexArray(x);
      deleteVao=x=>gl.deleteVertexArray(x);vaoBinding=gl.VERTEX_ARRAY_BINDING;
    } else if((ext=gl.getExtension("OES_vertex_array_object"))){
      vao=ext.createVertexArrayOES();bindVao=x=>ext.bindVertexArrayOES(x);
      deleteVao=x=>ext.deleteVertexArrayOES(x);vaoBinding=ext.VERTEX_ARRAY_BINDING_OES;
    }
    const configure=()=>{
      gl.enableVertexAttribArray(attrib[0]);gl.vertexAttribPointer(attrib[0],3,gl.FLOAT,false,40,0);
      gl.enableVertexAttribArray(attrib[1]);gl.vertexAttribPointer(attrib[1],3,gl.FLOAT,false,40,12);
      gl.enableVertexAttribArray(attrib[2]);gl.vertexAttribPointer(attrib[2],4,gl.FLOAT,false,40,24);
    };
    const priorArray=gl.getParameter(gl.ARRAY_BUFFER_BINDING),priorVAO=vao?gl.getParameter(vaoBinding):null;
    mesh=gl.createBuffer();
    try{
      if(vao)bindVao(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh);
      gl.bufferData(gl.ARRAY_BUFFER,scratch.byteLength,gl.DYNAMIC_DRAW);
      if(vao)configure();
    } finally {
      if(vao)bindVao(priorVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER,priorArray);
    }
    function draw(state,c,time,view){
      const pose=getPose(state,c,time,view);
      if(!pose)return false;
      const out=writer(scratch);
      for(const h of pose.hands)meshedHand(out,h);
      const vertices=out.done();
      if(!vertices.length)return false;
      const prevProgram=gl.getParameter(gl.CURRENT_PROGRAM), oldArray=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const oldVAO=vao?gl.getParameter(vaoBinding):null;
      const depth=gl.isEnabled(gl.DEPTH_TEST), blend=gl.isEnabled(gl.BLEND), cull=gl.isEnabled(gl.CULL_FACE);
      const depthFn=gl.getParameter(gl.DEPTH_FUNC),depthWrite=gl.getParameter(gl.DEPTH_WRITEMASK),range=gl.getParameter(gl.DEPTH_RANGE);
      const saved=vao?null:attrib.map(i=>({
        i, on:gl.getVertexAttrib(i,gl.VERTEX_ATTRIB_ARRAY_ENABLED),
        buf:gl.getVertexAttrib(i,gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING),
        size:gl.getVertexAttrib(i,gl.VERTEX_ATTRIB_ARRAY_SIZE),
        type:gl.getVertexAttrib(i,gl.VERTEX_ATTRIB_ARRAY_TYPE),
        flag:gl.getVertexAttrib(i,gl.VERTEX_ATTRIB_ARRAY_NORMALIZED),
        stride:gl.getVertexAttrib(i,gl.VERTEX_ATTRIB_ARRAY_STRIDE),
        offset:gl.getVertexAttribOffset(i,gl.VERTEX_ATTRIB_ARRAY_POINTER)
      }));
      try{
        gl.useProgram(prog);
        if(vao)bindVao(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER,mesh);
        if(!vao)configure();
        gl.bufferSubData(gl.ARRAY_BUFFER,0,vertices);
        const fov=valid(c.fov)?clamp(c.fov,.51,1.67):.96;
        const f=1/Math.tan(fov*.5);
        gl.uniform2f(projection,f/pose.aspect,f);
        // Draw over world geometry in the lowest depth interval; don't clear or bind a framebuffer.
        gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.depthRange(0,.075);gl.depthFunc(gl.LEQUAL);
        gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES,0,vertices.length/10);
      } finally {
        if(vao)bindVao(oldVAO);
        else for(const a of saved){
          if(a.buf){
            gl.bindBuffer(gl.ARRAY_BUFFER,a.buf);
            gl.vertexAttribPointer(a.i,a.size,a.type,a.flag,a.stride,a.offset);
          }
          if(a.on)gl.enableVertexAttribArray(a.i);else gl.disableVertexAttribArray(a.i);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER,oldArray);
        gl.depthRange(range[0],range[1]);gl.depthFunc(depthFn);gl.depthMask(depthWrite);
        if(depth)gl.enable(gl.DEPTH_TEST);else gl.disable(gl.DEPTH_TEST);
        if(blend)gl.enable(gl.BLEND);else gl.disable(gl.BLEND);
        if(cull)gl.enable(gl.CULL_FACE);else gl.disable(gl.CULL_FACE);
        gl.useProgram(prevProgram);
      }
      return true;
    }
    return {draw,dispose(){if(vao)deleteVao(vao);gl.deleteBuffer(mesh);gl.deleteProgram(prog);}};
  }
  const model={create,build,handPoints,viewPose:getPose,vertexStride:10};
  api.Hands3D=model;
  if(typeof module==="object"&&module.exports)module.exports=model;
})(globalThis);


