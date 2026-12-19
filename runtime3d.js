/* WebGL depth-tested city. One static batch, one dynamic batch, no dependencies. */
(() => {
  "use strict";
  const api=globalThis.Midnight || (globalThis.Midnight={});
  const TAU=2*Math.PI, DEG=Math.PI/180;
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const approach=(a,b,r,dt)=>a+(b-a)*(1-Math.exp(-r*dt));
  const angle=(from,to)=>((to-from+Math.PI)%TAU+TAU)%TAU-Math.PI;
  const vertex=`
    precision mediump float;
    attribute vec3 aPosition;
    attribute vec3 aColor;
    uniform mat4 uViewProjection;
    uniform vec3 uEye;
    uniform mediump float uMirror;
    varying vec3 vCity;
    varying vec3 vColor;
    varying float vRange;
    varying float vHeight;
    void main(){
      vec3 point=vec3(aPosition.x,mix(aPosition.y,-aPosition.y,uMirror),aPosition.z);
      vCity=aPosition;
      vColor=aColor;
      vRange=distance(point,uEye);
      vHeight=aPosition.y;
      gl_Position=uViewProjection*vec4(point,1.);
    }`;
  const fragment=`
    precision mediump float;
    varying vec3 vColor;
    varying vec3 vCity;
    varying float vRange;
    varying float vHeight;
    uniform mediump float uMirror;
    uniform vec3 uEye;
    float gritHash(vec2 p){float l=dot(mod(p,97.),vec2(1.337,8.215));return fract(sin(l)*719.77);}
    float gritNoise(vec2 p){
      vec2 cell=floor(p),w=fract(p);w=w*w*(3.-2.*w);
      return mix(mix(gritHash(cell),gritHash(cell+vec2(1.,0.)),w.x),
        mix(gritHash(cell+vec2(0.,1.)),gritHash(cell+vec2(1.,1.)),w.x),w.y);
    }
    ${api.Surface3D?.code||""}
    float spill(vec2 p){float n=max(0.,1.-distance(vCity.xz,p)/125.);return n*n;}
    void main(){
      // A street can span the entire district in a single triangle.
      float rangeHere=uMirror>.5?vRange:distance(vCity,uEye);
      float haze=smoothstep(100.,510.,rangeHere);
      float heightMix=smoothstep(0.,85.,vHeight);
      vec3 air=mix(vec3(.145,.214,.233),vec3(.088,.128,.171),heightMix);
      vec3 bleed=(spill(vec2(399.,346.))*vec3(.20,.065,.18)+spill(vec2(497.,356.))*vec3(.04,.14,.19)+spill(vec2(430.,214.))*vec3(.16,.075,.028)+spill(vec2(490.,500.))*vec3(.055,.08,.18))*max(.0,1.-vHeight/95.);
      vec3 lit=vColor+bleed*(.55+vColor*.56);
      float ground=(1.-smoothstep(.02,.78,abs(vHeight)))*(1.-uMirror);
      float broad=gritNoise(vCity.xz*vec2(.065,.12))-.46;
      float grit=gritNoise(vCity.xz*vec2(1.75,2.3))-.5;
      float film=smoothstep(.22,.52,broad);
      float nearDetail=1.-smoothstep(10.,110.,rangeHere);
      lit+=ground*(vec3(broad*.046+grit*.029*nearDetail)-film*vec3(.037,.030,.027));
      float roofSurface=0.;
      #ifdef ROOFLINE_NORMALS
        vec3 planeN=cross(dFdx(vCity),dFdy(vCity));
        roofSurface=step(.6,vHeight)*step(.95,abs(planeN.y)/max(.00001,length(planeN)));
      #endif
      ${api.Surface3D?"lit=pavementDetail(lit,vCity,vHeight,rangeHere,dot(vColor,vec3(.333)),roofSurface);":""}
      gl_FragColor=vec4(mix(lit,air,haze*.94)*mix(1.,1.-haze*.65,uMirror),1.);
    }`;
  // Draw only screen-reprojected light from geometrically mirrored LED surfaces.
  // Damp film gets a broad filtered glint; sparse irregular puddles get a sharper image.
  const wetVertex=`
    precision mediump float;
    attribute vec3 aPosition;
    attribute vec3 aColor;
    uniform mat4 uViewProjection;
    varying vec3 vGround;
    varying vec3 vWet;
    void main(){vGround=aPosition;vWet=aColor;gl_Position=uViewProjection*vec4(aPosition,1.);}
  `;
  const wetFragment=`
    precision mediump float;
    uniform sampler2D uLight;
    uniform vec2 uSize;
    uniform vec2 uLow;
    uniform vec3 uEye;
    varying vec3 vGround;
    varying vec3 vWet;
    float hash(vec2 p){return fract(sin(dot(mod(p,203.),vec2(127.1,311.7)))*4375.8);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
    void main(){
      vec2 xz=vGround.xz;
      float edge=smoothstep(0.,.09,min(vWet.x,1.-vWet.x))*smoothstep(.0,.045,min(vWet.y,1.-vWet.y));
      float weather=noise(xz*vec2(.067,.115))+noise(xz*.21)*.22;
      float pools=smoothstep(.59,.75,weather)*(.26+.74*smoothstep(.10,.33,abs(vWet.x-.5)));
      float sheen=smoothstep(.19,.73,weather);
      vec2 uv=gl_FragCoord.xy/uSize, pixel=1./uLow;
      uv.x+=(noise(xz*.73)-.5)*mix(.007,.0012,pools);
      vec3 source=texture2D(uLight,uv).rgb;
      vec3 blur=(texture2D(uLight,uv+pixel*vec2(2.4,-1.9)).rgb+texture2D(uLight,uv+pixel*vec2(-2.4,1.9)).rgb+texture2D(uLight,uv+pixel*vec2(0.,2.1)).rgb)*.33333;
      vec3 surface=mix(blur*.7,source,pools);
      vec3 ray=uEye-vGround;
      float fresnel=pow(clamp(1.-abs(normalize(ray).y),0.,1.),2.);
      float mask=edge*(.08+.52*pools+.17*sheen)*(.35+.65*fresnel)*(1.-smoothstep(110.,430.,length(ray)));
      float signal=max(surface.r,max(surface.g,surface.b));
      gl_FragColor=vec4(surface,min(.7,mask*signal*.91));
    }
  `;
  function wetStrips(world){
    const data=[];
    const push=(p,u,v)=>data.push(p[0],.058,p[1],u,v,0);
    for(const r of world.roads){
      const dx=r.x2-r.x1,dz=r.y2-r.y1,length=Math.hypot(dx,dz);
      if(!length||r.width<35)continue;
      const n=.44*r.width,x=-dz/length*n,z=dx/length*n;
      const a=[r.x1-x,r.y1-z],b=[r.x2-x,r.y2-z],c=[r.x2+x,r.y2+z],d=[r.x1+x,r.y1+z];
      push(a,0,0);push(b,0,1);push(c,1,1);push(a,0,0);push(c,1,1);push(d,1,0);
    }
    return new Float32Array(data);
  }
  // Row form of a right-handed lookAt, stored as WebGL's column-major arrays.
  function look(out,ex,ey,ez,tx,ty,tz) {
    let zx=ex-tx,zy=ey-ty,zz=ez-tz;
    const zn=Math.hypot(zx,zy,zz)||1; zx/=zn;zy/=zn;zz/=zn;
    const xn=Math.hypot(zz,zx)||1,xx=zz/xn,xz=-zx/xn;
    const yx=zy*xz,yy=zz*xx-zx*xz,yz=-zy*xx;
    out[0]=xx;out[1]=yx;out[2]=zx;out[3]=0;
    out[4]=0;out[5]=yy;out[6]=zy;out[7]=0;
    out[8]=xz;out[9]=yz;out[10]=zz;out[11]=0;
    out[12]=-(xx*ex+xz*ez);out[13]=-(yx*ex+yy*ey+yz*ez);out[14]=-(zx*ex+zy*ey+zz*ez);out[15]=1;
  }
  function project(out,view,aspect,fov){
    const f=1/Math.tan(fov/2),near=.65,far=760, a=(far+near)/(near-far),b=2*far*near/(near-far);
    for(let i=0;i<16;i+=4){
      out[i]=view[i]*f/aspect;out[i+1]=view[i+1]*f;
      out[i+2]=view[i+2]*a+view[i+3]*b;out[i+3]=-view[i+2];
    }
  }
  function obstruction(world,x,y,z,dx,dy,dz,extent) {
    let best=extent;
    for(const b of world.buildings){
      let lo=0,hi=best;
      // Pad slightly to keep the near clip plane clear of the facade.
      const min=[b.x-1.25,-1,b.y-1.25],max=[b.x+b.w+1.25,b.height+2,b.y+b.h+1.25],p=[x,y,z],d=[dx,dy,dz];
      for(let n=0;n<3;n++){
        if(Math.abs(d[n])<.0001){if(p[n]<min[n]||p[n]>max[n]){hi=-1;break;}continue;}
        const a=(min[n]-p[n])/d[n],c=(max[n]-p[n])/d[n];lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));
        if(lo>hi)break;
      }
      if(lo<=hi&&hi>=0)best=Math.max(2.2,lo-.9);
    }
    return best;
  }
  function camera(yaw=0){return {yaw,pitch:13*DEG,manualUntil:0,orbitHold:false,distance:0,x:0,y:0,z:0,tx:0,ty:0,tz:0,fov:53*DEG,seenMode:null,flying:0,verticalLead:0,firstPerson:false,roofLook:false,walkingPhase:0};}
  function orbit(c,dx,dy,seconds){
    const roof=c.firstPerson||c.roofLook;
    c.yaw=(c.yaw+dx*(roof?.0053:-.0065))%TAU;
    c.pitch=clamp(c.pitch+dy*.0045,(roof?-78:-29)*DEG,(roof?76:46)*DEG);
    c.manualUntil=seconds+2.4;
  }
  function mouseLook(c,dx,dy,seconds){
    if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
    // Positive horizontal relative motion looks right; negative vertical motion looks up.
    c.yaw=(c.yaw+clamp(dx,-300,300)*.0053)%TAU;
    const roof=c.firstPerson||c.roofLook;
    c.pitch=clamp(c.pitch+clamp(dy,-300,300)*.0045,(roof?-78:-37)*DEG,(roof?76:55)*DEG);
    c.manualUntil=seconds+2.4;
  }
  function align(c,actor,seconds){
    c.yaw=actor.angle;c.pitch=(c.firstPerson?-5:13)*DEG;c.manualUntil=seconds+.2;
  }
  function update(c,state,world,seconds,dt,aspect){
    const car=state.mode==="car",focus=car?state.drive.car:state.player,swap=c.seenMode!==state.mode;
    c.roofLook=!!state.swing;
    // Preserve the look angles in Roofline, including when changing view or
    // briefly boarding a car. Keep legacy Delivery chase behavior separate.
    if(swap&&car&&!c.roofLook)align(c,focus,seconds);
    if(car&&!c.roofLook&&!c.orbitHold&&seconds>c.manualUntil&&Math.abs(focus.speed)>4){
      const goal=focus.angle+(focus.speed<-9?Math.PI:0);
      c.yaw+=angle(c.yaw,goal)*(1-Math.exp(-2.8*dt));
      c.pitch=approach(c.pitch,11*DEG,2,dt);
    }
    c.seenMode=state.mode;
    const swing=car?null:state.swing, air=!!swing&&!swing.grounded;
    const speed=car?Math.max(0,Math.abs(focus.speed)):air?Math.hypot(Number(swing.vx)||0,Number(swing.vz)||0):0;
    const elevation=car?0:Math.max(0,Number(focus.elevation)||0);
    if(c.firstPerson&&!car){
      const walk=swing?.grounded&&!swing?.climb?Math.max(0,Number(focus.speed)||0):0;
      c.walkingPhase=(c.walkingPhase+walk*dt*.47)%TAU;
      const sway=Math.sin(c.walkingPhase)*Math.min(.12,walk*.0052);
      const cosy=Math.cos(c.yaw),siny=Math.sin(c.yaw),cp=Math.cos(c.pitch),sp=Math.sin(c.pitch);
      c.x=focus.x;c.y=elevation+7.55+sway;c.z=focus.y;
      c.tx=c.x+18*cosy*cp;c.ty=c.y-18*sp;c.tz=c.z+18*siny*cp;
      const view=(aspect<.78?75:66)*DEG+Math.min(4*DEG,speed*.00031);
      c.fov=approach(c.fov,view,8,dt);
      c.distance=0;c.airborne=air;
      return c;
    }
    c.airborne=air;
    c.flying=approach(c.flying,air?1:0,3.8,dt);
    c.verticalLead=approach(c.verticalLead,air?clamp(swing.vy*.049,-4.6,5.3):0,3.6,dt);
    const aimY=elevation+(car?4.9:5.3),fx=focus.x,fz=focus.y;
    const extent=(car?34+speed*.06:22+c.flying*(1.5+Math.min(7.8,speed*.042)))*(aspect<.78?1.18:1);
    const dx=-Math.cos(c.yaw)*Math.cos(c.pitch),dy=Math.max(-.07,Math.sin(c.pitch)),dz=-Math.sin(c.yaw)*Math.cos(c.pitch);
    const clear=obstruction(world,fx,aimY,fz,dx,dy,dz,extent);
    if(!c.distance||swap)c.distance=clear;else if(clear<c.distance)c.distance=clear;else c.distance=approach(c.distance,clear,7,dt);
    c.x=fx+dx*c.distance;c.y=aimY+dy*c.distance;c.z=fz+dz*c.distance;
    const lead=car?7:4+c.flying*(1.0+Math.min(3.0,speed*.023));
    if(c.roofLook){
      // Collision changes follow distance only, never the optical yaw/pitch.
      const cp=Math.cos(c.pitch);
      c.tx=c.x+22*Math.cos(c.yaw)*cp;c.ty=c.y-22*Math.sin(c.pitch);c.tz=c.z+22*Math.sin(c.yaw)*cp;
    }else{
      c.tx=fx+Math.cos(c.yaw)*lead;c.tz=fz+Math.sin(c.yaw)*lead;
      c.ty=aimY+(car?.75:2.2)+Math.max(0,-c.pitch)*24+c.verticalLead;
    }
    c.fov=approach(c.fov,(aspect<.78?63:53)*DEG+Math.min(6*DEG,speed*(car?.00063:.00075)),3.7,dt);
    return c;
  }
  function create(canvas,world,stream=null){
    const core=stream?.core||world;
    if(!api.City3D||!api.Actors3D) throw Error("Incomplete 3D game files.");
    const quality=api.Atmosphere && !new URLSearchParams(location.search).has("lite");
    const modern=quality&&canvas.getContext("webgl2",{alpha:true,antialias:false,depth:true});
    let gl=modern||canvas.getContext("webgl",{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:false,powerPreference:"default"});
    if(!gl)throw Error("This browser couldn't start WebGL.");
    let atmosphere=null;
    if(modern)try{atmosphere=api.Atmosphere(canvas,gl,world);}catch(e){console.warn("Atmosphere unavailable",e);}
    function compile(type,source){
      const shader=gl.createShader(type);
      const high=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision>0;
      gl.shaderSource(shader,high?source.replace("precision mediump float;","precision highp float;"):source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const why=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(why||"Shader did not compile.");}
      return shader;
    }
    function program(fragmentShader, vertexShader){
      const vs=compile(gl.VERTEX_SHADER,vertexShader),fs=compile(gl.FRAGMENT_SHADER,fragmentShader);
      const prog=gl.createProgram();gl.attachShader(prog,vs);gl.attachShader(prog,fs);gl.linkProgram(prog);
      gl.deleteShader(vs);gl.deleteShader(fs);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog)||"3D program did not link.");
      return {prog,position:gl.getAttribLocation(prog,"aPosition"),color:gl.getAttribLocation(prog,"aColor"),
        matrix:gl.getUniformLocation(prog,"uViewProjection"),eye:gl.getUniformLocation(prog,"uEye"),mirror:gl.getUniformLocation(prog,"uMirror")};
    }
    const horizontalDetail=gl.getExtension("OES_standard_derivatives");
    const base=program((horizontalDetail?"#extension GL_OES_standard_derivatives : enable\n#define ROOFLINE_NORMALS\n":"")+fragment,vertex);
    const surface=api.Surface3D?.create(gl,base.prog);
    let buildings=null;try{buildings=api.BuildingRender?.make(gl,core,stream)||null;}catch(err){console.warn("Authored facade renderer unavailable.",err);}
    let hero=null; try{hero=api.PlayerRender?.create(gl)||null;}catch(err){console.warn("Optional courier renderer did not start.",err);}
    let sedan=null;try{sedan=api.VehicleRender?.create(gl)||null;}catch(err){console.warn("Optional sedan renderer did not start.",err);}
    let hands=null;try{hands=api.Hands3D?.create(gl)||null;}catch(err){console.warn("Optional first-person hands did not start.",err);}
    const heroEye=new Float32Array(3), actorView={};
    const cityMesh=api.City3D.build(core,{streaming:!!stream}),city=cityMesh.vertices,fixed=gl.createBuffer(),dynamic=gl.createBuffer();
    if(!(city instanceof Float32Array)||city.length<18||city.length%18)throw Error("City vertex data is invalid.");
    gl.bindBuffer(gl.ARRAY_BUFFER,fixed);gl.bufferData(gl.ARRAY_BUFFER,city,gl.STATIC_DRAW);
    const LED=cityMesh.reflectors;
    let reflection=null;
    if(LED instanceof Float32Array && LED.length){
      try{
        const wet=program(wetFragment,wetVertex),ground=wetStrips(core),emit=gl.createBuffer(),floor=gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,emit);gl.bufferData(gl.ARRAY_BUFFER,LED,gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER,floor);gl.bufferData(gl.ARRAY_BUFFER,ground,gl.STATIC_DRAW);
        reflection={wet,emit,emitCount:LED.length/6,floor,floorCount:ground.length/6,target:gl.createFramebuffer(),tex:gl.createTexture(),depth:gl.createRenderbuffer(),w:0,h:0};
        for(const id of ["uSize","uLow","uLight"])reflection[id]=gl.getUniformLocation(wet.prog,id);
        gl.bindTexture(gl.TEXTURE_2D,reflection.tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      }catch(err){console.warn("Optional LED reflections unavailable.",err);}
    }
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
    const view=new Float32Array(16),vp=new Float32Array(16);
    let width=0,height=0,bytes=0,active=base;
    const ropeBuffer=gl.createBuffer();let ropeBytes=0;
    function select(p,c){
      active=p;gl.useProgram(p.prog);gl.enableVertexAttribArray(p.position);gl.enableVertexAttribArray(p.color);
      gl.uniformMatrix4fv(p.matrix,false,vp);gl.uniform3f(p.eye,c.x,c.y,c.z);
    }
    const measure=()=>{
      const rect=canvas.getBoundingClientRect(),limit=Math.min(globalThis.devicePixelRatio||1,1.4,1780/Math.max(1,rect.width));
      const w=Math.max(1,Math.round(rect.width*limit)),h=Math.max(1,Math.round(rect.height*limit));
      if(w!==width||h!==height){
        width=canvas.width=w;height=canvas.height=h;gl.viewport(0,0,width,height);
        if(reflection){
          const r=reflection,scale=Math.min(.75,560/w,350/h);r.w=Math.max(1,Math.round(w*scale));r.h=Math.max(1,Math.round(h*scale));
          gl.bindTexture(gl.TEXTURE_2D,r.tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,r.w,r.h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.bindRenderbuffer(gl.RENDERBUFFER,r.depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,r.w,r.h);
          gl.bindFramebuffer(gl.FRAMEBUFFER,r.target);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,r.tex,0);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,r.depth);
          const valid=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);
          if(!valid)reflection=null;
        }
      }
      return width/height;
    };
    function draw(buffer,vertices){
      if(!vertices)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.vertexAttribPointer(active.position,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(active.color,3,gl.FLOAT,false,24,12);
      gl.drawArrays(gl.TRIANGLES,0,vertices);
    }
    const chunkBuffers=new Map();
    let seenRevision=-1,lastCover=null,lastRoadCover=null,surrounding=[];
    function chunkDraw(cover,roadCover){
      if(!stream||!api.StreamVisual)return;
      if(seenRevision!==stream.revision||cover!==lastCover||roadCover!==lastRoadCover){
        seenRevision=stream.revision;lastCover=cover;lastRoadCover=roadCover;
        surrounding=stream.activeChunks().map(chunk=>{
          const skipVolumes=!!cover?.cells.has(chunk.id),skipGround=!!roadCover?.cells.has(chunk.id);
          const key=chunk.id+(skipVolumes?":authored":":lite")+(skipGround?":wet":":paving");
          let q=chunkBuffers.get(key);
          if(q){chunkBuffers.delete(key);chunkBuffers.set(key,q);return q;}
          const data=api.StreamVisual.ground(chunk,{skipVolumes,skipGround}),buf=gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
          q={buf,count:data.length/6};chunkBuffers.set(key,q);return q;
        });
        while(chunkBuffers.size>36){
          const id=chunkBuffers.keys().next().value,old=chunkBuffers.get(id);
          gl.deleteBuffer(old.buf);chunkBuffers.delete(id);
        }
      }
      for(const q of surrounding)draw(q.buf,q.count);
    }
    function render(state,c,detail){
      const aspect=width/Math.max(height,1);
      c.viewportHeight=height;
      const loaded=!!atmosphere?.city;
      look(view,c.x,c.y,c.z,c.tx,c.ty,c.tz);project(vp,view,aspect,c.fov);
      select(base,c);surface?.bind(false);
      if(reflection&&!loaded){
        const r=reflection;
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);
        gl.bindFramebuffer(gl.FRAMEBUFFER,r.target);gl.viewport(0,0,r.w,r.h);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(base.mirror,1);
        draw(r.emit,r.emitCount);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,width,height);
      }
      if(atmosphere){atmosphere.begin(c,detail.time,width,height);select(base,c);}
      else gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(base.mirror,0);
      const coverage=loaded?atmosphere.streamCoverage:null;
      const roadCoverage=loaded?atmosphere.streamRoadCoverage:null;
      surface?.bind(true);if(!loaded)draw(fixed,city.length/6);chunkDraw(coverage,roadCoverage);surface?.bind(false);
      if(reflection&&!loaded){
        const r=reflection;
        select(r.wet,c);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,r.tex);
        gl.uniform1i(r.uLight,0);gl.uniform2f(r.uSize,width,height);gl.uniform2f(r.uLow,r.w,r.h);
        gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
        draw(r.floor,r.floorCount);gl.depthMask(true);gl.disable(gl.BLEND);select(base,c);
      }
      if(buildings?.ready){buildings.draw(vp,c,loaded,coverage);select(base,c);surface?.bind(false);}
      const eyesOnly=c.firstPerson&&state.mode==="foot";
      const useHero=!eyesOnly&&!!hero?.ready&&state.mode==="foot";
      const useSedan=!!sedan?.ready;
      Object.assign(actorView,detail,{hidePlayer:eyesOnly||useHero,hideCar:useSedan});
      const actors=api.Actors3D.build(state,actorView);
      if(actors.length){
        gl.bindBuffer(gl.ARRAY_BUFFER,dynamic);
        if(actors.byteLength>bytes){bytes=Math.ceil(actors.byteLength/16384)*16384;gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.DYNAMIC_DRAW);}
        gl.bufferSubData(gl.ARRAY_BUFFER,0,actors);draw(dynamic,actors.length/6);
      }
      if(useHero||useSedan){heroEye[0]=c.x;heroEye[1]=c.y;heroEye[2]=c.z;}
      if(useHero)hero.draw(state.player,vp,heroEye,detail.time,state.swing||null);
      if((state.swing?.ropes?.length||state.swing?.rope)&&api.SwingVisual){
        const handPositions=eyesOnly&&hands?api.Hands3D.handPoints?.(state,c,detail.time,{width,height}):null;
        const rope=api.SwingVisual.build(state,c,detail.time,handPositions);
        if(rope.length){
          select(base,c);surface?.bind(false);
          gl.bindBuffer(gl.ARRAY_BUFFER,ropeBuffer);
          if(rope.byteLength>ropeBytes){ropeBytes=Math.ceil(rope.byteLength/4096)*4096;gl.bufferData(gl.ARRAY_BUFFER,ropeBytes,gl.DYNAMIC_DRAW);}
          gl.bufferSubData(gl.ARRAY_BUFFER,0,rope);draw(ropeBuffer,rope.length/6);
        }
      }
      if(useSedan)sedan.draw(state.drive.car,vp,heroEye,detail.time,state.mode==="car",state.drive.distanceTravelled);
      atmosphere?.end();
      if(eyesOnly&&hands)hands.draw(state,c,detail.time,{width,height});
    }
    measure();
    return {render,measure,get detailedCity(){return atmosphere?.city===true;},
      get streamedArt(){return atmosphere?.streamedArt||null;},
      get streamedRoads(){return atmosphere?.streamedRoads||null;}};
  }
  api.Runtime3D={create,camera,orbit,mouseLook,align,update};
})();
