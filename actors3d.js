/* Low-poly actor meshes for the third-person district. No GPU or DOM dependencies. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  (root.Midnight || (root.Midnight = {})).Actors3D = api;
})(globalThis, function () {
  "use strict";
  const TAU = 2 * Math.PI, STRIDE = 6;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const pos = (x,y,z) => [x,y,z];
  const coat = [.22,.31,.33], hem = [.16,.24,.26], edge = [.31,.41,.42];
  const pant = [.20,.23,.25], boot = [.075,.098,.108], sole = [.15,.16,.16];
  const hood = [.26,.35,.37], skin = [.63,.46,.38], scarf = [.66,.27,.24];
  const tread = [.085,.095,.104], rubber = [.115,.126,.136], rim = [.44,.49,.51], hub = [.25,.28,.28];
  const paint = [.27,.46,.46], lowPaint = [.17,.32,.33], roof = [.23,.37,.38];
  const trim = [.16,.20,.20], chrome = [.53,.61,.60], glass = [.13,.21,.25], windscreen = [.17,.29,.32];
  const headlamp = [.86,.85,.66], tailLamp = [.80,.13,.10], plate = [.64,.65,.54];

  function tri(out,a,b,c,color,lit=true) {
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
    const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, mag=Math.hypot(nx,ny,nz);
    if(mag<1e-8) return;
    const k=lit ? .68+.30*Math.max(0,(-.41*nx+.82*ny-.40*nz)/mag) : 1;
    for(const point of [a,b,c]) out.push(point[0],point[1],point[2],color[0]*k,color[1]*k,color[2]*k);
  }
  function quad(out,a,b,c,d,color,lit=true) {
    tri(out,a,b,c,color,lit);
    tri(out,a,c,d,color,lit);
  }
  // A ring winds clockwise when seen from directly above (+Y).
  function rect(x0,x1,y,z0,z1,bevel=0) {
    const b=clamp(bevel,0,Math.min(x1-x0,z1-z0)*.49);
    if(!b) return [pos(x0,y,z0),pos(x1,y,z0),pos(x1,y,z1),pos(x0,y,z1)];
    return [pos(x0+b,y,z0),pos(x1-b,y,z0),pos(x1,y,z0+b),pos(x1,y,z1-b),
      pos(x1-b,y,z1),pos(x0+b,y,z1),pos(x0,y,z1-b),pos(x0,y,z0+b)];
  }
  function loft(out,lo,hi,colors,cap=true) {
    for(let i=0;i<lo.length;i++){
      const j=(i+1)%lo.length;
      const c=Array.isArray(colors[0]) ? colors[i%colors.length] : colors;
      quad(out,lo[i],hi[i],hi[j],lo[j],c);
    }
    if(!cap) return;
    const c=Array.isArray(colors[0]) ? colors[0] : colors;
    for(let i=1;i<lo.length-1;i++){
      tri(out,lo[0],lo[i],lo[i+1],c);
      tri(out,hi[0],hi[i+1],hi[i],c);
    }
  }
  function box(out,x0,x1,y0,y1,z0,z1,color,b=0) {
    loft(out,rect(x0,x1,y0,z0,z1,b),rect(x0,x1,y1,z0,z1,b),color);
  }
  function shape(make) {
    const out=[];
    make(out);
    return new Float32Array(out);
  }

  const body = shape(o => {
    // Hip-length waterproof coat. Broad shoulders taper into hanging lower panels.
    loft(o,rect(-.65,.62,3.0,-1.07,1.07,.26),rect(-.70,.71,4.16,-1.01,1.01,.24),hem);
    loft(o,rect(-.70,.71,4.16,-1.01,1.01,.24),rect(-.69,.65,5.59,-1.35,1.35,.33),coat);
    loft(o,rect(-.69,.65,5.59,-1.35,1.35,.33),rect(-.52,.60,6.03,-.74,.74,.23),coat);
    box(o,-.09,.38,5.92,6.68,-.49,.49,scarf,.16);
    box(o,.63,.71,3.17,5.75,-.045,.045,edge);
    // Contrast on the back makes the player easy to read against wet asphalt.
    box(o,-.724,-.681,5.16,5.24,-.68,.68,edge);
    box(o,-.713,-.648,4.30,4.73,-.22,.24,[.42,.43,.33],.03);
    box(o,-.679,-.630,3.30,3.47,-.63,.61,edge);
    for(const z of [-.81,.81]){
      box(o,.65,.76,3.60,4.19,z-.16,z+.16,hem,.04);
      box(o,.748,.785,4.09,4.18,z-.15,z+.15,edge);
    }
    // The hood has a rain brim and leaves a warm face inset visible from the front.
    loft(o,rect(-.59,.64,6.36,-.63,.63,.22),rect(-.80,.67,7.43,-.73,.73,.27),hood);
    loft(o,rect(-.80,.67,7.43,-.73,.73,.27),rect(-.56,.50,7.91,-.51,.51,.21),hood);
    box(o,.53,.755,6.55,7.40,-.46,.46,skin,.17);
    box(o,.70,.79,7.22,7.29,-.365,.365,[.22,.18,.17],.04);
    box(o,.615,.867,7.42,7.58,-.52,.52,hem,.16);
  });

  const arm = shape(o => {
    loft(o,rect(-.28,.24,-1.48,-.28,.28,.11),rect(-.38,.37,.03,-.36,.36,.13),coat);
    box(o,-.26,.26,-2.35,-1.40,-.26,.26,coat,.08);
    box(o,-.27,.27,-2.40,-2.16,-.27,.27,edge,.08);
    box(o,-.22,.26,-2.79,-2.38,-.22,.22,skin,.075);
  });
  const leg = shape(o => {
    loft(o,rect(-.29,.32,-2.64,-.31,.31,.12),rect(-.42,.40,.15,-.39,.39,.15),pant);
    box(o,-.33,.70,-3.25,-2.58,-.34,.34,boot,.13);
    box(o,-.37,.77,-3.32,-3.13,-.35,.35,sole,.12);
  });

  const carBody = shape(o => {
    loft(o,rect(-10.65,10.65,1.82,-4.98,4.98,1.01),rect(-11,11,2.53,-5.52,5.52,1.17),trim);
    loft(o,rect(-11,11,2.53,-5.52,5.52,1.17),rect(-10.82,10.60,4.78,-5.44,5.44,1.16),lowPaint);
    loft(o,rect(-10.82,10.60,4.78,-5.44,5.44,1.16),rect(-9.95,9.94,5.50,-5.05,5.05,.90),paint);
    // Sloped windshield and backlight keep the sedan from reading as a second box.
    const sill=rect(-6.94,5.78,5.40,-4.47,4.47);
    const canopy=rect(-4.90,2.68,8.34,-3.89,3.89);
    loft(o,sill,canopy,[glass,windscreen,glass,windscreen],false);
    loft(o,rect(-5.02,2.80,8.26,-3.98,3.98,.42),rect(-4.50,2.18,8.61,-3.64,3.64,.38),roof);
    box(o,9.72,10.58,3.24,4.54,-2.11,2.11,trim,.11);
    for(let y=3.45;y<=4.43;y+=.41) box(o,10.53,10.65,y,y+.12,-2.00,2.00,chrome);
    box(o,10.55,11.10,2.35,2.81,-4.95,4.95,trim,.19);
    box(o,-11.14,-10.45,2.35,2.78,-5.02,5.02,trim,.2);
    box(o,-11.05,-10.81,3.00,3.67,-1.08,1.08,plate,.06);
    box(o,-11.08,-10.98,3.28,3.38,-.69,.70,trim);
    box(o,-10.83,-10.73,4.13,4.30,-.58,.58,chrome);
    box(o,-10.12,-9.68,5.46,5.69,-3.89,3.89,roof,.22);
    for(const side of [-1,1]){
      const z=5.43*side, zl=z-.11, zh=z+.11;
      box(o,-8.85,8.12,4.61,4.72,zl,zh,chrome);
      box(o,-8.79,8.30,3.15,3.33,zl,zh,trim);
      for(const x of [-3.53,1.98]) box(o,x-.38,x+.38,4.95,5.09,zl-.26*side,zh-.26*side,chrome);
      box(o,3.43,4.38,5.63,6.16,zl+.42*side,zh+.42*side,trim,.09);
      const za=4.49*side, zb=3.93*side;
      const w=.075;
      quad(o,pos(-1.10,5.42,za),pos(-1.10,8.31,zb),pos(-.61,8.31,zb),pos(-.61,5.42,za),roof);
      quad(o,pos(-.61,5.42,za+side*w),pos(-.61,8.31,zb+side*w),pos(-1.10,8.31,zb+side*w),pos(-1.10,5.42,za+side*w),roof);
    }
  });

  function wheel(o) {
    const n=12;
    const at=(i,r,z)=>pos(Math.cos(TAU*i/n)*r,Math.sin(TAU*i/n)*r,z);
    for(let i=0;i<n;i++){
      const j=i+1;
      const a=at(i,2.0,-.87), b=at(j,2.0,-.87), c=at(j,2.0,.87), d=at(i,2.0,.87);
      quad(o,a,b,c,d,tread);
      for(const side of [-1,1]){
        const p=at(i,2.0,.87*side), q=at(j,2.0,.87*side);
        const r=at(i,1.23,1.01*side), s=at(j,1.23,1.01*side);
        const f=at(i,.38,1.017*side), g=at(j,.38,1.017*side), center=pos(0,0,1.021*side);
        if(side===1){quad(o,p,q,s,r,rubber);quad(o,r,s,g,f,rim);tri(o,f,g,center,hub);}
        else {quad(o,q,p,r,s,rubber);quad(o,s,r,f,g,rim);tri(o,g,f,center,hub);}
      }
    }
  }
  const tire = shape(wheel);
  const headlights = shape(o => {
    for(const side of [-1,1]){
      const a=side*3.84;
      box(o,10.34,10.83,3.68,4.49,a-1.02,a+1.02,headlamp,.12);
      box(o,10.48,10.87,3.45,3.63,a-.98,a+.98,[.72,.48,.17],.07);

    }
  });

  const taillights = shape(o => {
    for(const a of [-3.84,3.84]) box(o,-11.04,-10.40,3.62,4.64,a-.94,a+.94,tailLamp,.08);
  });

  function ringMesh() {
    const out=[], white=[1,1,1], n=28;
    for(let i=0;i<n;i++){
      if(i%7===6) continue;
      const a=i*TAU/n, b=(i+1)*TAU/n;
      const p=(t,r)=>pos(Math.cos(t)*r,0,Math.sin(t)*r);
      quad(out,p(a,7.75),p(b,7.75),p(b,8.59),p(a,8.59),white,false);
    }
    return new Float32Array(out);
  }
  function diamondMesh() {
    const out=[], white=[1,1,1], base=[pos(2.4,0,0),pos(0,0,2.4),pos(-2.4,0,0),pos(0,0,-2.4)];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      tri(out,base[j],base[i],pos(0,3.75,0),white);
      tri(out,base[i],base[j],pos(0,-3.05,0),white);
    }
    return new Float32Array(out);
  }
  const ring=ringMesh(), diamond=diamondMesh();

  const capacity=carBody.length+tire.length*4+headlights.length+taillights.length+body.length+2*(arm.length+leg.length)+ring.length+diamond.length;
  const buffer = new Float32Array(capacity), slices=new Map();
  let offset=0;
  const wheelMotion=new WeakMap();
  const targetTint=[1,.73,.34], lampTint=[.94,.94,.94];
  const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
  function valid(p) { return !!p && Number.isFinite(p.x) && Number.isFinite(p.y); }
  function tint(c) {
    if((Array.isArray(c)||ArrayBuffer.isView(c)) && c.length>=3 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2])){
      const scale=Math.max(c[0],c[1],c[2])>1?255:1;
      for(let i=0;i<3;i++) targetTint[i]=clamp(c[i]/scale,0,1);
    } else if(typeof c==="string" && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(c)){
      const code=c.length===4?c.slice(1).replace(/(.)/g,"$1$1"):c.slice(1), rgb=parseInt(code,16);
      targetTint[0]=((rgb>>16)&255)/255; targetTint[1]=((rgb>>8)&255)/255; targetTint[2]=(rgb&255)/255;
    } else { targetTint[0]=1; targetTint[1]=.73; targetTint[2]=.34; }
    return targetTint;
  }
  function emit(mesh,x,y,z,heading,dx=0,dy=0,dz=0,swing=0,scale=1,color=null) {
    const c=Math.cos(heading),s=Math.sin(heading),cs=Math.cos(swing),ss=Math.sin(swing);
    for(let i=0;i<mesh.length;i+=STRIDE){
      const mx=mesh[i]*scale,my=mesh[i+1]*scale,mz=mesh[i+2]*scale;
      const rx=mx*cs-my*ss+dx, ry=mx*ss+my*cs+dy, rz=mz+dz;
      buffer[offset++]=x+rx*c-rz*s;
      buffer[offset++]=y+ry;
      buffer[offset++]=z+rx*s+rz*c;
      buffer[offset++]=mesh[i+3]*(color?color[0]:1);
      buffer[offset++]=mesh[i+4]*(color?color[1]:1);
      buffer[offset++]=mesh[i+5]*(color?color[2]:1);
    }
  }
  function renderCar(car,t,active){
    const x=car.x,z=car.y, angle=finite(car.angle), speed=finite(car.speed);
    emit(carBody,x,0,z,angle);
    let motion=wheelMotion.get(car);
    if(!motion){ motion={phase:0,time:t}; wheelMotion.set(car,motion); }
    motion.phase=(motion.phase+clamp(t-motion.time,0,.10)*speed/2)%TAU;
    motion.time=t;
    const rolling=Number.isFinite(car.wheelAngle)?car.wheelAngle:motion.phase;
    for(const axle of [-6.65,6.65]){
      for(const side of [-1,1]) emit(tire,x,0,z,angle,axle,2.0,side*5.18,rolling);
    }
    // Bright, saturated lamp lenses, not a per-pixel light or extra rendering pass.
    const head=active && car.headlights!==false ? 1 : .55;
    lampTint.fill(head);
    emit(headlights,x,0,z,angle,0,0,0,0,1,lampTint);
    const tail=active ? (car.brake || car.braking || speed < -1 ? 1.17 : .91) : .50;
    lampTint.fill(tail);
    emit(taillights,x,0,z,angle,0,0,0,0,1,lampTint);
  }
  function renderPed(player,t){
    const speed=Math.abs(finite(player.speed));
    const amount=clamp(speed/22,0,1);
    const cycle=t*(6.6+amount*4.5);
    const wave=Math.sin(cycle)*amount;
    const lift=Math.abs(wave)*.39;
    const a=finite(player.angle),x=player.x,z=player.y,elev=finite(player.elevation);
    emit(body,x,elev+lift,z,a);
    for(const side of [-1,1]){
      const step=wave*side;
      emit(arm,x,elev+lift,z,a,-.01,5.54,side*1.29,-step*.61);
      emit(leg,x,elev,z,a,0,3.32+Math.max(0,step)*.21,side*.56,step*.48);
    }
  }
  function build(state,context={}) {
    offset=0;
    if(!state) return buffer.subarray(0,0);
    const t=finite(context.time), car=state.drive && state.drive.car;
    if(valid(car) && !context.hideCar) renderCar(car,t,state.mode==="car");
    if(state.mode!=="car" && !context.hidePlayer && valid(state.player)) renderPed(state.player,t);
    if(valid(context.target)){
      const p=context.target,color=tint(p.color);
      emit(ring,p.x,.13,p.y,0,0,0,0,0,1,color);
      emit(diamond,p.x,11.45+Math.sin(t*2.5)*.77,p.y,t*.9,0,0,0,0,1,color);
    }
    // The renderer uploads this borrowed view synchronously; no per-frame allocation.
    if(!slices.has(offset)) slices.set(offset,buffer.subarray(0,offset));
    return slices.get(offset);
  }
  return {build};
});

