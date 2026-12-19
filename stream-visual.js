/* Generated districts only. The permanent Midtown core retains its separate map/LED pass. */
(() => {
  "use strict";
  const api=globalThis.Midnight||(globalThis.Midnight={});
  const road=[.142,.154,.182], curb=[.25,.265,.285], pavement=[.216,.233,.254], white=[.39,.391,.35], yellow=[.40,.31,.136];
  const mod=(x,m)=>((x%m)+m)%m;
  const segment=(r,x,z)=>{
    const dx=r.x2-r.x1,dz=r.y2-r.y1,l=dx*dx+dz*dz||1;
    const t=Math.max(0,Math.min(1,((x-r.x1)*dx+(z-r.y1)*dz)/l));
    return Math.hypot(x-r.x1-dx*t,z-r.y1-dz*t);
  };
  function ground(chunk,{skipVolumes=false,skipGround=false}={}) {
    const data=[],b=chunk.bounds;
    const push=(a,c)=>data.push(a[0],a[1],a[2],...c);
    function quad(a,b,c,d,col){
      push(a,col);push(b,col);push(c,col);push(a,col);push(c,col);push(d,col);
    }
    function rect(x0,z0,x1,z1,y,c){if(x0<x1&&z0<z1)quad([x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0],c);}
    function strip(x0,z0,x1,z1,w,h,col){
      const n=Math.hypot(x1-x0,z1-z0);if(n<.001)return;
      const rx=(z1-z0)/n*w/2,rz=-(x1-x0)/n*w/2;
      quad([x0-rx,h,z0-rz],[x0+rx,h,z0+rz],[x1+rx,h,z1+rz],[x1-rx,h,z1-rz],col);
    }
    if(!skipGround)rect(b.minX,b.minY,b.maxX,b.maxY,-.045,pavement);
    const list=chunk.roads||[];
    if(!skipGround)list.forEach((r,idx)=>{
      const dx=r.x2-r.x1,dz=r.y2-r.y1,n=Math.hypot(dx,dz);
      if(n<1)return;
      const ux=dx/n,uz=dz/n,rx=-uz,rz=ux,vertical=Math.abs(dz)>Math.abs(dx);
      const pad=vertical?.010:.013, spread=vertical?.042:.046;
      strip(r.x1,r.y1,r.x2,r.y2,r.width+5.9,-.020,curb);
      strip(r.x1,r.y1,r.x2,r.y2,r.width,pad,road);
      const major=Math.max(r.width,0)>54;
      const edge=Math.max(2,r.width/2-2.2);
      for(const side of [-1,1]){
        strip(r.x1+rx*edge*side,r.y1+rz*edge*side,r.x2+rx*edge*side,r.y2+rz*edge*side,.29,spread,pavement);
      }
      const v0=vertical?r.y1:r.x1,sign=vertical?Math.sign(dz):Math.sign(dx);
      for(let i=mod((sign>0?-v0:v0),17);i+7<n;i+=17){
        if(i<1)continue;
        const x=r.x1+i*ux,z=r.y1+i*uz;
        if(list.some((p,k)=>k!==idx&&segment(p,x,z)<p.width/2+12))continue;
        strip(x,z,x+ux*7,z+uz*7,.35,spread,major?yellow:white);
      }
      if(!vertical)return;
      for(const p of list){
        if(p.y1!==p.y2)continue;
        const x=r.x1,z=p.y1;
        if(x<Math.min(p.x1,p.x2)||x>Math.max(p.x1,p.x2)||z<Math.min(r.y1,r.y2)||z>Math.max(r.y1,r.y2))continue;
        for(const s of [-1,1]){
          const cz=z+s*(p.width/2+5.8);if(cz<b.minY+1.5||cz>b.maxY-1.5)continue;
          for(let cx=x-r.width/2+3;cx<x+r.width/2-2;cx+=4.1){
            if(cx<b.minX||cx+2>b.maxX)continue;
            rect(cx,cz-1.4,cx+1.95,cz+1.4,.054,white);
          }
        }
      }
    });
    // Volume backing only: the visible lower tiers are the repeated authored facade modules.
    for(const lot of (skipVolumes?[]:chunk.buildings||[])){
      const a=lot.x,z=lot.y,bx=a+lot.w,bz=z+lot.h,y=lot.height;
      const seed=(Math.sin(a*.0123+z*.0321)+1)*.018;
      const cool=lot.style?.includes("brick")?[.245,.185,.175]:[.19+seed,.203+seed,.228+seed];
      const d=cool.map(v=>v*.73), e=cool.map(v=>v*.86);
      quad([a,0,z],[a,y,z],[bx,y,z],[bx,0,z],cool);
      quad([bx,0,z],[bx,y,z],[bx,y,bz],[bx,0,bz],e);
      quad([bx,0,bz],[bx,y,bz],[a,y,bz],[a,0,bz],d);
      quad([a,0,bz],[a,y,bz],[a,y,z],[a,0,z],e);
      rect(a,z,bx,bz,y,cool.map(v=>v*.76));
    }
    return new Float32Array(data);
  }
  api.StreamVisual={ground};
})();

