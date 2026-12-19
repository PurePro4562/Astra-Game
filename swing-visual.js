/* Original lightweight swing tether: world-space ribbon and a short, depth-tested attachment accent. */
(function (root) {
  "use strict";
  const api = root.Midnight || (root.Midnight = {});
  const seen = new WeakMap();
  const empty = new Float32Array();
  const launchSeconds = 0.10, windUpSeconds = 0.020;
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const minus = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const scaled = (a,s) => [a[0]*s,a[1]*s,a[2]*s];
  const plus = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const length = a => Math.hypot(a[0],a[1],a[2]);
  const unit = a => { const n=length(a); return n > 1e-7 ? scaled(a,1/n) : null; };
  const finite = v => typeof v === "number" && Number.isFinite(v);
  const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
  const smooth = t => t*t*(3-2*t);

  function anchorPoint(a) {
    if (!a) return null;
    if (Array.isArray(a) || ArrayBuffer.isView(a)) return [a[0],a[1],a[2]].every(finite) ? [a[0],a[1],a[2]] : null;
    if (finite(a.x) && finite(a.y) && finite(a.z)) return [a.x,a.y,a.z];
    return null;
  }
  function drawRibbon(data, pos, across, wid, shades) {
    const tiers = [-1,-0.56,0.02,0.51,1];
    const vert = (p,c) => data.push(p[0],p[1],p[2],c[0],c[1],c[2]);
    for (let i=0;i<pos.length-1;i++) {
      for (let k=0;k<tiers.length-1;k++) {
        const a=plus(pos[i],scaled(across[i],wid[i]*tiers[k])),
          b=plus(pos[i],scaled(across[i],wid[i]*tiers[k+1])),
          c=plus(pos[i+1],scaled(across[i+1],wid[i+1]*tiers[k+1])),
          d=plus(pos[i+1],scaled(across[i+1],wid[i+1]*tiers[k]));
        const ca=shades[i][k], cb=shades[i][k+1], cc=shades[i+1][k+1], cd=shades[i+1][k];
        vert(a,ca);vert(b,cb);vert(c,cc);vert(a,ca);vert(c,cc);vert(d,cd);
      }
    }
  }

  function axis(tangent,view,last) {
    let a=unit(cross(tangent,view));
    if (!a && last) a=unit(minus(last,scaled(tangent,dot(last,tangent))));
    if (!a) a=unit(cross(tangent,[0,1,0])) || unit(cross(tangent,[1,0,0])) || [0,0,1];
    return last && dot(a,last)<0 ? scaled(a,-1) : a;
  }

  function attachAccent(data,end,tangent,eye,phase,width) {
    if (phase < 0 || phase >= .995) return;
    const right=axis(tangent,minus(eye,end),null);
    const up=unit(cross(tangent,right)) || [0,1,0];
    // Stay just on the camera side of the tether point where rooftop contact would otherwise z-fight.
    const hub=plus(end,scaled(tangent,-0.13));
    const fade=(1-phase)*(1-phase), radius=0.23+phase*1.7, tipWidth=Math.max(0.06,width*0.42);
    const neutral=[.61+.25*fade,.70+.19*fade,.72+.19*fade];
    const warm=[.66+.23*fade,.61+.22*fade,.54+.27*fade];
    const tiny=(a,b,c,tone) => { for(const p of [a,b,c])data.push(p[0],p[1],p[2],tone[0],tone[1],tone[2]); };
    for (let i=0;i<4;i++) {
      const angle=(i/4)*Math.PI*2+0.36, q=plus(scaled(right,Math.cos(angle)),scaled(up,Math.sin(angle)));
      const p=plus(scaled(right,-Math.sin(angle)),scaled(up,Math.cos(angle)));
      const a=plus(hub,scaled(q, radius*(0.38+i*.055)));
      const b=plus(hub,scaled(q,radius*(0.79+i*.055)*(.55+.45*fade)));
      tiny(plus(a,scaled(p,tipWidth*fade)),minus(a,scaled(p,tipWidth*fade)),b,i===1?warm:neutral);
    }
  }

  function slotFor(side) {
    if (side===-1 || side==="left" || side==="L") return "left";
    if (side===1 || side==="right" || side==="R") return "right";
    return null;
  }

  function castFrom(slot, origins, state, swing, rope, camera, shoulder, eye) {
    const p=state.player, distinct=origins && (Object.hasOwn(origins,"left")||Object.hasOwn(origins,"right"));
    const explicit=anchorPoint(distinct?origins[slot]:origins);
    const matchingLegacy=!camera.firstPerson && (!swing.ropes || swing.ropes.length===1 || swing.rope===rope);
    const rig=explicit || (!camera.firstPerson?anchorPoint(p.webHands?.[slot]):null)
      || (matchingLegacy?anchorPoint(p.webHand):null);
    if (rig && length(minus(rig,shoulder))<12) return rig;
    if (camera.firstPerson && slot) {
      const forward=unit([camera.tx-camera.x,camera.ty-camera.y,camera.tz-camera.z]);
      const right=forward && unit(cross(forward,[0,1,0]));
      if (right && forward) {
        const up=unit(cross(right,forward));
        const q=slot==="left"?-.27:.27;
        return plus(eye,plus(scaled(forward,1.42),plus(scaled(right,q),scaled(up,-.28))));
      }
    }
    if (slotFor(rope.side)) {
      const a=finite(p.angle)?p.angle:finite(swing.heading)?swing.heading:0, sign=slot==="left"?-1:1;
      return plus(shoulder,[-Math.sin(a)*.68*sign,0,Math.cos(a)*.68*sign]);
    }
    return shoulder;
  }

  function appendRope(data, slot, tracks, state, swing, rope, camera, time, origins, x, elevation, z, eye) {
    const tether=rope.anchor, end=anchorPoint(tether);
    if (!end) return;
    const shoulder=[x,elevation+5.7,z], start=castFrom(slot,origins,state,swing,rope,camera,shoulder,eye);
    const d=minus(end,start), chord=length(d);
    if (!(chord > .2) || chord > 1500) return;
    const tangent=scaled(d,1/chord);
    const now=finite(time) ? time : 0;
    const key=rope.serial!=null?"serial:"+rope.serial : tether.id!=null?"anchor:"+tether.id:end.join(",");
    let old=tracks[slot];
    if (!old || old.key!==key || now<old.birth){
      old={key,birth:now,lastAt:now,lastLength:rope.length,reel:0};
      tracks[slot]=old;
    }
    const reportedAge=finite(rope.age)?rope.age:(finite(swing.time)&&finite(rope.attachedAt)?swing.time-rope.attachedAt:null);
    const age=Math.max(0,reportedAge===null?now-old.birth:reportedAge);
    if(now>old.lastAt && finite(rope.length) && finite(old.lastLength)) {
      const dt=Math.max(.006,Math.min(.10,now-old.lastAt));
      const measured=clamp((old.lastLength-rope.length)/(dt*28),-1,1);
      old.reel+=(measured-old.reel)*(1-Math.exp(-dt*15));
      old.lastLength=rope.length;
      old.lastAt=now;
    }
    const progress=clamp((age-windUpSeconds)/(launchSeconds-windUpSeconds),0,1);
    if (progress===0) return;
    // The visible leading end travels quickly out from the hand; sag blends in only after contact.
    const reached=progress>=1, reveal=reached?1:1-(1-progress)**1.11;
    const physicalChord=Math.hypot(end[0]-x,end[1]-(elevation+5.4),end[2]-z);
    const ropeLength=finite(rope.length)?rope.length:physicalChord;
    const slack=rope.tense===true?0:Math.max(0,ropeLength-physicalChord-.13);
    const sag=reached?Math.min(12, chord*.16, Math.sqrt(0.375*chord*slack))*smooth(clamp((age-launchSeconds)/.10,0,1)):0;
    const n=sag>=.06?clamp(Math.ceil(chord/7),6,21):clamp(Math.ceil(chord*reveal/14),2,13);
    const fov=finite(camera.fov) && camera.fov>.1 && camera.fov<2.5?camera.fov:Math.PI*53/180;
    const height=finite(camera.viewportHeight) && camera.viewportHeight>80?camera.viewportHeight:760;
    const pixelSize=2*Math.tan(fov*.5)/height;
    const first=camera.firstPerson===true;
    const ahead=first?unit([camera.tx-camera.x,camera.ty-camera.y,camera.tz-camera.z]):null;
    const pos=[], across=[], widths=[], shades=[];
    let last;
    for (let i=0;i<=n;i++) {
      const t=i/n*reveal, belly=4*t*(1-t), point=plus(start,scaled(d,t));
      // Straight at or near tension; just one gravity-aligned catenary approximation while slack.
      point[1]-=Math.min(sag*belly,Math.max(0,point[1]-.35));
      const slope=[d[0],d[1]-sag*(4-8*t),d[2]], u=unit(slope)||tangent;
      const view=minus(eye,point), side=axis(u,view,last);
      last=side;
      const distance=length(view);
      const base=0.087+0.043*(1-t);
      const depth=ahead?Math.max(.15,-dot(view,ahead)):distance;
      // Projection-aware thickness: about 2–3.5 px along a first-person line; a narrower hand exit.
      const tip=smooth(clamp(t/.115,0,1)), screenScale=1.05+.69*tip;
      const width=first?Math.min(.39,pixelSize*depth*screenScale,
          t<.03?.024+t*.76:.39)
        :Math.max(base,Math.min(.56,pixelSize*distance*(t<.85?1.07:.94)));
      // Small travelling twist in the inner fibres, brighter as the line locks or winds.
      const matching=slot==="left";
      const pulse=.5+.5*Math.cos(t*30.3 + age*(old.reel>.22?13.9:old.reel<-.22?-9.0:5.4));
      const ping=reached?(1-smooth(clamp((age-launchSeconds)/.24,0,1)))*.32:.23;
      const fiber=clamp(.20*pulse + .33*Math.abs(old.reel)+ping + (rope.tense?.24:.045),0,1);
      const core=[.90+.080*fiber,.94+.053*fiber,.974+.026*fiber];
      const cool=[.52+.21*fiber,.70+.20*fiber,.83+.134*fiber];
      const warm=[.76+.16*fiber,.78+.148*fiber,.73+.185*fiber];
      const rail=first?.88:1;
      pos.push(point); across.push(side);
      widths.push(width*(1-.17*t)*(reached?1:0.87+.13*progress));
      shades.push([[.34*rail,.49*rail,.59*rail], matching?cool:warm,core,
        matching?warm:cool,[.48*rail,.54*rail,.57*rail]]);
    }
    drawRibbon(data,pos,across,widths,shades);
    const flash=(age-launchSeconds)/0.125;
    if (reached && flash<=1) attachAccent(data,end,tangent,eye,flash,widths[widths.length-1]);
  }

  function build(state,camera,time,origins=null) {
    if (!state || !state.player || !camera || ![camera.x,camera.y,camera.z].every(finite)) return empty;
    const p=state.player, swing=state.swing || p.swing;
    if (!swing || state.mode==="car") { seen.delete(state); return empty; }
    const x=finite(swing.x)?swing.x:p.x, z=finite(swing.z)?swing.z:p.y;
    if (![x,z].every(finite)) { seen.delete(state); return empty; }
    const available=Array.isArray(swing.ropes)?swing.ropes:swing.rope?[swing.rope]:[];
    const bySide={left:null,right:null};
    for(const r of available){
      if (!r || !anchorPoint(r.anchor)) continue;
      const slot=slotFor(r.side)||(!bySide.right?"right":"left");
      if (!bySide[slot]) bySide[slot]=r;
    }
    if (!bySide.left && !bySide.right) { seen.delete(state); return empty; }
    const tracks=seen.get(state)||{left:null,right:null};
    seen.set(state,tracks);
    const elevation=finite(swing.y)?swing.y:finite(p.elevation)?p.elevation:0;
    const eye=[camera.x,camera.y,camera.z], data=[];
    for(const slot of ["left","right"]){
      if(!bySide[slot]) {tracks[slot]=null;continue;}
      appendRope(data,slot,tracks,state,swing,bySide[slot],camera,time,origins,x,elevation,z,eye);
    }
    return data.length?new Float32Array(data):empty;
  }
  const visual={build,launchSeconds};
  api.SwingVisual=visual;
  if(typeof module==="object"&&module.exports)module.exports=visual;
})(globalThis);


