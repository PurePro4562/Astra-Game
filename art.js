/* NIGHT SHIFT / harbor art. Hand-built Canvas sprites and geometry; no assets, network or textures required. */
(function (root) {
  "use strict";
  const M = root.Midnight || (root.Midnight = {});
  const AX = .84, AY = .49, TAU = Math.PI * 2;
  const P = (x,y,h=0) => [(x-y)*AX,(x+y)*AY-h];
  const n = (v,f=0) => Number.isFinite(v) ? v : f;
  const clip = (v,a,b) => Math.max(a,Math.min(b,v));
  const random = seed => { let s=seed>>>0; return () => ((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296); };
  function path(c,pts) { c.beginPath(); c.moveTo(pts[0][0],pts[0][1]); for(let i=1;i<pts.length;i++) c.lineTo(pts[i][0],pts[i][1]); }
  function poly(c,pts,fill,stroke) { path(c,pts); c.closePath(); if(fill){c.fillStyle=fill;c.fill();} if(stroke){c.strokeStyle=stroke;c.lineWidth=.8;c.stroke();} }
  function line(c,pts,col,w=1){path(c,pts);c.strokeStyle=col;c.lineWidth=w;c.stroke();}
  function tile(c,x,y,w,d,h,fill){poly(c,[P(x,y,h),P(x+w,y,h),P(x+w,y+d,h),P(x,y+d,h)],fill);}
  function block(c,x,y,w,d,base,top,col){
    const a=P(x,y,top), b=P(x+w,y,top), e=P(x+w,y+d,top), f=P(x,y+d,top), bb=P(x+w,y,base), eb=P(x+w,y+d,base), fb=P(x,y+d,base);
    poly(c,[f,e,eb,fb],col[1]); poly(c,[b,e,eb,bb],col[2]);poly(c,[a,b,e,f],col[0]);
  }
  function ellipse(c,x,y,rx,ry,fill){c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fillStyle=fill;c.fill();}
  function bloom(c,x,y,r,rgb,opacity,stretch=.54){c.save();c.translate(x,y);c.scale(1,stretch);const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,"rgba("+rgb+","+opacity+")");g.addColorStop(.42,"rgba("+rgb+","+(opacity*.33)+")");g.addColorStop(1,"rgba("+rgb+",0)");c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2);c.restore();}
  const canvas=(w,h)=>{const o=document.createElement("canvas");o.width=Math.max(1,Math.ceil(w));o.height=Math.max(1,Math.ceil(h));return o;};
  function rbounds(b) {return {x:n(b.x),y:n(b.y),w:Math.max(2,n(b.w,n(b.width,30))),h:Math.max(2,n(b.h,n(b.depth,30)))};}
  function withinRoad(x,y,r,pad=0) {
    const dx=r.x2-r.x1,dy=r.y2-r.y1,L=dx*dx+dy*dy;
    const t=L ? clip(((x-r.x1)*dx+(y-r.y1)*dy)/L,0,1) : 0;
    return (x-r.x1-t*dx)**2+(y-r.y1-t*dy)**2<=(n(r.width,64)/2+pad)**2;
  }
  function roadStrip(c,r,offset,wide,col,t0=0,t1=1) {
    const dx=r.x2-r.x1,dy=r.y2-r.y1,L=Math.hypot(dx,dy)||1, nx=-dy/L,ny=dx/L;
    const a=r.x1+t0*dx,b=r.y1+t0*dy,d=r.x1+t1*dx,e=r.y1+t1*dy;
    const p=(x,y,o)=>P(x+nx*o,y+ny*o);
    poly(c,[p(a,b,offset-wide/2),p(d,e,offset-wide/2),p(d,e,offset+wide/2),p(a,b,offset+wide/2)],col);
  }
  function floorBuild(world){
    const W=world.width,H=world.height,roads=world.roads||[],buildings=world.buildings||[],margin=175;
    const left=-H*AX-margin, top=-margin, w=(W+H)*AX+2*margin,h=(W+H)*AY+2*margin,s=Math.min(1.35,3200/w,2200/h);
    const img=canvas(w*s,h*s),c=img.getContext("2d"),rand=random(88219);c.scale(s,s);c.translate(-left,-top);
    tile(c,0,0,W,H,0,"#252e32");
    for(let i=0;i<Math.floor(W*H/105);i++){const x=rand()*W,y=rand()*H;tile(c,x,y,1+rand()*5,1+rand()*2,0,rand()>.55?"rgba(151,162,154,.09)":"rgba(6,12,18,.10)");}
    // Harbor seawall and its ties sit beyond the playable east edge, not across roads.
    const coast=world.coastX||Math.min(W,1120); tile(c,coast,0,W-coast+150,H,0,"#142e36");
    for(let i=0;i<550;i++){const x=coast+rand()*(W-coast+135),y=rand()*H,l=4+rand()*18;line(c,[P(x,y),P(x+l,y+3)],rand()>.75?"rgba(123,173,175,.29)":"rgba(63,103,114,.5)",.7);}
    tile(c,coast-5,0,5,H,1,"#5b6260");tile(c,coast-7,0,2,H,1,"#232d32");
    for(let y=10;y<H-12;y+=39){block(c,coast-3,y,5,6,0,4,["#a4a299","#444b4c","#2b3135"]);}
    for(const r of roads){ const wide=n(r.width,64);roadStrip(c,r,0,wide+15,"#505a5a");roadStrip(c,r,0,wide+11,"#626766");}
    for(const r of roads){roadStrip(c,r,0,n(r.width,64)+1,"#222b33");}
    for(const r of roads){
      const dx=r.x2-r.x1,dy=r.y2-r.y1,L=Math.hypot(dx,dy),wide=n(r.width,64);if(L<10)continue;
      const intersection=(t,pad)=>roads.some(q=>q!==r && withinRoad(r.x1+t*dx,r.y1+t*dy,q,pad));
      for(let k=9;k<L-8;k+=26){const t=k/L;if(intersection(t,8))continue;
        roadStrip(c,r,wide>60?-.95:0,1.1,"#9c8a61",t,Math.min(1,(k+10)/L));
        if(wide>60)roadStrip(c,r,1.1,.95,"#857651",t,Math.min(1,(k+10)/L));
      }
      for(let k=0;k<Math.ceil(L/3);k++){const t=rand(),o=(rand()-.5)*wide;
        roadStrip(c,r,o,.25+rand()*1.2,rand()>.55?"rgba(119,143,157,.15)":"rgba(8,16,24,.16)",t,Math.min(1,t+(2+12*rand())/L));}
      for(const side of [-1,1])for(let k=12;k<L-5;k+=28){const t=k/L;if(intersection(t,9))continue;
        roadStrip(c,r,side*(wide/2-2),1.1,"rgba(186,184,164,.4)",t,Math.min(1,(k+22)/L));}
      // A few zebra stripes on approaches that actually meet another street.
      for(let k=28;k<L-20;k+=7){
        if(!intersection((k-9)/L,3)||intersection(k/L,4))continue;
        for(let o=-wide/2+5;o<wide/2-4;o+=6) roadStrip(c,r,o,3,"rgba(187,194,182,.65)",k/L,Math.min(1,(k+7)/L));
        k+=wide*.62;
      }
    }
    for(let i=0;i<buildings.length;i++){const b=rbounds(buildings[i]);tile(c,b.x-3,b.y-3,b.w+6,b.h+6,0,"#495454");tile(c,b.x+4,b.y+4,b.w+5,b.h+7,0,"rgba(8,13,17,.42)");}
    return {img,x:left,y:top,w,h};
  }
  const skins=[
    {front:"#624e49",side:"#38414a",roof:"#626364",edge:"#838481",neon:"#f2b77e"},
    {front:"#46575c",side:"#303d46",roof:"#54646a",edge:"#829399",neon:"#87c8dc"},
    {front:"#735b51",side:"#4d4447",roof:"#646364",edge:"#926f63",neon:"#e59c89"},
    {front:"#505a57",side:"#364646",roof:"#596262",edge:"#758a83",neon:"#a9cfb8"},
    {front:"#57515e",side:"#383b49",roof:"#60616b",edge:"#8a8391",neon:"#e6aebc"}
  ];
  // Map screen-space coordinates to a wall: horizontal axis follows its length, vertical axis points down.
  function facade(c,x,y,z,acrossX,draw){
    const p=P(x,y,z);c.save();c.transform(acrossX?AX:-AX,AY,0,1,p[0],p[1]);draw();c.restore();
  }
  function buildingSprite(src,i){
    const b=rbounds(src), w=b.w,d=b.h,z=clip(n(src.height,38),9,180),sk=skins[i%skins.length],r=random(482+i*137),name=String(src.name||"").replace(/[-_]/g," ").toUpperCase();
    const left=-d*AX-13,top=-z-50,sw=(w+d)*AX+27,sh=(w+d)*AY+z+66,rate=1.35;
    const img=canvas(sw*rate,sh*rate),c=img.getContext("2d");c.scale(rate,rate);c.translate(-left,-top);
    block(c,0,0,w,d,0,z,[sk.roof,sk.front,sk.side]);
    function side(across){
      const len=across?w:d,ox=across?0:w,oy=across?d:0;
      facade(c,ox,oy,z,across,()=>{
        c.fillStyle=across?sk.front:sk.side;c.fillRect(0,0,len,z);
        c.fillStyle="rgba(10,17,23,.35)";c.fillRect(0,z-3,len,3);
        // Sparse bands of brick and rain tracks. Every wall has different wear.
        for(let a=0;a<Math.min(120,len*z/49);a++){const wx=r()*len,wy=r()*z;c.fillStyle=r()>.5?"rgba(234,214,192,.10)":"rgba(13,20,25,.15)";c.fillRect(wx,wy,Math.min(len-wx,2+r()*8),.65);}
        for(let a=0;a<len/24;a++){const wx=r()*len;c.fillStyle="rgba(18,25,29,.13)";c.fillRect(wx,0,1+r()*2,z*(.15+r()*.55));}
        const rows=Math.max(1,Math.floor(z/19)),cols=Math.max(1,Math.floor((len-5)/14));
        const cw=(len-7)/cols,cz=(z-5)/rows;const lamps=["#c0a785","#c8b894","#ba866a","#85aebc"];
        for(let k=0;k<rows;k++)for(let j=0;j<cols;j++){const xx=3+j*cw+(cw*.19),yy=4+k*cz,ww=Math.max(2,cw*.56),hh=Math.min(cz-3,9);
          if(j===0 && k===rows-1 && across)continue;
          c.fillStyle="#27323b";c.fillRect(xx-1,yy-1,ww+2,hh+2);
          const lit=r()>.51;c.fillStyle=lit?lamps[Math.floor(r()*lamps.length)]:(across?"#4f6971":"#405660");c.fillRect(xx,yy,ww,hh);
          c.fillStyle=lit?"#8a7f6e":"#354751";c.fillRect(xx+ww*.63,yy,1,hh);c.fillRect(xx,yy+hh*.42,ww,.8);
          c.fillStyle=across?"#887f72":"#697372";c.fillRect(xx-1,yy+hh+1,ww+2,1.1);
        }
        if(len>22 && across){c.fillStyle="#242b31";c.fillRect(3,z-12,6.6,12);c.fillStyle="#70888b";c.fillRect(4,z-10.7,4.7,5.8);c.fillStyle="#d1b98c";c.fillRect(8,z-4.8,.7,1.2);}
        if(across && name && len>35 && z>15){const sw=Math.min(len-6,Math.max(22,name.length*4.2));c.fillStyle="#232d31";c.fillRect(2,z-19,sw,6.9);
          c.fillStyle=sk.neon;c.font="bold 4.4px sans-serif";c.textAlign="left";c.fillText(name,4,z-14,sw-4);c.fillRect(2,z-19,sw,.75);}
        c.fillStyle="rgba(210,210,192,.16)";c.fillRect(0,0,len,1.1);
      });
    }side(true);side(false);
    tile(c,0,0,w,d,z+0.1,sk.roof);tile(c,2,2,w-4,d-4,z+.3,"rgba(18,27,34,.35)");
    line(c,[P(0,d,z+.6),P(w,d,z+.6),P(w,0,z+.6)],sk.edge,1.2);
    if(w>26 && d>23){
      const count=Math.min(6,Math.max(1,Math.floor(w*d/1600)));
      for(let j=0;j<count;j++){const x=4+r()*(w-18),y=4+r()*(d-18),u=6+r()*6,v=4+r()*5;
        tile(c,x+2,y+2,u+2,v+2,z+1,"rgba(21,26,28,.38)");block(c,x,y,u,v,z+.5,z+4,["#798588","#555e62","#404b51"]);
        const fan=P(x+u*.5,y+v*.5,z+4.7);ellipse(c,fan[0],fan[1],2.25,1.18,"#495559");
        for(let q=1;q<=3;q++)line(c,[P(x+.8*q,y+.5,z+4.4),P(x+.8*q,y+v-.8,z+4.4)],"rgba(45,56,60,.6)",.6);
      }
      if(i%3===1){const p=P(w*.68,d*.28,z);line(c,[[p[0],p[1]],[p[0],p[1]-15]],"#99a3a3",.8);line(c,[[p[0]-4,p[1]-12],[p[0]+5,p[1]-14]],"#87969b",.7);}
    }
    return {img,x:left,y:top,w:sw,h:sh,b,z};
  }

  function lamp(c,p,tm){
    const x=p.x,y=p.y,base=P(x,y,0),st=P(x,y,23),tip=P(x+4,y+2,24);
    bloom(c,base[0]+1,base[1],20,"233,170,107",.12,.47);
    line(c,[base,st,tip],"#1d282d",1.5);line(c,[tip,[tip[0]+3,tip[1]+.6]],"#d5a57c",1.65);
    bloom(c,tip[0]+1,tip[1]+.6,6,"255,182,111",.34,1);
  }
  function tree(c,t){
    const p=P(t.x,t.y), ht=t.h, k=t.k;
    ellipse(c,p[0]+3,p[1]+.4,6,3,"rgba(12,24,27,.5)");
    line(c,[p,[p[0]+.5,p[1]-ht*.73]],"#584e43",1.3);
    const center=p[1]-ht*.72;
    ellipse(c,p[0]-1,center,6.1,7.5,"#263d3d");ellipse(c,p[0]-2.8,center-2,4.6,4.6,k?"#465d4e":"#3b5651");ellipse(c,p[0]+2.1,center-3,3.5,4.5,"#3b5147");
  }
  function cacheWorld(w){
    const floor=floorBuild(w),obj=[];
    (w.buildings||[]).forEach((b,i)=>{const spr=buildingSprite(b,i),q=P(spr.b.x,spr.b.y);
      obj.push({kind:"b",s:spr,x:q[0],y:q[1],depth:spr.b.x+spr.b.w/2+spr.b.y+spr.b.h/2});});
    let ct=0;
    for(const r of w.roads||[]){
      const dx=r.x2-r.x1,dy=r.y2-r.y1,L=Math.hypot(dx,dy);if(!L)continue;
      for(let a=36;a<L-11;a+=88){let side=(ct++%2)?1:-1,o=side*(n(r.width,64)/2+4),x=r.x1+a*dx/L-o*dy/L,y=r.y1+a*dy/L+o*dx/L;
        if((w.roads||[]).some(q=>q!==r && withinRoad(x,y,q,7)))continue;
        if((w.buildings||[]).some(b=>{const d=rbounds(b);return x>d.x-2&&x<d.x+d.w+2&&y>d.y-2&&y<d.y+d.h+2;}))continue;
        const pos=P(x,y);obj.push({kind:(ct%4===2?"t":"l"),x,y,pos,depth:x+y,h:14+(ct%5),k:ct%2});
      }
    }
    obj.sort((a,b)=>a.depth-b.depth);
    return {floor,obj};
  }
  function carArt(c,car){
    const x=car.x,y=car.y,co=Math.cos(car.angle),si=Math.sin(car.angle);
    const coord=(a,b,h)=>P(x+a*co-b*si,y+a*si+b*co,h||0);
    const strip=(arr,z,fill,stroke)=>poly(c,arr.map(q=>coord(q[0],q[1],z)),fill,stroke);
    const body=[[-10,-4.5],[-7.8,-5.3],[7.7,-5.3],[10,-3.8],[10,3.8],[7.7,5.3],[-7.8,5.3],[-10,4.5]];
    const carSize=n(car.radius,0); // Geometry is in ground units; wheels stay in the collision footprint.
    strip(body.map(([a,b])=>[a+1,b+2]),.1,"rgba(5,10,14,.62)");
    for(const lateral of [-3.4,3.4]) {
      const src=coord(9.8,lateral,1.5),end=coord(38,lateral*1.7);
      const grad=c.createLinearGradient(src[0],src[1],end[0],end[1]);grad.addColorStop(0,"rgba(250,222,158,.27)");grad.addColorStop(1,"rgba(255,222,151,0)");
      poly(c,[coord(9,lateral-.8),coord(42,lateral*2-6),coord(42,lateral*2+6),coord(9,lateral+.8)],grad);
    }
    const panels=[];
    for(let j=0;j<body.length;j++){const a=body[j],b=body[(j+1)%body.length],hi=coord(a[0],a[1],4),hj=coord(b[0],b[1],4),lo=coord(a[0],a[1],1),lj=coord(b[0],b[1],1);
      panels.push({pts:[hi,hj,lj,lo],v:(lo[1]+lj[1])/2,f:j===2||j===6?"#8c6142":"#a77545"});}
    panels.sort((a,b)=>a.v-b.v).forEach(p=>poly(c,p.pts,p.f));
    strip(body,4,"#d09b62");strip([[2,-4.2],[7,-4.2],[8.3,-3.4],[8.3,3.4],[2,4.2]],4.1,"#dca971");
    // Four-sided glass cabin; near-facet overpaint sorted across all camera angles.
    const cabinFaces=[
      [coord(1.8,-4,4),coord(1.8,4,4),coord(-.4,3.05,7),coord(-.4,-3.05,7),"#9ab9bf"],
      [coord(-6,-4,4),coord(-6,4,4),coord(-4.3,3,7),coord(-4.3,-3,7),"#536d78"],
      [coord(1.8,-4,4),coord(-6,-4,4),coord(-4.3,-3,7),coord(-.4,-3,7),"#476572"],
      [coord(1.8,4,4),coord(-6,4,4),coord(-4.3,3,7),coord(-.4,3,7),"#637e86"]];
    cabinFaces.sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1])).forEach(f=>poly(c,f.slice(0,4),f[4]));
    strip([[-4.3,-3],[-.4,-3],[-.4,3],[-4.3,3]],7.1,"#dcb27f");
    for(const k of [-1,1]){line(c,[coord(9,-3*k,4.1),coord(8.6,-4.2*k,4.1)],"#fff4cb",1.5); line(c,[coord(-9.4,-2.8*k,3.5),coord(-9.2,-4.15*k,3.45)],"#ff6954",1.35);}
  }
  function marker(c,pt,active,t,zoom){
    const q=P(pt.x,pt.y),color=active?"#ffca74":(pt.color||"#75a8b2");
    c.save();c.translate(q[0],q[1]);const r=active?11:5;
    if(active){bloom(c,0,0,19,"255,189,107",.28,.49);}
    c.lineWidth=active?1.4:1;c.strokeStyle=color;c.globalAlpha=active?.93:.62;
    c.beginPath();c.ellipse(0,0,r,r*.56,0,0,TAU);c.stroke();
    if(active){
      c.globalAlpha=.32; c.beginPath();let rr=12+(Math.sin(t*2.3)*.5+.5)*3;c.ellipse(0,0,rr,rr*.56,0,0,TAU);c.stroke();
      c.globalAlpha=.94; line(c,[[0,-3],[0,-14]],color,1);
      poly(c,[[0,-19],[3,-16],[0,-13],[-3,-16]],color);
    }
    c.restore();
  }
  function render(cv,g,v,t=0){
    if(!cv||!g||!g.world||!g.car)return;
    v=v||{}; const c=cv.getContext("2d"),W=cv.width,H=cv.height;if(!c||!W||!H)return;
    const gx=g.world,car=g.car;
    if(v._artWorld!==gx){v._artWorld=gx;v._artCache=cacheWorld(gx);v._artCX=null;v._artCY=null;}
    const cache=v._artCache, ratio=Math.min(1.5,Math.max(1,cv.width/(cv.clientWidth||W))),scale=clip(Math.min(W/(ratio*500),H/(ratio*326)),.84,2.85)*ratio;
    const focus=P(car.x+Math.cos(car.angle)*clip(n(car.speed)*.13,-10,16),car.y+Math.sin(car.angle)*clip(n(car.speed)*.13,-10,16));
    const dt=clip(t-n(v._artLast,t),0,.06);v._artLast=t;
    const el=1-Math.exp(-6.6*dt);
    if(v._artCX==null||Math.hypot(focus[0]-v._artCX,focus[1]-v._artCY)>178){v._artCX=focus[0];v._artCY=focus[1];}
    else{v._artCX+=(focus[0]-v._artCX)*el;v._artCY+=(focus[1]-v._artCY)*el;}
    const ox=W*.5-v._artCX*scale,oy=H*.50-v._artCY*scale;
    const L=-ox/scale,R=(W-ox)/scale,T=-oy/scale,B=(H-oy)/scale;
    c.setTransform(1,0,0,1,0,0); c.globalAlpha=1;c.fillStyle="#15272e";c.fillRect(0,0,W,H);
    c.save();c.setTransform(scale,0,0,scale,ox,oy);
    const f=cache.floor;c.drawImage(f.img,f.x,f.y,f.w,f.h);
    const pois=gx.pois||[],target=g.targetId;
    for(const p of pois){marker(c,p,p.id===target,t,scale);}
    let drawn=false;const depth=car.x+car.y,pc=P(car.x,car.y,4);
    for(const o of cache.obj){
      if(!drawn&&depth<o.depth){carArt(c,car);drawn=true;}
      if(o.kind==="b"){
        const s=o.s,x=o.x+s.x,y=o.y+s.y;
        if(x+s.w<L||x>R||y+s.h<T||y>B)continue;
        // So nearby rooflines don't swallow a car driving along the far-side curb.
        if(drawn&&pc[0]>x+5&&pc[0]<x+s.w-5&&pc[1]>y+15&&pc[1]<y+s.h-8){
          const overlapW=Math.abs(pc[0]-(x+s.w*.5))/Math.max(1,s.w*.5);
          const carGround=P(car.x,car.y)[1],btm=o.y+(s.b.w+s.b.h)*AY;
          if(carGround>o.y-s.z&&carGround<btm&&overlapW<.96)c.globalAlpha=.52;
        }
        c.drawImage(s.img,x,y,s.w,s.h);c.globalAlpha=1;
      }else if(o.pos[0]>L-24&&o.pos[0]<R+24&&o.pos[1]>T-5&&o.pos[1]<B+28){if(o.kind==="l")lamp(c,o,t);else tree(c,o);}
    }
    if(!drawn)carArt(c,car);
    c.restore();
    // Modest refracted rain highlights and edge falloff; never cover the control overlays.
    c.save();
    if(!v._artVignette||v._artVW!==W||v._artVH!==H){
      const gg=c.createRadialGradient(W*.50,H*.49,Math.min(W,H)*.23,W*.50,H*.49,Math.max(W,H)*.68);
      gg.addColorStop(0,"rgba(4,10,17,0)");gg.addColorStop(.78,"rgba(3,11,19,.14)");gg.addColorStop(1,"rgba(2,8,14,.53)");
      v._artVignette=gg;v._artVW=W;v._artVH=H;
      v._artReduce=!!(root.matchMedia&&root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }
    if(!v._artReduce){const count=clip(Math.floor(W*H/22000),12,60);c.beginPath();
      for(let i=0;i<count;i++){const xx=((i*227.31-t*(41+i%6)*ratio)%(W+30)+W+30)%(W+30)-8,yy=((i*191.61+t*(205+17*(i%9))*ratio)%(H+36)+H+36)%(H+36)-18;c.moveTo(xx,yy);c.lineTo(xx-2.6*ratio,yy+8*ratio);}
      c.strokeStyle="rgba(180,209,216,.12)";c.lineWidth=.65*ratio;c.stroke();}
    c.fillStyle=v._artVignette;c.fillRect(0,0,W,H);c.restore();
  }
  M.Art=Object.freeze({render});
})(typeof window!=="undefined"?window:globalThis);
