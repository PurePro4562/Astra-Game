/* Runtime renderer for the individually authored Poly Haven facade bays. */
(() => {
  "use strict";
  const api=globalThis.Midnight||(globalThis.Midnight={});
  const vs=`
    precision highp float;
    attribute vec3 aP; attribute vec3 aN; attribute vec2 aUV;
    attribute vec4 aWhere; attribute vec4 aShape;
    uniform mat4 uVP; uniform vec3 uEye;
    varying vec3 vW; varying vec3 vN; varying vec2 vUV;
    varying float vFog; varying float vTint; varying float vGlow;
    void main(){
      vec2 t=aShape.zw;
      vec2 b=vec2(-t.y,t.x);
      vec2 xz=aWhere.xz+t*aP.x*aShape.x+b*aP.z*4.5;
      vec3 p=vec3(xz.x,aWhere.y+aP.y*aShape.y,xz.y);
      vec2 m=t*aN.x+b*aN.z;
      vW=p-uEye;vN=vec3(m.x,aN.y,m.y);vUV=aUV;vFog=length(vW);
      vTint=aWhere.w;vGlow=step(1.4,aWhere.w);
      gl_Position=uVP*vec4(p,1.);
    }
  `;
  const fs=`
    precision highp float;
    varying vec3 vW; varying vec3 vN; varying vec2 vUV;
    varying float vFog; varying float vTint; varying float vGlow;
    uniform vec3 uEye;
    uniform sampler2D uColor; uniform sampler2D uNormal; uniform sampler2D uRough;
    uniform vec4 uBase; uniform vec3 uEmissive; uniform vec2 uMaps; uniform float uGlass; uniform float uMatR;
    void main(){
      vec3 n=normalize(vN),texnorm=texture2D(uNormal,vUV).xyz*2.-1.;
      #ifdef DERIVATIVES
        vec3 dx=dFdx(vW),dy=dFdy(vW);vec2 ux=dFdx(vUV),uy=dFdy(vUV);
        vec3 px=cross(dy,n),py=cross(n,dx);
        vec3 tangent=px*ux.x+py*uy.x, bitan=px*ux.y+py*uy.y;
        float d=max(max(dot(tangent,tangent),dot(bitan,bitan)),.0000001);
        n=normalize(n*max(.5,texnorm.z)+(tangent*texnorm.x+bitan*texnorm.y)*inversesqrt(d)*mix(1.02,.72,uGlass)*uMaps.y);
      #endif
      vec3 fill=normalize(vec3(-.48,.52,-.63));
      float direct=.52+.48*max(dot(n,fill),0.);
      float tone=min(vTint,1.25);
      vec3 albedo=mix(uBase.rgb,texture2D(uColor,vUV).rgb*uBase.rgb,uMaps.x);
      float r=texture2D(uRough,vUV).r*uMatR;
      // Keep mineral streaks continuous across adjacent modular bays.
      if(uGlass<.5){
        vec3 p=vW+uEye;
        vec2 wall=vec2(p.x+p.z,p.y);
        float drip=texture2D(uRough,fract(wall*vec2(.039,.0041))).r;
        float mottling=texture2D(uRough,fract(wall*.009)).r;
        float soil=clamp((1.-drip)*.52+(1.-mottling)*.27+.23*(1.-smoothstep(0.,8.,p.y)),0.,.52);
        albedo*=1.-soil*vec3(.67,.71,.78);
        r=clamp(r+.13*soil,.08,1.);
      }
      float rim=pow(max(dot(n,normalize(fill-normalize(vW))),0.),mix(36.,7.,r));
      vec3 lit=albedo*direct*tone*vec3(.93,.99,1.10)+rim*(1.-r)*vec3(.13,.15,.20);
      if(uGlass>.5)lit=mix(lit,vec3(.47,.27,.14),vGlow*.65);
      lit+=uEmissive;
      float fog=smoothstep(115.,590.,vFog);
      gl_FragColor=vec4(mix(lit,vec3(.139,.194,.222),fog*.94),1.);
    }
  `;
  function shader(gl,type,code){
    const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  const decode=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const float=b64=>new Float32Array(decode(b64).buffer);
  const uint=b64=>new Uint16Array(decode(b64).buffer);
  const val=(v,fallback)=>Number.isFinite(v)?v:fallback;
  const seeded=(a,b)=>Math.floor(Math.abs(Math.sin(a*.031174+b*.129961)*71892.138))%1023;
  function make(gl,core,stream) {
    const pack=api.BuildingPack;
    if(!pack?.variants?.length)return null;
    const instance=gl.drawElementsInstanced?{
      vertexAttribDivisorANGLE:gl.vertexAttribDivisor.bind(gl),
      drawElementsInstancedANGLE:gl.drawElementsInstanced.bind(gl)
    }:gl.getExtension("ANGLE_instanced_arrays"),derivatives=gl.getExtension("OES_standard_derivatives");
    const program=gl.createProgram();
    const a=shader(gl,gl.VERTEX_SHADER,vs),b=shader(gl,gl.FRAGMENT_SHADER,(derivatives?"#extension GL_OES_standard_derivatives : enable\n#define DERIVATIVES\n":"")+fs);
    gl.attachShader(program,a);gl.attachShader(program,b);gl.linkProgram(program);gl.deleteShader(a);gl.deleteShader(b);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    const attrs=["aP","aN","aUV","aWhere","aShape"].map(id=>gl.getAttribLocation(program,id));
    const uniforms=Object.fromEntries(["uVP","uEye","uColor","uNormal","uRough","uBase","uEmissive","uMaps","uGlass","uMatR"].map(k=>[k,gl.getUniformLocation(program,k)]));
    const textures=new Map(),texturesPending=[];
    function solid(rgb){
      const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([...rgb,255]));
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      return t;
    }
    const white=solid([255,255,255]),normal=solid([128,128,255]),rough=solid([195,195,195]);
    for(const [id,uri] of Object.entries(pack.textures||{})){
      if(typeof uri!=="string"||!uri.startsWith("data:image/"))continue;
      const img=new Image(),t=gl.createTexture();textures.set(id,t);
      gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([170,170,170,255]));
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      texturesPending.push(new Promise(resolve=>{
        img.onload=()=>{
          gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,pack.uvOrigin==="bottom-left");
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          if((img.width&(img.width-1))===0&&(img.height&(img.height-1))===0){
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
          }else{
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          }
          resolve(true);
        };img.onerror=()=>{textures.delete(id);resolve(false);};img.src=uri;
      }));
    }
    let ready=false;
    Promise.all(texturesPending).then(()=>{ready=true;});
    const mats=new Map(pack.materials.map((m,i)=>[m.id??i,m]));
    const needle=(m,kind)=>textures.get(m[kind])||null;
    function geometry(parts){
      return parts.map(p=>{
        const vertices=float(p.vertices),indices=uint(p.indices),grid=gl.createBuffer(),list=gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,grid);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,list);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
        return {grid,list,count:indices.length,mat:mats.get(p.material)||pack.materials[0]};
      });
    }
    const groups=[];
    const variants=pack.variants.map(v=>{
      const record={id:v.id,width:v.width||3,height:v.height||3,
        high:{parts:geometry(v.parts),slots:[],buffer:gl.createBuffer()},
        low:v.partsLow?.length?{parts:geometry(v.partsLow),slots:[],buffer:gl.createBuffer()}:null};
      groups.push(record.high);if(record.low)groups.push(record.low);
      return record;
    });
    const entry=variants.find(v=>String(v.id).includes("entry"))||variants[0],windows=variants.filter(v=>v!==entry);
    const safeWindows=windows.length?windows:variants;
    let key="",tris=0,count=0;
    function fit(c,skipCore,coverage){
      const next=[Math.floor(c.tx/25),Math.floor(c.tz/25),stream?.revision??0,skipCore,coverage?.revision??-1].join(":");
      if(next===key)return;
      key=next;tris=0;count=0;
      for(const g of groups)g.slots.length=0;
      const source=(stream?.activeChunks?.()||[]).flatMap(chunk=>chunk.buildings);
      if(!skipCore)for(const sample of (core.buildings||[]))source.push(sample);
      const candidates=[];
      for(const block of source){
        if(coverage?.lots.has(block.id))continue;
        const cx=block.x+block.w*.5,cz=block.y+block.h*.5;
        const d0=Math.hypot(cx-c.tx,cz-c.tz);
        if(d0>350+Math.max(block.w,block.h)*.45)continue;
        const coreBlock=core.buildings.includes(block);
        const faces=[
          {x:block.x+block.w,z:block.y-.16,dx:-1,dz:0,len:block.w},
          {x:block.x+block.w+.16,z:block.y+block.h,dx:0,dz:-1,len:block.h},
          {x:block.x,z:block.y+block.h+.16,dx:1,dz:0,len:block.w},
          {x:block.x-.16,z:block.y,dx:0,dz:1,len:block.h}
        ];
        const levels=Math.max(1,Math.floor(block.height/14.4)), height=block.height/levels,variation=seeded(block.x,block.y);
        for(let side=0;side<faces.length;side++){
          const brandSide=Number.isInteger(block.side)?block.side:(cx<414?1:3);
          if(coreBlock&&block.hero&&(side===brandSide||(side===2&&block.h<96&&block.w>24)))continue;
          const p=faces[side],side_x=p.x+p.dx*p.len*.5,side_z=p.z+p.dz*p.len*.5;
          const facing=(c.x-side_x)*(-p.dz)+(c.z-side_z)*p.dx;
          if(facing<-9)continue;
          const bays=Math.max(1,Math.floor(p.len/14.5)), span=p.len/bays;
          for(let row=0;row<levels;row++)for(let col=0;col<bays;col++){
            const s=(col+.5)*span,x=p.x+p.dx*s,z=p.z+p.dz*s;
            const dist=Math.hypot(x-c.tx,z-c.tz,(row*height-c.ty)*.74);
            if(dist>315)continue;
            const archetype=row===0&&col%3===variation%3?entry:safeWindows[seeded(variation+col*21,row*19+side)%safeWindows.length];
            const tone=.74+.20*((variation%331)/330), glow=(variation+row*9+col*17)%19===5;
            candidates.push({archetype,dist,slot:[x,row*height,z,glow?tone+1:tone,span/archetype.width,height/archetype.height,p.dx,p.dz]});
          }
        }
      }
      candidates.sort((a,b)=>a.dist-b.dist);
      for(const item of candidates){
        const {archetype,dist,slot}=item,g=(dist>56&&archetype.low)||archetype.high;
        if(!instance&&count>=30)break;
        const triangles=g.parts.reduce((n,p)=>n+p.count/3,0);
        if(tris+triangles>215000||count>=210)continue;
        g.slots.push(...slot);tris+=triangles;count++;
      }
      if(instance)for(const g of groups){
        if(!g.slots.length)continue;
        gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g.slots),gl.DYNAMIC_DRAW);
      }
    }
    function bindMat(m){
      const color=needle(m,"baseColorTexture"),norm=needle(m,"normalTexture"),rt=needle(m,"roughnessTexture");
      for(const [i,t] of [color||white,norm||normal,rt||rough].entries()){
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
      }
      gl.uniform2f(uniforms.uMaps,color?1:0,norm?1:0);
      const paint=m.baseColorFactor||[.51,.45,.42,1];gl.uniform4f(uniforms.uBase,paint[0],paint[1],paint[2],paint[3]??1);
      const e=Array.isArray(m.emission)?m.emission:[0,0,0];gl.uniform3f(uniforms.uEmissive,...e);
      gl.uniform1f(uniforms.uGlass,/glass|glaz/i.test(String(m.id)+" "+String(m.name)));
      gl.uniform1f(uniforms.uMatR,val(m.roughnessFactor,.76));
    }
    function draw(vp,c,skipCore=false,coverage=null){
      if(!ready)return;
      fit(c,skipCore,coverage);
      if(!count)return;
      gl.useProgram(program);gl.uniformMatrix4fv(uniforms.uVP,false,vp);gl.uniform3f(uniforms.uEye,c.x,c.y,c.z);
      gl.uniform1i(uniforms.uColor,0);gl.uniform1i(uniforms.uNormal,1);gl.uniform1i(uniforms.uRough,2);
      for(const n of attrs.slice(0,3))gl.enableVertexAttribArray(n);
      if(instance){for(const n of attrs.slice(3)){gl.enableVertexAttribArray(n);instance.vertexAttribDivisorANGLE(n,1);}}
      for(const group of groups){
        if(!group.slots.length)continue;
        if(instance){
          gl.bindBuffer(gl.ARRAY_BUFFER,group.buffer);
          gl.vertexAttribPointer(attrs[3],4,gl.FLOAT,false,32,0);gl.vertexAttribPointer(attrs[4],4,gl.FLOAT,false,32,16);
        }
        for(const p of group.parts){
          bindMat(p.mat);
          gl.bindBuffer(gl.ARRAY_BUFFER,p.grid);
          gl.vertexAttribPointer(attrs[0],3,gl.FLOAT,false,32,0);gl.vertexAttribPointer(attrs[1],3,gl.FLOAT,false,32,12);gl.vertexAttribPointer(attrs[2],2,gl.FLOAT,false,32,24);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,p.list);
          if(instance)instance.drawElementsInstancedANGLE(gl.TRIANGLES,p.count,gl.UNSIGNED_SHORT,0,group.slots.length/8);
          else for(let i=0;i<group.slots.length;i+=8){
            gl.vertexAttrib4fv(attrs[3],group.slots.slice(i,i+4));gl.vertexAttrib4fv(attrs[4],group.slots.slice(i+4,i+8));
            gl.drawElements(gl.TRIANGLES,p.count,gl.UNSIGNED_SHORT,0);
          }
        }
      }
      if(instance)for(const n of attrs.slice(3))instance.vertexAttribDivisorANGLE(n,0);
      for(const n of attrs)gl.disableVertexAttribArray(n);
      gl.activeTexture(gl.TEXTURE0);
    }
    return {draw,get ready(){return ready;},stats(){return {triangles:tris,instances:count};}};
  }
  api.BuildingRender={make};
})();
