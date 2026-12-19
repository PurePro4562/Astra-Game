/* Local rigid glTF sedan viewer. No downloads, CDN, or generic glTF dependency. */
(function(root, factory) {
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  (root.Midnight||(root.Midnight={})).VehicleRender=api;
})(globalThis,function(){
  "use strict";
  const cap=(x,a,b)=>Math.max(a,Math.min(b,x)), pi=Math.PI, tau=2*pi;
  const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
  const types={5120:[Int8Array,"getInt8",1,127],5121:[Uint8Array,"getUint8",1,255],5122:[Int16Array,"getInt16",2,32767],5123:[Uint16Array,"getUint16",2,65535],5125:[Uint32Array,"getUint32",4,4294967295],5126:[Float32Array,"getFloat32",4,1]};
  const kind=/^wheel[_ .-]?(fl|fr|rl|rr)[_ .-]?(travel|steer|spin)(?:\.\d+)?$/i;
  const rootKind=/^(?:sedan[_ .-]?root|family[-_ ]sedan)(?:\.\d+)?$/i;
  const steerKind=/^(?:cabin[_ .-]?steering[_ .-]?roll|steering_wheel)(?:\.\d+)?$/i;
  function parse(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u=i=>v.getUint32(i,true);
    if(bytes.length<28||u(0)!==0x46546c67||u(4)!==2||u(8)!==bytes.length||u(16)!==0x4e4f534a)throw Error("Invalid local sedan GLB");
    const last=20+u(12),bin=last+8;
    if(bin>bytes.length||u(last+4)!==0x004e4942||bin+u(last)!==bytes.length)throw Error("Invalid sedan geometry buffer");
    const d=JSON.parse(new TextDecoder().decode(bytes.subarray(20,last)));
    // Unknown material-only extensions are a quality fallback, unknown mesh/buffer extensions are not.
    const accepts=new Set(["KHR_mesh_quantization","KHR_materials_ior","KHR_materials_transmission","KHR_materials_specular","KHR_materials_clearcoat","KHR_materials_emissive_strength"]);
    if(d.asset?.version!=="2.0"||d.buffers?.length!==1||d.buffers[0].uri||d.extensionsRequired?.some(e=>!accepts.has(e)))throw Error("Sedan requires unsupported external data or extensions");
    const views=d.bufferViews||[],reads=new Map();
    function view(i){
      const b=views[i],start=b?.byteOffset||0;
      if(!b||b.buffer!==0||(b.extensions&&Object.keys(b.extensions).length)||start<0||start+b.byteLength>d.buffers[0].byteLength||bin+start+b.byteLength>bytes.length)throw Error("Invalid sedan buffer bounds");
      return [bin+start,b.byteLength,b.byteStride];
    }
    function get(i){
      if(reads.has(i))return reads.get(i);
      const a=d.accessors[i],t=types[a?.componentType],n=widths[a?.type];
      if(!a||a.count<1||a.sparse||!t||!n)throw Error("Unsupported sedan accessor format");
      const [start,len,interleaved]=view(a.bufferView),off=a.byteOffset||0,stride=interleaved||n*t[2];
      if(off<0||stride<n*t[2]||off+(a.count-1)*stride+n*t[2]>len)throw Error("Invalid sedan accessor bounds");
      const out=new (a.normalized?Float32Array:t[0])(a.count*n);
      for(let k=0;k<a.count;k++)for(let j=0;j<n;j++){
        const q=v[t[1]](start+off+stride*k+j*t[2],true);
        out[k*n+j]=a.normalized?Math.max(-1,q/t[3]):q;
      }
      reads.set(i,out);return out;
    }
    const nodes=d.nodes||[], parents=new Int16Array(nodes.length).fill(-1), order=[], control=new Map(), seen=new Set();
    function walk(i){
      if(!nodes[i]||seen.has(i))throw Error("Invalid sedan node tree");
      seen.add(i);order.push(i);
      for(const c of nodes[i].children||[]){parents[c]=i;walk(c);}
    }
    for(const i of d.scenes[d.scene||0].nodes)walk(i);
    const parts=[], identifiers=[];
    for(const i of order){
      const node=nodes[i],match=node.name?.match(kind);
      if(match)control.set(i,[match[1].toUpperCase(),match[2].toLowerCase()]);
      else if(/^wheel_(FL|FR|RL|RR)$/i.test(node.name||""))control.set(i,[node.name.slice(-2).toUpperCase(),"spin"]);
      else if(/^steer_(FL|FR)$/i.test(node.name||""))control.set(i,[node.name.slice(-2).toUpperCase(),"steer"]);
      if(steerKind.test(node.name||""))control.set(i,["cabin","steer"]);
      if(node.mesh===undefined)continue;
      for(const p of d.meshes[node.mesh].primitives){
        if((p.mode!==undefined&&p.mode!==4)||p.targets?.length||p.extensions)throw Error("Unsupported sedan primitive");
        const a=p.attributes, pos=get(a.POSITION),normal=get(a.NORMAL),uv=a.TEXCOORD_0===undefined?null:get(a.TEXCOORD_0);
        if(pos.length!==normal.length||pos.length%3||(uv&&uv.length*3!==pos.length*2))throw Error("Invalid sedan geometry");
        let idx=p.indices===undefined?null:get(p.indices);
        if(idx instanceof Uint8Array)idx=new Uint16Array(idx);
        if(idx&&(!(idx instanceof Uint16Array||idx instanceof Uint32Array)||idx.length%3))throw Error("Invalid sedan indices");
        if(!idx&&pos.length%9)throw Error("Invalid sedan triangle count");
        const mat=d.materials?.[p.material]||{},pbr=mat.pbrMetallicRoughness||{};
        const src=ref=>{
          if(!ref)return -1;
          if(ref.texCoord>0)throw Error("Sedan needs unsupported UV channel");
          const t=d.textures[ref.index], image=t?.source;
          if(!d.images?.[image])throw Error("Sedan texture has no embedded PNG/JPEG fallback");
          return image;
        };
        const b=(pbr.baseColorFactor||[1,1,1,1]).slice(), transmission=mat.extensions?.KHR_materials_transmission?.transmissionFactor||0;
        if(transmission>.06)b[3]*=cap(1-transmission*.79,.16,1);
        const luminous=mat.emissiveFactor||[0,0,0], strength=mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1;
        parts.push({node:i,material:p.material??-1,pos,normal,uv,idx, base:b,rough:pbr.roughnessFactor??1,metal:pbr.metallicFactor??0,
          coat:mat.extensions?.KHR_materials_clearcoat?.clearcoatFactor??0,matName:mat.name||"",emit:luminous.map(x=>x*strength),alpha:transmission>.06?"BLEND":mat.alphaMode||"OPAQUE",cut:mat.alphaCutoff??.5,twoSided:!!mat.doubleSided,
          tex:src(pbr.baseColorTexture), glow:src(mat.emissiveTexture), normalTex:src(mat.normalTexture), ao:src(mat.occlusionTexture), normalScale:mat.normalTexture?.scale??1, aoScale:mat.occlusionTexture?.strength??1});
        identifiers.push(node.name||"unnamed");
      }
    }
    if(!parts.length)throw Error("Sedan export contains no renderable meshes");
    const images=(d.images||[]).map(img=>{
      if(img.uri||!["image/png","image/jpeg"].includes(img.mimeType))throw Error("Unsupported sedan texture container");
      const [o,n]=view(img.bufferView);return {mime:img.mimeType,bytes:bytes.subarray(o,o+n)};
    });
    const names=order.map(i=>nodes[i].name||"");
    return {nodes,parents,order,control,parts,images,names,identifiers,root:names.find(n=>rootKind.test(n))};
  }
  function transform(out,i,n){
    if(n.matrix){out.set(n.matrix,i);return;}
    const [x,y,z,w]=n.rotation||[0,0,0,1], [sx,sy,sz]=n.scale||[1,1,1], [tx,ty,tz]=n.translation||[0,0,0];
    const xx=x*x*2,yy=y*y*2,zz=z*z*2,xy=x*y*2,xz=x*z*2,yz=y*z*2,wx=w*x*2,wy=w*y*2,wz=w*z*2;
    out.set([(1-yy-zz)*sx,(xy+wz)*sx,(xz-wy)*sx,0,(xy-wz)*sy,(1-xx-zz)*sy,(yz+wx)*sy,0,(xz+wy)*sz,(yz-wx)*sz,(1-xx-yy)*sz,0,tx,ty,tz,1],i);
  }
  function mul(out,o,a,i,b,j){
    for(let c=0;c<16;c+=4){
      const x=b[j+c],y=b[j+c+1],z=b[j+c+2],w=b[j+c+3];
      for(let r=0;r<4;r++)out[o+c+r]=a[i+r]*x+a[i+r+4]*y+a[i+r+8]*z+a[i+r+12]*w;
    }
  }
  function normal(out,m){
    const a=m[0],b=m[4],c=m[8], d=m[1],e=m[5],f=m[9], g=m[2],h=m[6],i=m[10];
    out[0]=e*i-f*h;out[1]=c*h-b*i;out[2]=b*f-c*e;
    out[3]=f*g-d*i;out[4]=a*i-c*g;out[5]=c*d-a*f;
    out[6]=d*h-e*g;out[7]=b*g-a*h;out[8]=a*e-b*d;
    const inv=1/(a*out[0]+d*out[1]+g*out[2]||1);
    for(let r=0;r<9;r++)out[r]*=inv;
  }
  const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  function rig(model){
    const base=new Float32Array(model.nodes.length*16), world=base.slice(), anim=identity(), local=identity();
    model.nodes.forEach((n,i)=>transform(base,i*16,n));
    const pivots={};
    function update(angles,steer,travel){
      for(const i of model.order){
        const token=model.control.get(i), idx=i*16, parent=model.parents[i];
        let a=base,o=idx;
        if(token){
          const [wheel,mode]=token;
          let theta=0,k0=1,k1=2;
          if(mode==="spin")theta=angles?.[wheel]||0;
          else if(mode==="steer"){
            if(wheel==="cabin"){theta=(steer||0)*1.95;k0=2;k1=0;}
            else if(wheel[0]==="F"){theta=steer||0;k0=2;k1=0;}
          }
          if(theta){
            const c=Math.cos(theta),s=Math.sin(theta);
            anim[k0*4+k0]=c;anim[k1*4+k1]=c;anim[k0*4+k1]=s;anim[k1*4+k0]=-s;
            mul(local,0,base,idx,anim,0);
            anim[k0*4+k0]=anim[k1*4+k1]=1;anim[k0*4+k1]=anim[k1*4+k0]=0;
            a=local;o=0;
          }else if(mode==="travel"&&travel?.[wheel]){
            local.set(base.subarray(idx,idx+16));
            local[13]+=travel[wheel];a=local;o=0;
          }
        }
        if(parent<0)world.set(a.subarray(o,o+16),idx);
        else mul(world,idx,world,parent*16,a,o);
      }
      return world;
    }
    update();
    // Estimate actual tire rolling radii from wheel descendants in meters, and track width from calibrated pivots.
    for(const [i,[wheel,mode]] of model.control){
      if(mode!=="spin")continue;
      const q=i*16,center=[world[q+12],world[q+13],world[q+14]];
      let radius=0;
      for(const part of model.parts){
        let n=part.node;
        while(n>=0&&n!==i)n=model.parents[n];
        if(n!==i)continue;
        const o=part.node*16,m=world,p=part.pos;
        for(let j=0;j<p.length;j+=3){
          const y=m[o+1]*p[j]+m[o+5]*p[j+1]+m[o+9]*p[j+2]+m[o+13]-center[1];
          const z=m[o+2]*p[j]+m[o+6]*p[j+1]+m[o+10]*p[j+2]+m[o+14]-center[2];
          radius=Math.max(radius,Math.hypot(y,z));
        }
      }
      pivots[wheel]={x:center[0],radius:radius>=.23&&radius<=.60?radius:cap(center[1],.27,.46)};
    }
    const bbox={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    for(const part of model.parts){const o=part.node*16,p=part.pos;
      for(let i=0;i<p.length;i+=3)for(let k=0;k<3;k++){
        const x=world[o+k]*p[i]+world[o+k+4]*p[i+1]+world[o+k+8]*p[i+2]+world[o+k+12];
        bbox.min[k]=Math.min(bbox.min[k],x);bbox.max[k]=Math.max(bbox.max[k],x);
      }}
    return {update,pivots,bbox};
  }
  function batch(model,r){
    const start=r.update().slice(),groups=new Map(),opaque=[];
    function inverse(m){
      const inv=identity(), n=new Float32Array(9);normal(n,m);
      for(let i=0;i<3;i++)for(let j=0;j<3;j++)inv[i*4+j]=n[j*3+i];
      for(let i=0;i<3;i++)inv[12+i]=-(inv[i]*m[12]+inv[4+i]*m[13]+inv[8+i]*m[14]);
      return inv;
    }
    const index=new Map(),rest=identity();
    for(const p of model.parts){
      if(p.alpha==="BLEND"){opaque.push(p);continue;}
      let parent=p.node;
      while(parent>=0&&!model.control.has(parent))parent=model.parents[parent];
      const key=parent+":"+p.material;
      let chosen=groups.get(key);
      if(!chosen){chosen=[];groups.set(key,chosen);}
      let bind=rest;
      if(parent>=0){
        if(!index.has(parent))index.set(parent,inverse(start.subarray(parent*16,parent*16+16)));
        bind=index.get(parent);
      }
      const local=new Float32Array(16);
      mul(local,0,bind,0,start,p.node*16);
      chosen.push([p,local,parent]);
    }
    for(const group of groups.values()){
      const [example,,parent]=group[0], numV=group.reduce((n,[p])=>n+p.pos.length/3,0), numI=group.reduce((n,[p])=>n+(p.idx?.length??p.pos.length/3),0);
      const pos=new Float32Array(numV*3),norm=new Float32Array(numV*3),uv=new Float32Array(numV*2),idx=new (numV>65535?Uint32Array:Uint16Array)(numI);
      let base=0,next=0;
      for(const [p,m] of group){
        const n=new Float32Array(9);normal(n,m);
        for(let i=0,k=base*3,j=base*2;i<p.pos.length;i+=3,k+=3,j+=2){
          const a=p.pos[i],b=p.pos[i+1],c=p.pos[i+2],x=p.normal[i],y=p.normal[i+1],z=p.normal[i+2];
          for(let l=0;l<3;l++){
            pos[k+l]=m[l]*a+m[4+l]*b+m[8+l]*c+m[12+l];
            norm[k+l]=n[l]*x+n[3+l]*y+n[6+l]*z;
          }
          if(p.uv){uv[j]=p.uv[i/3*2];uv[j+1]=p.uv[i/3*2+1];}
        }
        if(p.idx)for(const v of p.idx)idx[next++]=base+v;
        else for(let i=0;i<p.pos.length/3;i++)idx[next++]=base+i;
        base+=p.pos.length/3;
      }
      opaque.push({...example,node:parent,pos,normal:norm,uv,idx});
    }
    return opaque;
  }
  function wheelFrame(car,previous,distance,pivots){
    const f=previous||{angles:{},last:null};
    const x=car.x,y=car.y,heading=car.angle||0, speed=car.speed||0;
    const good=Number.isFinite(distance);
    const last=f.last,dx=last?x-last.x:0,dy=last?y-last.y:0,step=Math.hypot(dx,dy);
    const headingDelta=last?Math.atan2(Math.sin(heading-last.heading),Math.cos(heading-last.heading)):0;
    if(last&&step<7&&Math.abs(headingDelta)<.35){
      const m=good&&last.distance!==null?distance-last.distance:step;
      const signed=(dx*Math.cos(heading)+dy*Math.sin(heading)<-1e-4?-1:speed<-.1?-1:1)*Math.max(0,Math.min(m,7));
      if(m>1e-6){
        for(const [k,p] of Object.entries(pivots))f.angles[k]=((f.angles[k]||0)+(signed+headingDelta*p.x*5)/Math.max(.1,p.radius*5))%tau;
      }
    }
    f.last={x,y,heading,distance:good?distance:null};
    return f;
  }
  const vertex="precision highp float;\n"+
    "attribute vec3 aPosition,aNormal;attribute vec2 aUV;uniform mat4 uVP,uPart;uniform mat3 uNormal;uniform vec2 uDir;uniform vec3 uRoot;\n"+
    "varying mediump vec3 vWorld,vNorm;varying mediump vec2 vUV;\n"+
    "vec3 orient(vec3 p){return vec3(p.z*uDir.x+p.x*uDir.y,p.y,p.z*uDir.y-p.x*uDir.x);}\n"+
    "void main(){vec3 q=(uPart*vec4(aPosition,1.)).xyz;vec3 W=uRoot+orient(q)*5.;vWorld=W;vNorm=orient(uNormal*aNormal);vUV=aUV;gl_Position=uVP*vec4(W,1.);}";
  const fragment=derivatives=>(derivatives?"#extension GL_OES_standard_derivatives : enable\n":"")+"precision mediump float;\n"+
    "varying mediump vec3 vWorld,vNorm;varying mediump vec2 vUV;uniform vec4 uBase;uniform vec3 uEye,uEmit;uniform vec4 uSurface;uniform vec3 uMaps;uniform vec2 uTextureDetail;uniform sampler2D uColor,uGlow,uAO"+(derivatives?",uTireNormal":"")+";\n"+
    "float spill(vec2 c){float a=max(0.,1.-distance(vWorld.xz,c)/135.);return a*a;}\n"+
    "void main(){vec4 c=uBase;if(uMaps.x>.5)c*=texture2D(uColor,vUV);if(c.a<uMaps.z)discard;\n"+
    "vec3 n=normalize(vNorm)*(gl_FrontFacing?1.:-1.),V=normalize(uEye-vWorld),L=normalize(vec3(-.61,.64,-.43));\n"+
    ""+(derivatives?"if(uTextureDetail.x>.001){vec3 p=dFdx(vWorld),q=dFdy(vWorld);vec2 u=dFdx(vUV),v=dFdy(vUV);vec3 A=cross(q,n),B=cross(n,p);vec3 T=A*u.x+B*v.x,S=A*u.y+B*v.y;float m=max(dot(T,T),dot(S,S));if(m>.000015){vec3 N=texture2D(uTireNormal,vUV).xyz*2.-1.;N.xy*=uTextureDetail.x;n=normalize(mat3(T*inversesqrt(m),S*inversesqrt(m),n)*N);}}\n":"")+"vec3 R=reflect(-V,n);float rough=uSurface.x,metal=uSurface.y,coat=uSurface.z;\n"+
    "vec3 env=vec3(.28,.32,.40)+spill(vec2(399.,346.))*vec3(.25,.066,.20)+spill(vec2(497.,356.))*vec3(.025,.18,.23)+spill(vec2(430.,214.))*vec3(.20,.10,.055);\n"+
    "float edge=pow(1.-clamp(dot(n,V),0.,1.),3.),sky=pow(max(.0,R.y),.6),band=pow(clamp(1.-abs(R.y),0.,1.),4.);\n"+
    "vec3 spec=env*(.12+edge*.55+metal*.21+coat*.17)*(sky*.8+band*.55)*mix(1.,.21,rough);\n"+
    "float ao=1.;if(uTextureDetail.y>.001)ao=mix(1.,texture2D(uAO,vUV).r,uTextureDetail.y);vec3 body=c.rgb*(vec3(.70,.75,.84)+max(.0,dot(n,L))*.29+env*.28)*ao;\n"+
    "vec3 glow=uEmit;if(uMaps.y>.5)glow*=texture2D(uGlow,vUV).rgb;\n"+
    "float fog=smoothstep(100.,510.,distance(uEye,vWorld));gl_FragColor=vec4(mix(body+spec+glow,vec3(.145,.214,.233),fog*.94),c.a);}";
  function program(gl,derivatives){
    const p=gl.createProgram(), compiled=[];
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment(derivatives)]]){
      const sh=gl.createShader(type);compiled.push(sh);gl.shaderSource(sh,code);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p,sh);
    }
    gl.bindAttribLocation(p,0,"aPosition");gl.bindAttribLocation(p,1,"aNormal");gl.bindAttribLocation(p,2,"aUV");
    gl.linkProgram(p);compiled.forEach(s=>gl.deleteShader(s));
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  function texture(gl,source){
    return new Promise((ok,bad)=>{
      const url=URL.createObjectURL(new Blob([source.bytes],{type:source.mime})), img=new Image();
      img.onerror=()=>{URL.revokeObjectURL(url);bad(Error("Sedan texture failed to decode"));};
      img.onload=()=>{
        try{
          const pot=n=>(n&(n-1))===0;
          const tex=gl.createTexture(),mip=pot(img.width)&&pot(img.height);
          gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          if(mip)gl.generateMipmap(gl.TEXTURE_2D);gl.bindTexture(gl.TEXTURE_2D,null);ok(tex);
        }catch(e){bad(e);}finally{URL.revokeObjectURL(url);}
      };
      img.src=url;
    });
  }
  function create(gl){
    const source=globalThis.Midnight?.SedanGLB;
    if(!source)return null;
    const raw=atob(source),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const m=parse(bytes),r=rig(m), scale=5, physical=r.bbox;
    let derivatives=!!gl.getExtension("OES_standard_derivatives"),p;
    try{p=program(gl,derivatives);}catch(e){if(!derivatives)throw e;derivatives=false;p=program(gl,false);}
    if(!(physical.max[2]-physical.min[2]>3.8&&physical.max[2]-physical.min[2]<5.8))throw Error("Sedan width/length or axis does not match the runtime");
    const u=Object.fromEntries(["uVP","uPart","uNormal","uDir","uRoot","uBase","uEmit","uEye","uSurface","uMaps","uColor","uGlow","uAO","uTireNormal","uTextureDetail"].map(k=>[k,gl.getUniformLocation(p,k)]));
    function staticBuffer(target,data){
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b;
    }
    const parts=batch(m,r).map(x=>{
      const vertex=new Float32Array(x.pos.length/3*8);
      for(let i=0,j=0,k=0;i<x.pos.length;i+=3,j+=8,k+=2){
        vertex[j]=x.pos[i];vertex[j+1]=x.pos[i+1];vertex[j+2]=x.pos[i+2];
        vertex[j+3]=x.normal[i];vertex[j+4]=x.normal[i+1];vertex[j+5]=x.normal[i+2];
        if(x.uv){vertex[j+6]=x.uv[k];vertex[j+7]=x.uv[k+1];}
      }
      let type=gl.UNSIGNED_SHORT;
      if(x.idx instanceof Uint32Array){if(!gl.getExtension("OES_element_index_uint"))throw Error("Large sedan indices unsupported");type=gl.UNSIGNED_INT;}
      return {x,type,vert:staticBuffer(gl.ARRAY_BUFFER,vertex),inds:x.idx?staticBuffer(gl.ELEMENT_ARRAY_BUFFER,x.idx):null,matrix:new Float32Array(16),normal:new Float32Array(9),depth:0};
    });
    const t=[], needed=new Set(parts.flatMap(g=>[g.x.tex,g.x.glow,g.x.ao,derivatives?g.x.normalTex:-1]).filter(i=>i>=0)), all=parts.filter(g=>g.x.alpha!=="BLEND"),glass=parts.filter(g=>g.x.alpha==="BLEND");
    const bank=new WeakMap(), rest=identity();
    let ready=needed.size===0;
    Promise.all([...needed].map(async j=>{t[j]=await texture(gl,m.images[j]);})).then(()=>{ready=true;}).catch(e=>{console.warn("Optional sedan texture unavailable.",e);});
    function draw(car,vp,eye,_time,_active,distance){
      if(!ready||!car)return false;
      const f=wheelFrame(car,bank.get(car),distance,r.pivots);
      bank.set(car,f);
      const steer=-cap(car.steer||0,-1,1)*(.57-.21*cap(Math.abs(car.speed||0)/118,0,1));
      const world=r.update(f.angles,steer),a=car.angle||0,c=Math.cos(a),s=Math.sin(a);
      gl.useProgram(p);gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);gl.enableVertexAttribArray(2);
      gl.uniformMatrix4fv(u.uVP,false,vp);gl.uniform2f(u.uDir,c,s);gl.uniform3f(u.uRoot,car.x,-physical.min[1]*5+.012,car.y);
      gl.uniform3f(u.uEye,eye[0],eye[1],eye[2]);gl.uniform1i(u.uColor,0);gl.uniform1i(u.uGlow,1);gl.uniform1i(u.uAO,2);if(derivatives)gl.uniform1i(u.uTireNormal,3);
      const upload=g=>{
        const {x,vert,inds}=g,o=x.node*16;
        if(o<0)g.matrix.set(rest);else for(let k=0;k<16;k++)g.matrix[k]=world[o+k];
        normal(g.normal,g.matrix);
        gl.uniformMatrix4fv(u.uPart,false,g.matrix);gl.uniformMatrix3fv(u.uNormal,false,g.normal);
        gl.uniform4fv(u.uBase,x.base);gl.uniform3fv(u.uEmit,x.emit);gl.uniform4f(u.uSurface,x.rough,x.metal,x.coat,0.);
        gl.uniform3f(u.uMaps,x.tex>=0?1:0,x.glow>=0?1:0,x.alpha==="MASK"?x.cut:.02);
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t[x.tex]||null);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,t[x.glow]||null);
        gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,t[x.ao]||null);
        if(derivatives){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,t[x.normalTex]||null);}
        gl.uniform2f(u.uTextureDetail,x.normalTex>=0&&derivatives?x.normalScale:0,x.ao>=0?x.aoScale:0);
        if(x.twoSided)gl.disable(gl.CULL_FACE);else gl.enable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER,vert);
        gl.vertexAttribPointer(0,3,gl.FLOAT,false,32,0);gl.vertexAttribPointer(1,3,gl.FLOAT,false,32,12);gl.vertexAttribPointer(2,2,gl.FLOAT,false,32,24);
        if(inds){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,inds);gl.drawElements(gl.TRIANGLES,x.idx.length,g.type,0);}
        else gl.drawArrays(gl.TRIANGLES,0,x.pos.length/3);
      };
      for(const g of all)upload(g);
      if(glass.length){
        for(const g of glass){
          const j=g.x.node*16,x=world[j+12],y=world[j+13],z=world[j+14];
          g.depth=(car.x+(z*c+x*s)*scale-eye[0])**2+(y*scale-eye[1])**2+(car.y+(z*s-x*c)*scale-eye[2])**2;
        }
        glass.sort((g,h)=>h.depth-g.depth);
        gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        for(const g of glass)upload(g);
        gl.depthMask(true);gl.disable(gl.BLEND);
      }
      gl.disable(gl.CULL_FACE);
      gl.disableVertexAttribArray(0);gl.disableVertexAttribArray(1);gl.disableVertexAttribArray(2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
      if(derivatives){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,null);}
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);
      return true;
    }
    return {get ready(){return ready;},draw, stats:{parts:parts.length,rawParts:m.parts.length,pivots:r.pivots,bounds:r.bbox}};
  }
  return {create,parse,rig,batch,wheelFrame};
});
