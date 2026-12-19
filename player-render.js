/* Dependency-free narrow importer/renderer for the shipped, validated Courier GLB. */
(function(root,factory){
  const player=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=player;
  (root.Midnight||(root.Midnight={})).PlayerRender=player;
})(globalThis,function(){
  "use strict";
  const clamp=(v,a,b)=>Math.min(Math.max(v,a),b);
  const comps={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
  const types={5121:[Uint8Array,"getUint8",1],5123:[Uint16Array,"getUint16",2],5126:[Float32Array,"getFloat32",4]};
  const h=(v,i=0)=>Math.hypot(v[i],v[i+1],v[i+2],v[i+3])||1;
  function parse(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u=o=>v.getUint32(o,true);
    if(u(0)!==0x46546c67||u(4)!==2||u(8)!==bytes.length||u(16)!==0x4e4f534a)throw Error("Invalid courier GLB header");
    const end=20+u(12),bin=end+8;
    if(bin>bytes.length||u(end+4)!==0x004e4942||bin+u(end)!==bytes.length)throw Error("Invalid courier GLB binary chunk");
    const d=JSON.parse(new TextDecoder().decode(bytes.subarray(20,end)));
    if(d.asset?.version!=="2.0"||d.buffers?.length!==1||d.buffers[0].uri||d.extensionsRequired?.length)throw Error("Unsupported courier GLB feature");
    function view(id){
      const b=d.bufferViews[id],first=b.byteOffset||0;
      if(b.buffer!==0||first<0||first+b.byteLength>d.buffers[0].byteLength||bin+first+b.byteLength>bytes.length)throw Error("Courier buffer bounds");
      return {start:bin+first,len:b.byteLength,stride:b.byteStride};
    }
    const access=new Map();
    function data(id){
      if(access.has(id))return access.get(id);
      const a=d.accessors[id], b=view(a.bufferView), n=comps[a.type], t=types[a.componentType], at=a.byteOffset||0;
      if(!n||!t||a.sparse||a.count<1)throw Error("Unsupported courier accessor");
      const stride=b.stride||n*t[2], base=b.start+at;
      if(at<0||stride<n*t[2]||at+stride*(a.count-1)+n*t[2]>b.len)throw Error("Courier accessor bounds");
      const values=new (a.normalized?Float32Array:t[0])(a.count*n);
      const divisor=a.normalized?(a.componentType===5121?255:a.componentType===5123?65535:1):1;
      for(let i=0;i<a.count;i++)for(let p=0;p<n;p++)values[i*n+p]=v[t[1]](base+i*stride+p*t[2],true)/divisor;
      access.set(id,values);return values;
    }
    const meshNode=d.nodes.find(x=>x.mesh!==undefined&&x.skin!==undefined);
    if(!meshNode||d.skins.length!==1)throw Error("Missing courier skin");
    const skin=d.skins[meshNode.skin], joints=skin.joints, inverse=data(skin.inverseBindMatrices);
    const parents=new Int16Array(d.nodes.length).fill(-1),order=[];
    function walk(i){
      if(order.includes(i))throw Error("Invalid courier joint hierarchy");
      order.push(i);
      for(const c of d.nodes[i].children||[]){parents[c]=i;walk(c);}
    }
    for(const i of d.scenes[d.scene||0].nodes)walk(i);
    if(inverse.length!==joints.length*16||joints.some(j=>!order.includes(j)))throw Error("Invalid courier inverse bind");
    const rest=new Float32Array(d.nodes.length*10);
    for(let i=0;i<d.nodes.length;i++){
      const n=d.nodes[i];
      if(n.matrix)throw Error("Unsupported static courier transform");
      rest.set(n.translation||[0,0,0],i*10);
      rest.set(n.rotation||[0,0,0,1],i*10+3);
      rest.set(n.scale||[1,1,1],i*10+7);
    }
    const paths={translation:[0,3],rotation:[3,4],scale:[7,3]};
    const clips=d.animations.map(a=>{
      let end=0;
      const tracks=a.channels.map(c=>{
        const s=a.samplers[c.sampler], time=data(s.input), values=data(s.output), p=paths[c.target.path];
        if(!p||(s.interpolation&&!["LINEAR","STEP"].includes(s.interpolation))||time.length*p[1]!==values.length)throw Error("Unsupported courier animation");
        end=Math.max(end,time[time.length-1]);
        return {time,values,len:p[1],at:c.target.node*10+p[0],q:c.target.path==="rotation",step:s.interpolation==="STEP"};
      });
      return {name:a.name,end,tracks};
    });
    const meshes=d.meshes[meshNode.mesh].primitives.map(p=>{
      if(p.mode!==undefined&&p.mode!==4)throw Error("Unsupported courier primitive");
      const a=p.attributes, material=d.materials[p.material], color=material.pbrMetallicRoughness;
      const position=data(a.POSITION),normal=data(a.NORMAL),uv=data(a.TEXCOORD_0), joint=data(a.JOINTS_0),weight=data(a.WEIGHTS_0),idx=data(p.indices);
      if(!(idx instanceof Uint16Array)||normal.length!==position.length||uv.length*3!==position.length*2||joint.length*3!==position.length*4||joint.length!==weight.length)throw Error("Invalid courier primitive");
      return {position,normal,uv,joint,weight,idx,color:d.textures[color.baseColorTexture.index].source,
        normalTex:material.normalTexture?d.textures[material.normalTexture.index].source:-1,
        normalScale:material.normalTexture?.scale||1,roughness:color.roughnessFactor??1,alpha:material.alphaMode==="BLEND"};
    });
    const images=d.images.map(img=>{
      if(img.uri||!["image/png","image/jpeg"].includes(img.mimeType))throw Error("Unsupported courier image");
      const a=view(img.bufferView);
      return {bytes:bytes.subarray(a.start,a.start+a.len),mime:img.mimeType};
    });
    return {rest,joints,parents,order,inverse,clips,meshes,images,names:d.nodes.map(n=>n.name||"")};
  }
  function multiply(out,o,a,i,b,j){
    for(let c=0;c<16;c+=4){
      const x=b[j+c],y=b[j+c+1],z=b[j+c+2],w=b[j+c+3];
      for(let r=0;r<4;r++)out[o+c+r]=a[i+r]*x+a[i+4+r]*y+a[i+8+r]*z+a[i+12+r]*w;
    }
  }
  function matrix(out,o,trs,i){
    const x=trs[i+3],y=trs[i+4],z=trs[i+5],w=trs[i+6],sx=trs[i+7],sy=trs[i+8],sz=trs[i+9];
    const xx=x*x*2, yy=y*y*2, zz=z*z*2,xy=x*y*2,xz=x*z*2,yz=y*z*2,wx=w*x*2,wy=w*y*2,wz=w*z*2;
    out[o]=(1-yy-zz)*sx;out[o+1]=(xy+wz)*sx;out[o+2]=(xz-wy)*sx;out[o+3]=0;
    out[o+4]=(xy-wz)*sy;out[o+5]=(1-xx-zz)*sy;out[o+6]=(yz+wx)*sy;out[o+7]=0;
    out[o+8]=(xz+wy)*sz;out[o+9]=(yz-wx)*sz;out[o+10]=(1-xx-yy)*sz;out[o+11]=0;
    out[o+12]=trs[i];out[o+13]=trs[i+1];out[o+14]=trs[i+2];out[o+15]=1;
  }
  function lerp(dst,o,a,ai,b,bi,n,t,quat){
    if(quat&&(a[ai]*b[bi]+a[ai+1]*b[bi+1]+a[ai+2]*b[bi+2]+a[ai+3]*b[bi+3])<0){
      for(let k=0;k<n;k++)dst[o+k]=(1-t)*a[ai+k]-t*b[bi+k];
    }else for(let k=0;k<n;k++)dst[o+k]=a[ai+k]+(b[bi+k]-a[ai+k])*t;
    if(quat){const s=h(dst,o);for(let k=0;k<4;k++)dst[o+k]/=s;}
  }
  function apply(out,at,clip,t){
    for(const c of clip.tracks){
      const list=c.time,n=list.length;
      if(n===1||t<=list[0]){for(let k=0;k<c.len;k++)out[c.at+k]=c.values[k];continue;}
      let low=0,hi=n-1;
      while(hi-low>1){const p=(hi+low)>>1;if(list[p]>t)hi=p;else low=p;}
      if(c.step){const base=(t>=list[n-1]?n-1:low)*c.len;for(let k=0;k<c.len;k++)out[c.at+k]=c.values[base+k];continue;}
      lerp(out,c.at,c.values,low*c.len,c.values,hi*c.len,c.len,clamp((t-list[low])/(list[hi]-list[low]),0,1),c.q);
    }
  }
  function pose(model){
    const local=new Float32Array(16), world=new Float32Array(model.order.length*16), bank=new Float32Array(model.joints.length*16);
    const target=model.rest.slice(), state=model.rest.slice(), last=model.rest.slice();
    let phase=0,active=null,lastModeId=null,switchAt=1;
    const rUpper=model.names?.indexOf("Bip01 R UpperArm")??-1,rElbow=model.names?.indexOf("Bip01 R Forearm")??-1,rHand=model.names?.indexOf("Bip01 R Hand")??-1;
    const lHand=model.names?.indexOf("Bip01 L Hand")??-1,lUpper=model.names?.indexOf("Bip01 L UpperArm")??-1,lElbow=model.names?.indexOf("Bip01 L Forearm")??-1;
    function combine(trs){
      for(const i of model.order){
        matrix(local,0,trs,i*10);
        const parent=model.parents[i],o=i*16;
        if(parent<0)world.set(local,o);else multiply(world,o,world,parent*16,local,0);
      }
    }
    function solve(trs){
      combine(trs);
      // glTF skin matrices, world-transformed once; mesh-node transform must not be applied again.
      model.joints.forEach((j,k)=>multiply(bank,k*16,world,j*16,model.inverse,k*16));
      return bank;
    }
    function point(trs,joint,child,direction,gain){
      if(joint<0||child<0||model.parents[joint]<0)return;
      const j=joint*16,k=child*16,p=model.parents[joint]*16;
      const dx=world[k+12]-world[j+12],dy=world[k+13]-world[j+13],dz=world[k+14]-world[j+14];
      const a=Math.hypot(dx,dy,dz)||1,b=Math.hypot(...direction)||1;
      const ax=dx/a,ay=dy/a,az=dz/a,bx=direction[0]/b,by=direction[1]/b,bz=direction[2]/b;
      let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
      const dot=clamp(ax*bx+ay*by+az*bz,-1,1);
      if(Math.hypot(x,y,z)<1e-5){if(dot>=0)return;[x,y,z]=Math.abs(ax)<.8?[0,az,-ay]:[-az,0,ax];}
      const nl=Math.hypot(x,y,z)||1;x/=nl;y/=nl;z/=nl;
      function component(i){return (world[p+i]*x+world[p+i+1]*y+world[p+i+2]*z)/(Math.hypot(world[p+i],world[p+i+1],world[p+i+2])||1);}
      const angular=Math.min(Math.PI-.08,Math.acos(dot))*gain*.5,s=Math.sin(angular),w=Math.cos(angular);
      const qx=component(0)*s,qy=component(4)*s,qz=component(8)*s;
      const off=joint*10+3,a0=trs[off],a1=trs[off+1],a2=trs[off+2],a3=trs[off+3];
      trs[off]=w*a0+qx*a3+qy*a2-qz*a1;
      trs[off+1]=w*a1-qx*a2+qy*a3+qz*a0;
      trs[off+2]=w*a2+qx*a1-qy*a0+qz*a3;
      trs[off+3]=w*a3-qx*a0-qy*a1-qz*a2;
    }
    return {
      bind:()=>solve(model.rest),
      hand(bank,left){
        const joint=left?lHand:rHand;
        if(joint<0)return false;
        const at=joint*16;
        bank[0]=world[at+12];bank[1]=world[at+13];bank[2]=world[at+14];
        return true;
      },
      advance(mode,dt,vel,reach,left){
        const baseMode=mode==="Swing"||mode==="Air"?"Idle":mode;
        const clip=model.clips.find(c=>c.name.endsWith("_"+baseMode))||model.clips[0];
        if(!clip)return solve(model.rest);
        if(clip!==active||lastModeId!==mode){
          const prior=active;last.set(state);active=clip;lastModeId=mode;switchAt=prior?0:1;
          phase=prior?.name.endsWith("_Idle")||mode==="Idle"||!prior?0:(phase/prior.end)*clip.end;
        }
        const ratio=baseMode==="Idle"?1:clamp(vel/(mode==="Walk"?16.5:27),.60,1.35);
        phase=(phase+dt*ratio)%clip.end;
        switchAt=Math.min(1,switchAt+dt/.18);
        target.set(model.rest);apply(target,0,clip,phase);
        if(mode==="Swing"&&reach){
          combine(target);point(target,left?lUpper:rUpper,left?lElbow:rElbow,reach,.94);
          combine(target);point(target,left?lElbow:rElbow,left?lHand:rHand,[reach[0]*.88,reach[1],reach[2]+.135],.84);
          combine(target);point(target,left?rUpper:lUpper,left?rElbow:lElbow,[left?-.38:.38,-.85,-.29],.62);
        }else if(mode==="Air"){
          combine(target);point(target,rUpper,rElbow,[-.20,-.60,.57],.56);
          combine(target);point(target,lUpper,lElbow,[.23,-.58,.51],.56);
        }
        if(switchAt===1)state.set(target);else{
          const t=switchAt*switchAt*(3-2*switchAt);
          for(let i=0;i<state.length;i+=10){
            lerp(state,i,last,i,target,i,3,t,false);
            lerp(state,i+3,last,i+3,target,i+3,4,t,true);
            lerp(state,i+7,last,i+7,target,i+7,3,t,false);
          }
        }
        return solve(state);
      }
    };
  }
  function skinMesh(m,j,out){
    for(let i=0,n=0,p=0;i<m.position.length;i+=3,n+=4,p+=6){
      const x=m.position[i],y=m.position[i+1],z=m.position[i+2],a=m.normal[i],b=m.normal[i+1],c=m.normal[i+2];
      let px=0,py=0,pz=0,nx=0,ny=0,nz=0;
      for(let k=n;k<n+4;k++){
        const w=m.weight[k];if(!w)continue;
        const o=m.joint[k]*16;
        px+=w*(j[o]*x+j[o+4]*y+j[o+8]*z+j[o+12]);
        py+=w*(j[o+1]*x+j[o+5]*y+j[o+9]*z+j[o+13]);
        pz+=w*(j[o+2]*x+j[o+6]*y+j[o+10]*z+j[o+14]);
        nx+=w*(j[o]*a+j[o+4]*b+j[o+8]*c);
        ny+=w*(j[o+1]*a+j[o+5]*b+j[o+9]*c);
        nz+=w*(j[o+2]*a+j[o+6]*b+j[o+10]*c);
      }
      out[p]=px;out[p+1]=py;out[p+2]=pz;out[p+3]=nx;out[p+4]=ny;out[p+5]=nz;
    }
    return out;
  }
  const vertex="precision highp float;\n"+
    "attribute vec3 aPosition,aNormal;attribute vec2 aUV;uniform mat4 uViewProjection;uniform vec2 uDir;uniform vec3 uRoot;\n"+
    "varying mediump vec3 vWorld,vNormal;varying mediump vec2 vUV;\n"+
    "vec3 orient(vec3 v){return vec3(v.z*uDir.x+v.x*uDir.y,v.y,v.z*uDir.y-v.x*uDir.x);}\n"+
    "void main(){vec3 world=uRoot+orient(aPosition)*5.;vWorld=world;vNormal=orient(aNormal);vUV=aUV;gl_Position=uViewProjection*vec4(world,1.);}";
  function frag(normal){
    return (normal?"#extension GL_OES_standard_derivatives : enable\n":"")+"precision mediump float;\n"+
      "varying mediump vec3 vWorld,vNormal;varying mediump vec2 vUV;uniform sampler2D uColor"+(normal?",uNormal":"")+";uniform vec3 uEye;uniform float uRough"+(normal?",uNormalAmount":"")+";\n"+
      "float spill(vec2 source){float m=max(0.,1.-distance(vWorld.xz,source)/122.);return m*m;}\n"+
      "void main(){vec4 tex=texture2D(uColor,vUV);if(tex.a<.045)discard;vec3 n=normalize(vNormal)*(gl_FrontFacing?1.:-1.);\n"+
      (normal?"vec3 p=dFdx(vWorld),q=dFdy(vWorld);vec2 u=dFdx(vUV),v=dFdy(vUV);vec3 A=cross(q,n),B=cross(n,p);vec3 T=A*u.x+B*v.x,S=A*u.y+B*v.y;float m=max(dot(T,T),dot(S,S));if(uNormalAmount>.01&&m>.000015){vec3 texN=texture2D(uNormal,vUV).xyz*2.-1.;texN.xy*=uNormalAmount;n=normalize(mat3(T*inversesqrt(m),S*inversesqrt(m),n)*texN);}\n":"")+
      "vec3 amb=vec3(.69,.75,.84)+spill(vec2(399.,346.))*vec3(.27,.09,.22)+spill(vec2(497.,356.))*vec3(.04,.22,.27)+spill(vec2(430.,214.))*vec3(.22,.12,.045);\n"+
      "vec3 l=normalize(vec3(-.54,.80,-.23)), view=normalize(uEye-vWorld);float lam=max(0.,dot(n,l));float shine=pow(max(0.,dot(n,normalize(l+view))),mix(36.,5.,uRough))*.035;\n"+
      "vec3 lit=tex.rgb*(amb+lam*.25)+shine;float haze=smoothstep(100.,510.,distance(uEye,vWorld));gl_FragColor=vec4(mix(lit,vec3(.145,.214,.233),haze*.94),tex.a);}";
  }
  function makeProgram(gl,normal){
    function make(type,code){
      const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const why=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(why);}
      return s;
    }
    const vs=make(gl.VERTEX_SHADER,vertex),fs=make(gl.FRAGMENT_SHADER,frag(normal));
    const p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);
    gl.bindAttribLocation(p,0,"aPosition");gl.bindAttribLocation(p,1,"aNormal");gl.bindAttribLocation(p,2,"aUV");
    gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const why=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(why);}
    return p;
  }
  function texture(gl,source){
    return new Promise((resolve,reject)=>{
      const object=URL.createObjectURL(new Blob([source.bytes],{type:source.mime})),im=new Image();
      im.onerror=()=>{URL.revokeObjectURL(object);reject(Error("Embedded courier texture did not decode"));};
      im.onload=()=>{
        const id=gl.createTexture();
        try{
          gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,id);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
          // glTF texture V=0 samples the top pixel; no WebGL image upload flip.
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
          gl.bindTexture(gl.TEXTURE_2D,null);resolve(id);
        }catch(e){gl.deleteTexture(id);reject(e);}
        finally{URL.revokeObjectURL(object);}
      };
      im.src=object;
    });
  }
  function create(gl){
    const source=globalThis.Midnight?.CourierGLB;
    if(!source)return null;
    const str=atob(source),bytes=new Uint8Array(str.length);
    for(let i=0;i<str.length;i++)bytes[i]=str.charCodeAt(i);
    const model=parse(bytes), motion=pose(model);
    let normal=!!gl.getExtension("OES_standard_derivatives"),prog;
    try{prog=makeProgram(gl,normal);}catch(e){if(!normal)throw e;normal=false;prog=makeProgram(gl,false);}
    const u=Object.fromEntries(["uViewProjection","uDir","uRoot","uEye","uColor","uNormal","uRough","uNormalAmount"].map(k=>[k,gl.getUniformLocation(prog,k)]));
    function buffer(target,data,usage){
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,usage);return b;
    }
    const meshes=model.meshes.map(m=>{
      const vertices=new Float32Array(m.position.length*2);
      return {m,vertices,pos:buffer(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW),
        uv:buffer(gl.ARRAY_BUFFER,m.uv,gl.STATIC_DRAW),index:buffer(gl.ELEMENT_ARRAY_BUFFER,m.idx,gl.STATIC_DRAW)};
    });
    const needed=new Set(meshes.flatMap(({m})=>normal&&m.normalTex>=0?[m.color,m.normalTex]:[m.color]));
    const textures=[];let ready=false,lastTime=null,lastMode=null;
    Promise.all([...needed].map(async i=>{textures[i]=await texture(gl,model.images[i]);}))
      .then(()=>{ready=true;})
      .catch(err=>{console.warn("Optional courier preview unavailable.",err);});
    const wrist=new Float32Array(3),reach=new Float32Array(3),hand={x:0,y:0,z:0};
    function draw(player,viewProjection,eye,time,swing=null){
      if(!ready||!player)return false;
      const speed=Math.abs(player.speed||0),a=player.angle||0,c=Math.cos(a),s=Math.sin(a);
      const mode=swing?.rope?"Swing":swing&&!swing.grounded?"Air":player.sprinting&&speed>16?"Sprint":speed>.8?"Walk":"Idle";
      if(!Number.isFinite(time))time=performance.now()/1000;
      const age=lastTime===null?0:time-lastTime;
      if(lastTime===null||age>=1/31||age<0||mode!==lastMode){
        let aim=null;
        if(mode==="Swing"){
          const anchor=swing.rope.anchor,dx=anchor.x-player.x,dz=anchor.z-player.y,dy=anchor.y-(Number(player.elevation)||0)-5.9;
          const d=Math.max(1,Math.hypot(dx,dy,dz));
          reach.set([(dx*s-dz*c)/d,Math.max(.52,dy/d),(dx*c+dz*s)/d]);
          aim=reach;
        }
        const j=motion.advance(mode,clamp(age,0,.07),speed,aim,swing?.rope?.side<0);lastTime=time;lastMode=mode;
        for(const g of meshes){
          skinMesh(g.m,j,g.vertices);
          gl.bindBuffer(gl.ARRAY_BUFFER,g.pos);gl.bufferSubData(gl.ARRAY_BUFFER,0,g.vertices);
        }
      }
      const lift=(Number(player.elevation)||0)+.014;
      player.webHand=null;
      if(mode==="Swing"&&motion.hand(wrist,swing?.rope?.side<0)){
        hand.x=player.x+(wrist[2]*c+wrist[0]*s)*5;
        hand.y=lift+wrist[1]*5;
        hand.z=player.y+(wrist[2]*s-wrist[0]*c)*5;
        player.webHand=hand;
      }
      gl.useProgram(prog);gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);gl.enableVertexAttribArray(2);
      gl.uniformMatrix4fv(u.uViewProjection,false,viewProjection);
      gl.uniform2f(u.uDir,Math.cos(player.angle||0),Math.sin(player.angle||0));
      gl.uniform3f(u.uRoot,player.x,lift,player.y);gl.uniform3f(u.uEye,eye[0],eye[1],eye[2]);
      gl.uniform1i(u.uColor,0);if(normal)gl.uniform1i(u.uNormal,1);
      for(const {m,pos,uv,index} of meshes){
        if(m.alpha){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);}
        gl.uniform1f(u.uRough,m.roughness);
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,textures[m.color]);
        if(normal){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,textures[m.normalTex>=0?m.normalTex:m.color]);gl.uniform1f(u.uNormalAmount,m.normalTex>=0?m.normalScale:0);}
        gl.bindBuffer(gl.ARRAY_BUFFER,pos);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
        gl.bindBuffer(gl.ARRAY_BUFFER,uv);gl.vertexAttribPointer(2,2,gl.FLOAT,false,8,0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.drawElements(gl.TRIANGLES,m.idx.length,gl.UNSIGNED_SHORT,0);
        if(m.alpha){gl.depthMask(true);gl.disable(gl.BLEND);}
      }
      gl.disableVertexAttribArray(0);gl.disableVertexAttribArray(1);gl.disableVertexAttribArray(2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
      if(normal){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);}
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);
      return true;
    }
    return {get ready(){return ready;},draw};
  }
  return {create,parse,pose,skinMesh};
});
