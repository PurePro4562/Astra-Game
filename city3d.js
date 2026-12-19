/* MIDTOWN / Times Square streetscape. Mesh is XYZ + linear 0..1 RGB, unindexed triangles. */
(function (root) {
  "use strict";
  const ns = root.Midnight || (root.Midnight = {});
  const color = hex => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >>> 16) / 255, (n >>> 8 & 255) / 255, (n & 255) / 255];
  };
  const tint = (c, n) => c.map(v => Math.min(1, v * n));
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const hash = (x, z, i = 0) => {
    const n = Math.sin(x * 63.945 + z * 29.461 + i * 23.137) * 43758.5453;
    return n - Math.floor(n);
  };
  const C = {
    base: color("#30343e"), paving: color("#464b56"), joints: color("#343842"),
    asphalt: color("#333b49"), asphaltCross: color("#353d4b"), curb: color("#525863"),
    paint: color("#8b8b82"), ochre: color("#907d56"), rubber: color("#272d37"),
    iron: color("#414c56"), glass: color("#261f31"), water: color("#233842"),
    green: color("#334853"), hot: color("#fbe1a9"), cream: color("#d3c2a0")
  };
  // Minimum 5 × 7 character map for diegetic signs.
  const LETTERS = {
    A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[14,17,16,16,16,17,14], D:[30,17,17,17,17,17,30],
    E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16], G:[14,17,16,23,17,17,15], H:[17,17,17,31,17,17,17],
    I:[14,4,4,4,4,4,14], J:[7,2,2,2,18,18,12], K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31],
    M:[17,27,21,21,17,17,17], N:[17,25,21,19,17,17,17], O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
    Q:[14,17,17,17,21,18,13], R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4],
    U:[17,17,17,17,17,17,14], V:[17,17,17,17,17,10,4], W:[17,17,17,21,21,27,17], X:[17,17,10,4,10,17,17],
    Y:[17,17,10,4,4,4,4], Z:[31,1,2,4,8,16,31], 0:[14,17,19,21,25,17,14], 1:[4,12,4,4,4,4,14],
    2:[14,17,1,2,4,8,31], 3:[30,1,1,14,1,1,30], 4:[2,6,10,18,31,2,2], 5:[31,16,16,30,1,1,30],
    6:[14,16,16,30,17,17,14], 7:[31,1,2,4,8,8,8], 8:[14,17,17,14,17,17,14], 9:[14,17,17,15,1,1,14],
    ".":[0,0,0,0,0,6,6], "-":[0,0,0,31,0,0,0]
  };

  function build(world,options={}) {
    const data = [], reflectors = [];
    const push = (p, c) => data.push(p[0], p[1], p[2], c[0], c[1], c[2]);
    function quad(a, b, c, d, ca, cb = ca, cc = ca, cd = ca) {
      push(a, ca); push(b, cb); push(c, cc);
      push(a, ca); push(c, cc); push(d, cd);
    }
    const tri = (a,b,c,ta,tb=ta,tc=ta) => { push(a,ta); push(b,tb); push(c,tc); };
    const plane = (x0,z0,x1,z1,y,c,c1=c,c2=c,c3=c) => {
      if (x1 <= x0 || z1 <= z0) return;
      quad([x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0],c,c1,c2,c3);
    };
    function box(x,z,w,d,y,h,base,factors=[.75,.59,.96,.84,1.10]) {
      if (w <= 0 || d <= 0 || h <= 0) return;
      const a=[x,y,z], b=[x+w,y,z], c=[x+w,y,z+d], e=[x,y,z+d], k=y+h;
      const A=[x,k,z], B=[x+w,k,z], D=[x+w,k,z+d], E=[x,k,z+d];
      quad(a,A,B,b,tint(base,factors[0])); quad(b,B,D,c,tint(base,factors[1]));
      quad(c,D,E,e,tint(base,factors[2])); quad(e,E,A,a,tint(base,factors[3]));
      quad(A,E,D,B,tint(base,factors[4]));
    }
    // Facades run left-to-right when viewed from outside; their winding points outward.
    function facade(b, side) {
      const {x,y:z,w,h:d}=b;
      const width=side % 2 ? d : w;
      const point=(u,v,n=0) => {
        if (side===0) return [x+w-u,v,z-n];
        if (side===1) return [x+w+n,v,z+d-u];
        if (side===2) return [x+u,v,z+d+n];
        return [x-n,v,z+u];
      };
      const face=(u0,v0,u1,v1,c,n=.018,top=c) => {
        if(u1>u0 && v1>v0) quad(point(u0,v0,n),point(u1,v0,n),point(u1,v1,n),point(u0,v1,n),c,c,top,top);
      };
      return {width,point,face};
    }
    const xs=world.roads.filter(r=>r.x1===r.x2).sort((a,b)=>a.x1-b.x1);
    const zs=world.roads.filter(r=>r.y1===r.y2).sort((a,b)=>a.y1-b.y1);
    const diagonals=world.roads.filter(r=>r.x1!==r.x2 && r.y1!==r.y2);
    const mainX=world.avenueX || 414, coreZ=world.coreY || 350;
    const plaza=world.plaza || {x:452,y:317,w:34,h:61};
    const asphalt=color("#232732"), paver=color("#454b56"), curb=color("#515963");
    const dist=(r,x,z)=>{
      const dx=r.x2-r.x1,dz=r.y2-r.y1, d=dx*dx+dz*dz || 1;
      const t=Math.max(0,Math.min(1,((x-r.x1)*dx+(z-r.y1)*dz)/d));
      return Math.hypot(x-r.x1-dx*t,z-r.y1-dz*t);
    };
    const distanceToRoad=(x,z)=>Math.min(...world.roads.map(r=>dist(r,x,z)));
    const onRoad=(x,z,margin=0)=>world.roads.some(r=>dist(r,x,z)<r.width/2+margin);
    const strip=(x0,z0,x1,z1,width,y,c,edge=c)=>{
      const dx=x1-x0,dz=z1-z0,n=Math.hypot(dx,dz); if(n<.01)return;
      const rx=-dz*width/(2*n),rz=dx*width/(2*n);
      quad([x0-rx,y,z0-rz],[x0+rx,y,z0+rz],[x1+rx,y,z1+rz],[x1-rx,y,z1-rz],c,edge,edge,c);
    };
    plane(-1400,-1400,world.width+1400,world.height+1400,-.15,color("#1a1d29"));
    plane(0,0,world.width,world.height,-.025,asphalt);
    const limits = (roads,isX,end) => [[0,0],...roads.map(r=>[isX?r.x1:r.y1,r.width/2]),[end,0]];
    const xcuts=limits(xs,true,world.width), zcuts=limits(zs,false,world.height);
    for(let i=0;i<xcuts.length-1;i++){
      for(let j=0;j<zcuts.length-1;j++){
        const x=xcuts[i][0]+xcuts[i][1]+.13, right=xcuts[i+1][0]-xcuts[i+1][1]-.13;
        const z=zcuts[j][0]+zcuts[j][1]+.13, end=zcuts[j+1][0]-zcuts[j+1][1]-.13;
        if(right-x<2||end-z<2) continue;
        const lotTone=tint(paver,.85+hash(i,j)*.20);
        box(x,z,right-x,end-z,-.05,.113,lotTone,[.72,.65,.91,.80,1]);
        for(let u=x+7;u<right-2;u+=11){
          plane(u,z+.30,u+.14,Math.min(end,z+8),.064,C.joints);
          plane(u,Math.max(z,end-8),u+.14,end-.30,.064,C.joints);
        }
        for(let v=z+7;v<end-2;v+=11){
          plane(x+.30,v,Math.min(right,x+8),v+.14,.064,C.joints);
          plane(Math.max(x,right-8),v,right-.30,v+.14,.064,C.joints);
        }
      }
    }
    world.roads.forEach((r,i)=>{
      const diagonal=r.x1!==r.x2 && r.y1!==r.y2, vertical=r.x1===r.x2;
      const level=diagonal?.084:vertical?.006:.010;
      const roadTone=tint(asphalt,.98+hash(r.x1,r.y1,i)*.12);
      if(diagonal)strip(r.x1,r.y1,r.x2,r.y2,r.width+7,.078,tint(curb,.83));
      strip(r.x1,r.y1,r.x2,r.y2,r.width,level,roadTone,tint(roadTone,.96));
      const dx=r.x2-r.x1,dz=r.y2-r.y1,length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
      const rx=-uz,rz=ux;
      const other=world.roads.filter(p=>p!==r);
      for(let s=10;s+9<length;s+=20){
        const x=r.x1+ux*s,z=r.y1+uz*s;
        if(other.some(p=>dist(p,x,z)<p.width/2+16)) continue;
        const offsets=r.width>=61?[-r.width*.16,r.width*.16]:[0];
        for(const o of offsets) {
          const ax=x+rx*o, az=z+rz*o;
          strip(ax,az,ax+ux*8,az+uz*8,.44,level+.009,tint(C.paint,.54+hash(x,z)*.24));
        }
      }
      // Manhattan-style continental crossings and worn stop lines; keep intersections clear.
      if(diagonal)return;
      const intersect=vertical?zs:xs;
      for(const p of intersect){
        const center=vertical?p.y1:p.x1;
        for(const sign of [-1,1]){
          const s=center+sign*(p.width/2+4.5), py=level+.013;
          if(vertical){
            for(let x=r.x1-r.width/2+4;x<r.x1+r.width/2-4;x+=4.8){
              plane(x,s-2.15,x+2.25,s+2.15,py,tint(C.paint,.78+hash(x,s)*.19));
            }
            plane(r.x1-r.width/2+3,s+sign*6-.18,r.x1+r.width/2-3,s+sign*6+.18,py,tint(C.paint,.65));
          } else {
            for(let z=r.y1-r.width/2+4;z<r.y1+r.width/2-4;z+=4.8){
              plane(s-2.15,z,s+2.15,z+2.25,py,tint(C.paint,.78+hash(s,z)*.19));
            }
            plane(s+sign*6-.18,r.y1-r.width/2+3,s+sign*6+.18,r.y1+r.width/2-3,py,tint(C.paint,.65));
          }
        }
      }
    });
    // Dark repairs and utility covers contribute variation without faking mirror color.
    for(let i=0;i<(options.streaming?0:280);i++){
      const x=hash(i,9,1)*world.width,z=hash(i,27,2)*world.height;
      if(!onRoad(x,z,-4)||diagonals.some(r=>dist(r,x,z)<r.width/2+2)) continue;
      if([...xs,...zs].filter(r=>dist(r,x,z)<r.width/2+11).length>1) continue;
      const tone=mix(asphalt,color("#151824"),.20+hash(i,35)*.31), w=2+hash(i,12)*4, h=.30+hash(i,22)*1.9;
      plane(x-w,z-h,x+w,z+h,.0118+(i%4)*.0003,tone,tone,tint(tone,.85),tint(tone,.90));
    }
    // Rake the TKTS-style red steps north to south, in the pedestrian island only.
    let stepX=plaza.x+1.6;
    const stepW=Math.min(plaza.w-2.8,22.5), stepZ=plaza.y+Math.min(21,plaza.h*.34);
    const plex=color("#762438"), scarlet=color("#c94752"), ox=color("#361f30");
    const runs=plaza.h>36?9:6, tread=Math.min(2.32,plaza.h*.055), stepD=runs*tread;
    const fitPlaque = x => {
      if(x<4||x+stepW+4>world.width)return false;
      for(const s of [x-2,x+stepW/2,x+stepW+2]){
        for(const z of [stepZ-2,stepZ+stepD/2,stepZ+stepD+2]){
          if(onRoad(s,z,2.5))return false;
          if(world.buildings.some(b=>s>b.x-1&&s<b.x+b.w+1&&z>b.y-1&&z<b.y+b.h+1))return false;
        }
      }
      return true;
    };
    if(!fitPlaque(stepX)){
      const x0=stepX;
      for(let k=4;k<=80;k+=4) {
        if(fitPlaque(x0+k)){stepX=x0+k;break;}
        if(fitPlaque(x0-k)){stepX=x0-k;break;}
      }
    }
    if(stepW>5 && fitPlaque(stepX)) {
      const pad=color("#595863");
      plane(stepX-1.5,stepZ-1.7,stepX+stepW+1.5,stepZ+stepD+3.5,.066,pad);
      for(let i=0;i<7;i++){
        const x=stepX+.2+i*(stepW-1.4)/7;
        plane(x,stepZ+stepD+1.45,x+.46,stepZ+stepD+2.55,.069,tint(C.cream,.68));
      }
      box(stepX-.9,stepZ-.8,stepW+1.8,stepD+1.6,.08,.35,ox);
      for(let i=0;i<runs;i++){
        const z=stepZ+i*tread,y=.42,h=(runs-i)*.62;
        box(stepX,z,stepW,tread-.01,y,h,plex,[.65,.64,1.14,.82,1.0]);
        plane(stepX+.24,z+.13,stepX+stepW-.24,z+tread-.11,y+h+.015,tint(scarlet,.82+.02*i),scarlet,scarlet,tint(scarlet,.79));
        plane(stepX+.18,z+tread-.25,stepX+stepW-.18,z+tread-.10,y+h+.020,tint(scarlet,1.26));
      }
      const back=stepZ+.14;
      for(const x of [stepX-.28,stepX+stepW+.12]){
        for(let j=0;j<3;j++){
          box(x,back+j*6.1,.19,.21,.42+j*.6,1.5,color("#7e6c78"));
        }
      }
    }
    // Thin street hardware stays close to the curb, and has no large fake light patches.
    function lamp(x,z,side,warm) {
      const light=warm?color("#efd1ac"):color("#c3d7e2"), metal=color("#505562");
      if(onRoad(x,z,.1))return;
      box(x-.50,z-.50,1,1,.06,.42,metal);
      box(x-.24,z-.24,.48,.48,.36,13.7,metal);
      box(side>0?x:x-3.4,z-.26,3.4,.52,13.65,.42,metal);
      box(x+side*3.27-.66,z-.51,1.32,1.02,13.48,.42,light);
    }
    xs.forEach((r,i)=>{
      const s=i===0?-1:1;
      for(let z=46+i*13,j=0;z<world.height-36;z+=95,j++){
        if(zs.some(c=>Math.abs(c.y1-z)<c.width/2+5)) continue;
        lamp(r.x1-s*(r.width/2+2.9),z,s,(i+j)%3===0);
      }
      for(const c of zs){
        for(const s of [-1,1]){
          const x=r.x1+s*(r.width/2+1.65), z=c.y1-s*(c.width/2+1.65);
          if(onRoad(x,z))continue;
          const steel=color("#4a4b51");
          box(x-.17,z-.17,.34,.34,.08,11.5,steel);
          box(x-.44,z-.24,.88,.48,8.8,2.32,color("#5c4b36"));
          const red=(i+Math.floor(c.y1/80))%3===0;
          box(x-.27,z-.28,.54,.1,red?10.37:9.13,.34,red?color("#d94b52"):color("#51ab81"));
          box(x-.27,z+.19,.54,.1,red?10.37:9.13,.34,red?color("#d94b52"):color("#51ab81"));
        }
      }
    });
    function words(f, label, center, base, pitch, tone, depth) {
      const span=(label.length*6-1)*pitch, left=center-span/2;
      for(let k=0;k<label.length;k++){
        const m=LETTERS[label[k]];
        if(!m) continue;
        for(let row=0;row<7;row++){
          let run=-1;
          for(let col=0;col<=5;col++){
            if(col<5 && (m[row]&(1<<(4-col)))) { if(run<0) run=col; continue; }
            if(run<0) continue;
            const a=left+(k*6+run)*pitch, e=left+(k*6+col)*pitch-.11*pitch, y=base+(6-row)*pitch;
            f.face(a,y,e,y+pitch*.89,tone,depth);
            run=-1;
          }
        }
      }
    }

    const styles=[
      {dark:"#141b3e",base:"#3b3c96",hot:"#88a9ff",warm:"#eedaff",name:"NIGHT SHIFT",sub:"AFTER DARK"},
      {dark:"#420e29",base:"#a02a57",hot:"#ff749d",warm:"#ffdad7",name:"VELVET",sub:"PRIVATE VIEW"},
      {dark:"#153c4c",base:"#1f747b",hot:"#8df7d8",warm:"#e9fdf5",name:"LIVE NOW",sub:"MIDTOWN"},
      {dark:"#32254a",base:"#784a82",hot:"#d6a3f7",warm:"#fff0fa",name:"SIGNAL",sub:"45TH STREET"},
      {dark:"#392239",base:"#9a4837",hot:"#ffd267",warm:"#fff1cc",name:"LATE SHOW",sub:"ONE NIGHT ONLY"},
      {dark:"#1b2836",base:"#326689",hot:"#67cde5",warm:"#d6e8f7",name:"BROADWAY",sub:"ON STAGE TONIGHT"}
    ];
    const normalize = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9 .-]/g," ").replace(/ +/g," ").trim();
    function wrap(sign,limit){
      if(sign.length<=limit)return [sign];
      const words=sign.split(" "); if(words.length===1)return [sign.slice(0,limit)];
      let head="",idx=0;
      while(idx<words.length && (!head || head.length+words[idx].length+1<=limit)) head+=(idx?" ":"")+words[idx++];
      const tail=words.slice(idx).join(" "); return [head.slice(0,limit),tail.slice(0,limit)].filter(Boolean);
    }
    function billboard(f,left,y,width,height,p,label,styleIndex){
      const q=left+width, depth=.215, bay=y+height;
      const dark=color(p.dark), base=color(p.base), hot=color(p.hot), headline=color(p.warm);
      f.face(left-.25,y-.25,q+.25,bay+.25,mix(dark,hot,.34),depth-.031);
      // Exact subset repeated into the runtime's real mirrored-sign pass.
      const start=data.length;
      f.face(left,y,q,bay,mix(dark,base,.31),depth,base);
      const pattern=styleIndex%4;
      if(pattern===0){
        const sx=left+width*.74, sy=y+height*.48, radius=Math.min(height*.40,width*.19);
        for(let i=0;i<34;i++){
          const a=Math.PI*2*i/34,b=Math.PI*2*(i+1)/34;
          for(let j=0;j<3;j++){
            const r=radius*(.50+j*.22), k=.42+j*.16, u=depth+.007+j*.001;
            quad(f.point(sx+Math.cos(a)*r,sy+Math.sin(a)*r,u),f.point(sx+Math.cos(b)*r,sy+Math.sin(b)*r,u),
              f.point(sx+Math.cos(b)*(r-.19),sy+Math.sin(b)*(r-.19),u),f.point(sx+Math.cos(a)*(r-.19),sy+Math.sin(a)*(r-.19),u),
              mix(base,hot,.2+k*.55));
          }
        }
      } else if(pattern===1) {
        for(let k=0;k<7;k++){
          const sx=left+width*(.56+.053*k), sy=y+height*(.09+.058*k), sw=width*(.017+k*.008);
          f.face(sx,sy,sx+sw,bay-height*(.08+.045*k),mix(base,hot,.19+k*.072),depth+.009);
        }
      } else if(pattern===2) {
        for(let i=0;i<5;i++){
          const u=left+width*(.47+i*.071), edge=width*.02, v=y+height*(.10+i*.023);
          quad(f.point(u,v,depth+.009),f.point(u+edge,v,depth+.009),
            f.point(Math.min(q-.45,u+width*.28+edge),bay-height*.11,depth+.009),
            f.point(Math.min(q-.62,u+width*.28),bay-height*.11,depth+.009),mix(base,hot,.48-i*.055));
        }
      } else {
        const sx=left+width*.80, sy=y+height*.48, r=Math.min(width*.16,height*.36);
        for(let i=0;i<42;i++){
          const a=i*Math.PI*2/42, b=(i+1)*Math.PI*2/42, k=(1+Math.sin(a))*.5;
          tri(f.point(sx,sy,depth+.008),f.point(sx+Math.cos(a)*r,sy+Math.sin(a)*r,depth+.008),
            f.point(sx+Math.cos(b)*r,sy+Math.sin(b)*r,depth+.008),mix(hot,base,.29),mix(base,headline,k*.8),mix(base,headline,k*.8));
        }
      }
      f.face(left+.35,y+.39,q-.35,y+.53,tint(hot,.84),depth+.013);
      f.face(left+.35,bay-.52,q-.35,bay-.37,tint(hot,.86),depth+.013);
      const lines=wrap(normalize(label)||p.name,14), textWidth=width*.62;
      const step=Math.min(height/(lines.length>1?19:14),textWidth/(lines[0].length*6+1));
      const center=left+width*.355, headlineBase=y+height*(lines.length>1?.54:.41);
      words(f,lines[0],center,headlineBase,step,headline,depth+.024);
      if(lines[1])words(f,lines[1],center,y+height*.23,Math.min(step,textWidth/(lines[1].length*6+1)),headline,depth+.024);
      else if(height>=12){
        const sub=p.sub; words(f,sub,center,y+height*.17,Math.min(height*.028,textWidth/(sub.length*6+1)),tint(hot,1.04),depth+.024);
      }
      for(let i=start;i<data.length;i++) reflectors.push(data[i]);
    }

    const groundShops={
      "Idle Hour Arcade": ["TICKETS","marquee"],
      "Palace": ["PALACE","marquee"],
      "West End Theater": ["BOX OFFICE","marquee"],
      "North Crown": ["HOTEL","lobby"],
      "Ward Tower": ["NEWS","news"],
      "Brill Annex": ["LATE DELI","news"],
      "Chelsea Club": ["CHELSEA","lobby"],
      "Broadcast Tower": ["LOBBY","lobby"],
      "One Broadway": ["BOOKS","news"],
      "Shubert Court": ["SHUBERT","marquee"],
      "Fulton Building": ["COFFEE","news"],
      "Marquee Plaza": ["STAGE DOOR","lobby"]
    };
    function streetfront(f, shop, seed){
      const [name,kind]=shop, w=f.width;
      const theater=kind==="marquee", news=kind==="news", dark=color("#25202a");
      const facing=color(theater?"#4f3743":news?"#444636":"#363e46");
      const brass=color(theater?"#a9785a":news?"#8d7e62":"#8b8076");
      const ivory=color(theater?"#eed3a0":news?"#e9c698":"#edd5b3");
      const amber=color(theater?"#9c674e":news?"#aa7b53":"#b59b81");
      const left=w*(.075+.034*seed), right=w*(.89-.035*seed), span=right-left;
      const lobby=left+span*(theater?.50:news?.73:.37), doorW=Math.min(5.5,span*.21), a=lobby-doorW/2, b=lobby+doorW/2;
      f.face(left,.12,right,6.67,mix(dark,facing,.52),.087,tint(facing,1.14));
      f.face(left,.13,right,.55,tint(brass,.55),.105);
      f.face(left,6.07,right,6.31,tint(brass,.89),.105);
      f.face(left,6.32,right,6.61,tint(amber,.84),.109);
      f.face(a-.28,.13,b+.28,5.95,brass,.121);
      f.face(a,.16,b,5.74,mix(dark,amber,.26),.129,mix(dark,amber,.56));
      f.face(a+.18,3.88,b-.17,5.51,mix(amber,ivory,.42),.134,tint(ivory,.76));
      f.face((a+b)*.50-.07,.16,(a+b)*.50+.07,5.96,tint(brass,.75),.14);
      for(const h of [a+.32,b-.53])f.face(h,2.60,h+.21,2.77,ivory,.145);
      const wings=[[left+.54,a-.57],[b+.57,right-.54]];
      for(let side=0;side<2;side++){
        const [x0,x1]=wings[side], count=Math.max(1,Math.floor((x1-x0)/(news?7.8:11.8)));
        const unit=(x1-x0)/count;
        for(let j=0;j<count;j++){
          const u=x0+j*unit, q=u+unit-.42, h0=theater?.95:1.37;
          if(q-u<.9)continue;
          f.face(u,h0,q,5.68,tint(brass,.77),.117);
          const light=mix(amber,ivory,.26+.48*hash(seed,side,j));
          f.face(u+.11,h0+.16,q-.12,5.53,mix(dark,light,.43),.124,light);
          f.face(u+.17,h0+.29,q-.18,h0+.46,tint(brass,.66),.133);
          f.face(u+.13,4.24,q-.13,4.36,tint(brass,.56),.135);
          if(theater&&j%2===0) {
            const pane=Math.min(2.2,(q-u)*.45), mid=(u+q)*.5, hot=side?color("#e19d68"):color("#b96469");
            f.face(mid-pane/2,1.47,mid+pane/2,4.08,hot,.140,ivory);
            for(let r=0;r<3;r++){
              const y=1.55+r*.23;
              f.face(mid-pane*.38,y,mid+pane*.38,y+.07,tint(dark,.71),.144);
            }
          } else if(news) {
            for(let row=0;row<3;row++) {
              const y=1.64+row*.73;
              f.face(u+.17,y,q-.17,y+.09,tint(brass,.58),.135);
              const tones=[color("#ab7965"),color("#61696c"),color("#ad9977"),color("#8f7778")];
              for(let ix=u+.24,k=0;ix<q-.36;ix+=.83,k++){
                const tone=tones[(k+row+side)%tones.length];
                f.face(ix,y+.10,Math.min(ix+.61,q-.16),y+.27+hash(k,row,side)*.29,tone,.141);
              }
            }
          }
        }
      }
      const capA=theater?Math.max(left,lobby-8.4):news?left+.42:Math.max(left,lobby-3.65);
      const capB=theater?Math.min(right,lobby+8.7):news?right-.43:Math.min(right,lobby+3.58);
      if(capB-capA>3){
        const reach=theater?2.32:news?1.20:1.67, y=5.76;
        quad(f.point(capA,y+.02,.09),f.point(capA,y-.44,reach),f.point(capB,y-.44,reach),f.point(capB,y+.02,.09),
          tint(facing,1.09),tint(brass,.86),tint(brass,.91),tint(facing,1.09));
        f.face(capA,y-.54,capB,y+.17,tint(facing,.46),reach+.015);
        f.face(capA+.08,y-.51,capB-.08,y-.44,tint(brass,1.1),reach+.023);
        words(f,name,(capA+capB)*.5,y-.40,Math.min(.069,(capB-capA-.36)/(name.length*6-1)),ivory,reach+.031);
        if(theater)for(let u=capA+.22;u<capB-.18;u+=.57)f.face(u,y-.52,u+.075,y-.455,tint(ivory,1.02),reach+.034);
      }
    }

    function tower(b,index) {
      const {x,y:z,w,h:d}=b, ground=.055, ht=b.height||30;
      const seed=hash(x,z,13);
      const broadway=diagonals[0], broadX=broadway?broadway.x1+(broadway.x2-broadway.x1)*((z+d*.5-broadway.y1)/(broadway.y2-broadway.y1)):mainX;
      const signAnchor = x + w*.5 < mainX? mainX:Math.max(mainX,broadX);
      const front=Number.isInteger(b.side)?b.side:(x+w*.5<signAnchor?1:3);
      const original=normalize(typeof b.sign==="string"?b.sign:b.name);
      const hero=!!b.hero || (b.hero!==false && Math.abs(x+w*.5-mainX)<143 && Math.abs(z+d*.5-coreZ)<180);
      const material=color(b.tone||"#424653"), base=mix(material,color("#4d5067"),.23);
      const trim=mix(base,color(seed>.53?"#808292":"#667587"),.33);
      const roof=mix(base,color("#2b2d3c"),.54);
      const top=ground+ht;
      box(x,z,w,d,ground,ht,base,[.67,.55,.87,.70,1.07]);
      box(x-.31,z-.31,w+.62,d+.62,top-.76,.78,trim);
      if(options.streaming)plane(x+.34,z+.34,x+w-.34,z+d-.34,top+.020,tint(roof,1.22));
      if(ht>57&&!options.streaming){
        const inset=2+(index%6)*.48, raise=2+(index%5)*2.4;
        box(x+inset,z+inset,w-2*inset,d-2*inset,top,raise,roof);
        const bulkX=x+w*.25, bulkZ=z+d*.43;
        box(bulkX,bulkZ,w*.34,d*.27,top+raise,1.9+seed*3,trim);
        if(index%5===1) box(bulkX+w*.15,bulkZ+d*.10,.53,.55,top+raise+2,9+seed*10,trim);
      }
      for(let side=0;side<4;side++){
        const f=facade(b,side), shade=[.71,.63,.96,.77][side];
        const wall=tint(base,shade), molding=tint(trim,shade), recess=color("#171b29");
        const billboardSide=side===front || hero&&(side===2 && d<96&&w>24);
        const p=styles[(index+(side===front?0:2))%styles.length];
        const casino=original.includes("VELVET");
        const width=f.width;
        const floors=Math.max(2,Math.floor((ht-10)/7.40));
        const interval=(ht-9.65)/floors;
        const cols=Math.max(3,Math.floor(width/(seed>.53?7.7:6.8)));
        const unit=width/cols;
        for(let floor=0;floor<floors;floor++){
          const v=8.22+floor*interval;
          if(v+3.45>top-1.2)continue;
          f.face(.2,v-1.06,width-.2,v-.94,tint(molding,.90),.027);
          if((floor===0||floor===3||floor===floors-1) && seed>.34){
            f.face(.1,v-1.25,width-.1,v-1.06,tint(molding,1.08),.031);
          }
          for(let c=0;c<cols;c++){
            const u=(c+.16)*unit, end=(c+(seed>.53?.82:.74))*unit;
            const chance=hash(x+side*21+c*4,z+floor*9,15);
            const isLit=chance < (floor<4?.32:.22);
            const hot=chance<.05?color("#d1aa84"):chance<.13?color("#8fa6bc"):color("#d9c6a2");
            const window=isLit?mix(molding,hot,.55+.20*hash(floor,c,index)):mix(recess,color("#6d7e9c"),.07+chance*.32);
            f.face(u-.14,v-.13,end+.14,v+3.55,tint(molding,.88),.034);
            f.face(u,v,end,v+3.40,tint(window,.74),.037,tint(window,1.04));
            if(seed<.61) f.face((u+end)*.5-.08,v,(u+end)*.5+.08,v+3.40,tint(recess,1.25),.042);
            if(chance<.10) f.face(u+.07,v+.08,u+(end-u)*.32,v+3.31,tint(window,.76),.045);
          }
        }
        f.face(.14,.06,width-.14,1.19,tint(molding,.74),.032);
        f.face(.15,6.83,width-.15,7.32,tint(molding,1.02),.058);
        const litSide=hero||side===front;
        const shop=groundShops[b.name];
        const dressed=shop && (side===front || (hero && side===2 && width>47));
        if(dressed)streetfront(f,shop,seed);
        if(!dressed) for(let k=0;k<cols;k++){
          const a=(k+.165)*unit, q=(k+.86)*unit, door=k===Math.floor(cols*.47);
          const shadeColor=litSide?mix(tint(color(p.base),.45),recess,.61):recess;
          const warm=color(p.warm), light=mix(shadeColor,warm,.17+hash(k,index,side)*.23);
          f.face(a-.18,door?.09:1.28,q+.18,5.91,tint(molding,1.05),.06);
          f.face(a,door?.11:1.51,q,5.70,shadeColor,.068,tint(light,1.16));
          f.face((a+q)*.5-.09,door?.12:1.51,(a+q)*.5+.09,5.69,recess,.074);
          f.face(a+.07,4.81,q-.07,4.94,tint(recess,.95),.081);
        }
        const glow=mix(color(p.base),color(p.hot),hero?.62:.34);
        if(litSide&&!dressed){
          f.face(.92,6.06,width-.70,6.39,recess,.085);
          const start=data.length;
          f.face(1.13,6.16,width-.98,6.27,glow,.089);
          if(hero)for(let i=start;i<data.length;i++)reflectors.push(data[i]);
        }
        if(billboardSide && (hero||original&&side===front)){
          const centered=side===front?.49:.52;
          const wide=Math.min(width-1.55,width*(hero?.88:.68)), left=Math.max(.89,width*centered-wide*.5);
          billboard(f,left,7.48,wide,hero?Math.min(13.8,ht*.28):Math.min(7.60,ht*.19),hero?p:styles[(index+2)%styles.length],original||p.name,index+side);
          if(hero&&ht>=38){
            const upper=side===front?29.25:23.5, alt=styles[(index+3+side)%styles.length];
            billboard(f,width*.11,upper,width*.78,Math.min(ht-upper-1.4,side===front?21:15),alt,casino?"AFTER HOURS":alt.name,index+side+1);
          }
          if(hero&&side===front&&ht>70){
            const palette=styles[(index+2)%styles.length];
            billboard(f,width*.23,55.5,width*.69,Math.min(23,ht-57),palette,index%3===0?"TIMES SQUARE":palette.name,index+side+2);
          }
        }
      }
    }
    world.buildings.forEach(tower);

    // Off-map geometry frames the north sightline without changing driving bounds.
    function northSkyline(){
      const blocks=[
        [141,-122,58,71,124],[204,-86,64,60,92],[264,-108,79,68,158],[318,-172,63,77,207],
        [348,-82,62,56,112],[399,-128,60,55,154],[456,-198,55,69,225],[489,-85,66,54,104],
        [548,-107,80,52,164],[614,-177,66,75,188],[638,-79,70,48,122],[694,-115,65,59,151],
        [760,-151,59,66,183],[802,-76,71,53,91],[899,-118,68,57,121]
      ];
      blocks.forEach(([x,z,w,d,h],i)=>{
        const stone=mix(color("#282838"),color("#474354"),hash(x,z,i)*.79);
        const body=h*.76, inset=3+i%5*1.2, step=h*.16, upper=h-body-step;
        box(x,z,w,d,-.21,body,stone,[.55,.63,.88,.75,.96]);
        box(x+inset,z+inset,w-inset*2,d-inset*2,body-.21,step,tint(stone,1.04));
        box(x+inset*2,z+inset,w-inset*4,d-inset*3,body+step-.21,upper,tint(stone,.95));
        if(i===3||i===6||i===12) {
          box(x+w*.42,z+d*.51,w*.12,4.1,h-.28,5.2,tint(stone,1.13));
          box(x+w*.47,z+d*.52,.68,.77,h+4.76,9+i%3*3,tint(stone,1.31));
          box(x+w*.47,z+d*.52,.74,.81,h+13.8+i%3*3,.53,color("#ac646e"));
        }
        const f=facade({x,y:z,w,h:d},2);
        for(let row=1;row*7.9<body-1.5;row++)for(let u=5;u<w-4;u+=5.4){
          const v=row*7.9, seed=hash(x+u,row+z,i);
          if(seed<.17){
            const light=mix(color("#6f6480"),color("#c5a98c"),seed*4.3);
            f.face(u,v,u+1.08,v+1.35,light,.029);
          }
        }
      });
    }
    if(!options.streaming)northSkyline();

    // District landmarks are in road space; renderer may draw its own active objective beacon.
    for(const p of world.pois){
      const nd=distanceToRoad(p.x,p.y);
      const marker=mix(C.asphalt,color(p.color||"#d1c495"),.83), radius=5.15, y=nd>39?.167:.031;
      for(let i=0;i<20;i++){
        if (i%5===4) continue;
        const a=Math.PI*2*i/20, b=Math.PI*2*(i+1)/20;
        const ring=(s,r)=>[p.x+Math.cos(s)*r,y,p.y+Math.sin(s)*r];
        quad(ring(b,radius),ring(a,radius),ring(a,radius-.50),ring(b,radius-.50),marker);
      }
    }
    return {vertices:new Float32Array(data),reflectors:new Float32Array(reflectors)};
  }

  const api = {build};
  ns.City3D = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
