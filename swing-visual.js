/* Original lightweight swing tether: world-space ribbon and a short, depth-tested attachment accent. */
(function (root) {
  "use strict";
  const api = root.Midnight || (root.Midnight = {});
  const seen = new WeakMap();
  const empty = new Float32Array();
  const launchSeconds = 0.10;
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

  function build(state,camera,time) {
    if (!state || !state.player || !camera || ![camera.x,camera.y,camera.z].every(finite)) return empty;
    const p=state.player;
    const swing=state.swing || p.swing;
    const rope=swing && swing.rope, tether=rope && rope.anchor;
    const end=anchorPoint(tether);
    const x=swing&&finite(swing.x)?swing.x:p.x, z=swing&&finite(swing.z)?swing.z:p.y;
    if (!end || ![x,z].every(finite) || state.mode==="car") {
      seen.delete(state);
      return empty;
    }
    const elevation=finite(swing.y)?swing.y:finite(p.elevation)?p.elevation:0;
    const shoulder=[x,elevation+5.7,z];
    const rigHand=anchorPoint(p.webHand);
    const start=rigHand && length(minus(rigHand,shoulder))<12 ? rigHand : shoulder;
    const eye=[camera.x,camera.y,camera.z];
    const d=minus(end,start), chord=length(d);
    if (!(chord > .2) || chord > 1500) return empty;
    const tangent=scaled(d,1/chord);
    const now=finite(time) ? time : 0;
    const sequence=rope.serial ?? tether.id ?? null;
    const key=end.join(",")+":"+String(sequence);
    let old=seen.get(state);
    if (!old || old.key!==key || now<old.birth){
      old={key,birth:now};
      seen.set(state,old);
    }
    const reportedAge=finite(rope.age)?rope.age:(finite(swing.time)&&finite(rope.attachedAt)?swing.time-rope.attachedAt:null);
    const age=Math.max(0,reportedAge===null?now-old.birth:reportedAge);
    const progress=clamp(age/launchSeconds,0,1);
    if (progress===0) return empty;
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
    const pos=[], across=[], widths=[], shades=[], data=[];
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
      const width=Math.max(base, Math.min(.54,pixelSize*distance*(t<.85?0.96:.81)));
      // Fine bright core with opposite cool and warm-toned edges. No bloom or alpha required.
      const mark=(1+Math.sin(t*32.5+1.2))*0.5;
      pos.push(point); across.push(side);
      widths.push(width*(1-.30*t)*(reached?1:0.79+.21*progress));
      shades.push([[.31,.43,.49], [.65,.77,.83], [.88+.037*mark,.93+.024*mark,.95+.019*mark],
        [.79,.81,.76],[.44,.48,.47]]);
    }
    drawRibbon(data,pos,across,widths,shades);
    const flash=(age-launchSeconds)/0.125;
    if (reached && flash<=1) attachAccent(data,end,tangent,eye,flash,widths[widths.length-1]);
    return new Float32Array(data);
  }
  const visual={build,launchSeconds};
  api.SwingVisual=visual;
  if(typeof module==="object"&&module.exports)module.exports=visual;
})(globalThis);
