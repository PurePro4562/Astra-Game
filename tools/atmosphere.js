// Bundle as a classic script so file:// launches work offline.
// esbuild tools/atmosphere.js --bundle --minify --outfile=atmosphere3d.js
import * as T from "three";
import {skyMap} from './haven.js';
import {midtown} from "./midtown.js";
const api=globalThis.Midnight ||= {};
const noise=`
float hash(vec2 q){
 vec3 p=fract(q.xyx*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
float noise(vec2 p){
 vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
}`;
const vertexShader=`
varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const sky=`
uniform sampler2D panorama;uniform float skyReady;
varying vec2 v;
uniform mat3 rotation;
uniform vec2 lens;
uniform float clock;
${noise}
void main(){
 vec3 r=normalize(rotation*vec3((v*2.-1.)*lens,-1.));
 if(skyReady>.5){
   vec2 uv=vec2(fract(.56+atan(r.x,-r.z)*.159155),.5+asin(clamp(r.y,-1.,1.))*.31831);
   vec3 photo=texture2D(panorama,uv).rgb;
   vec3 dusk=pow(photo,vec3(1.31,1.13,1.03))*vec3(.29,.48,.76);
   dusk+=vec3(.045,.113,.18)*exp(-abs(r.y)*3.);
   gl_FragColor=vec4(dusk,1.);return;
 }
 vec3 moon=normalize(vec3(.31,.295,-1.));
 float elev=max(0.,r.y),d=length(r-moon);
 float west=pow(max(dot(normalize(r.xz),normalize(vec2(-.63,-1.))),0.),5.);
 vec3 horizon=mix(vec3(.32,.418,.55),vec3(.99,.536,.365),west);
 vec3 col=mix(horizon,vec3(.032,.068,.155),1.-exp(-4.4*elev));
 vec2 p=r.xz/(.105+elev)*vec2(1.7,2.45)+vec2(clock*.008,0.);
 float cloud=0.,a=.55;
 for(int i=0;i<5;i++){cloud+=a*noise(p);p=mat2(1.79,1.11,-1.11,1.79)*p+14.;a*=.48;}
 float cover=smoothstep(.31,.83,cloud)*smoothstep(.005,.18,elev);
 col=mix(col,col*.31+vec3(.039,.058,.094),cover);
 col+=vec3(.54,.69,1.)*(.25*exp(-6.*d)+.42*exp(-37.*d))*(1.-cover*.86);
 col=mix(col,vec3(1.,.957,.816),(1.-smoothstep(.0185,.021,d))*(1.-cover*.78));
 gl_FragColor=vec4(col,1.);
}`;
function skyline(){
 const mat=new T.ShaderMaterial({
 vertexShader:`varying vec3 w,n;varying vec2 cell;varying float id;
 void main(){
   vec4 p=instanceMatrix*vec4(position,1.);
   cell=uv*vec2(abs(normal.x)>.5?instanceMatrix[2].z:instanceMatrix[0].x,instanceMatrix[1].y);
   w=p.xyz;n=normal;id=instanceMatrix[3].x;
   gl_Position=projectionMatrix*modelViewMatrix*p;
 }`,
 fragmentShader:`varying vec3 w,n;varying vec2 cell;varying float id;
 ${noise}
 void main(){
   vec2 q=cell/vec2(7.,10.);vec2 f=fract(q);
   float lit=hash(floor(q)+id);
   float strip=step(.42,hash(vec2(id,floor(q.y))));
   float panes=step(.21,f.x)*step(.23,f.y)*step(f.y,.76)*step(.88-.13*strip,lit);
   float dist=length(w.xz);
   vec3 col=vec3(.045,.068,.112)+.025*n.x+hash(vec2(id))*.043;
   col+=panes*mix(vec3(.27,.42,.57),vec3(.91,.54,.25),hash(vec2(id,floor(q.y))));
   float haze=clamp((dist-480.)*.00067+.135+.28*exp(-max(w.y,0.)*.006),0.,.87);
   gl_FragColor=vec4(mix(col,vec3(.136,.235,.395),haze),1.);
 }`});
 let seed=8517;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const boxes=new T.InstancedMesh(new T.BoxGeometry(),mat,720);
 const m=new T.Matrix4();let count=0;
 function box(x,y,z,w,h,d){boxes.setMatrixAt(count++,m.makeScale(w,h,d).setPosition(x,y,z));}
 for(let i=0;i<210;i++){
   const a=i*2.39996,r=565+rand()*650,x=r*Math.sin(a),z=r*Math.cos(a);
   const w=40+rand()*56,h=60+Math.pow(rand(),2)*265,d=44+rand()*46;
   box(x,h*.5-20,z,w,h,d);
   if(rand()<.63)box(x,h-10,z,w*.68,20,d*.71);
   if(h>239)box(x,h+12,z,2.7,50,2.7);
 }
 boxes.count=count;return boxes;
}
const glow=`
varying vec2 v;
uniform sampler2D picture;uniform vec2 pixel;
void main(){
 vec3 sum=vec3(0.);
 for(int i=0;i<4;i++){
   vec2 dv=vec2(float(i%2),float(i/2))*2.-1.;
   vec3 c=texture2D(picture,v+dv*pixel).rgb;
   sum+=c*smoothstep(.48,.99,max(c.r,max(c.g,c.b)));
 }
 gl_FragColor=vec4(sum*.25,1.);
}`;
const finish=`
varying vec2 v;
uniform sampler2D picture,depthMap,lights;
uniform vec2 pixel,lens;
uniform mat3 rotation;
uniform vec3 eye;
uniform float clock;
${noise}
float linearZ(vec2 uv){return .65/(1.-texture2D(depthMap,uv).r*(1.-.65/760.));}
// Integrate a soft column of illuminated mist up to the first visible surface.
vec3 spill(vec3 ray,float reach,vec3 source,vec3 light){
 vec3 delta=source-eye;
 float along=dot(delta,ray);
 vec3 lateral=delta-ray*along;
 float visibility=smoothstep(-38.,38.,along)*smoothstep(-26.,45.,reach-along);
 return light*visibility*exp(-dot(lateral,lateral)*.00046);
}
vec3 sheen(vec3 p,vec3 origin,vec3 tint){
 vec3 q=p-origin;
 return tint*exp(-dot(q.xz,q.xz)*.00072-abs(q.y)*.037);
}
void main(){
 vec3 c=texture2D(picture,v).rgb;
 float z=linearZ(v);
 vec3 ray=rotation*vec3((v*2.-1.)*lens,-1.);
 vec3 p=eye+ray*z;
 if(z<752.){
   float range=length(ray)*z;
   vec3 norm=normalize(cross(dFdx(p),dFdy(p))+vec3(.000001));
   float diffuse=.78+.33*max(dot(norm,normalize(vec3(-.6,.74,.35))),0.);
   float ao=0.;
   for(int i=0;i<8;i++){
     float a=float(i)*2.4;
     vec2 off=vec2(cos(a),sin(a))*pixel*clamp(380./z,2.,14.)*(.43+float(i)*.113);
     float dz=z-linearZ(v+off);
     ao+=smoothstep(.19,1.7,dz)*(1.-smoothstep(2.,13.,dz));
   }
   float mask=1.-smoothstep(.44,.91,max(c.r,max(c.g,c.b)));
   vec3 local=sheen(p,vec3(379.,21.,362.),vec3(1.,.19,.1))+
              sheen(p,vec3(538.,19.,392.),vec3(.18,.39,1.))+
              sheen(p,vec3(486.,29.,274.),vec3(.18,.53,1.))+
              sheen(p,vec3(377.,18.,524.),vec3(.14,.33,1.));
   c*=mix(vec3(1.),vec3(diffuse*(1.-.054*ao))+local*.85,mask);
   c+=local*.058*mask;
   float fog=(1.-exp(-range*.0016))*exp(-max(0.,p.y)*.0032);
   c=mix(c,vec3(.173,.292,.505),fog*.74);
 }
 vec3 dir=normalize(ray);
 float depth=length(ray)*z;
 c+=spill(dir,depth,vec3(391.,51.,374.),vec3(.135,.021,.012))
   +spill(dir,depth,vec3(392.,48.,543.),vec3(.021,.056,.157))
   +spill(dir,depth,vec3(484.,47.,273.),vec3(.026,.064,.155))
   +spill(dir,depth,vec3(522.,52.,374.),vec3(.015,.051,.135))
   +spill(dir,depth,vec3(378.,38.,210.),vec3(.107,.034,.018));
 vec3 halo=vec3(0.);
 for(int i=0;i<12;i++){
   float a=float(i)*2.4;
   vec2 t=pixel*vec2(cos(a),sin(a));
   halo+=texture2D(lights,v+t*(3.+float(i)*.7)).rgb;
   halo+=texture2D(lights,v+t*(14.+float(i)*2.9)).rgb*.48;
 }
 c+=halo*.048;
 c=max(vec3(0.),c-vec3(.028,.022,.014))*vec3(1.16,1.106,1.08);
 c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.13);
 c=c/(.94+.19*c*c);
 c*=1.03-.39*dot(v-.5,v-.5);
 c+=(hash(gl_FragCoord.xy+floor(clock*17.))-.5)*.009;
 gl_FragColor=vec4(c,1.);
}`;
api.Atmosphere=(canvas,gl,world)=>{
 const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:false});
 const camera=new T.PerspectiveCamera(53,1,.65,1600),screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const target=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
 const bright=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
 const uniforms={clock:{value:0},eye:{value:new T.Vector3()},pixel:{value:new T.Vector2()},rotation:{value:new T.Matrix3()},lens:{value:new T.Vector2()},
   picture:{value:target.texture},lights:{value:bright.texture},depthMap:{value:target.depthTexture}};
 uniforms.panorama={value:null};uniforms.skyReady={value:0};
 if(location.protocol!=='file:')skyMap().then(map=>{uniforms.panorama.value=map;uniforms.skyReady.value=1;}).catch(console.warn);
 const plane=new T.PlaneGeometry(2,2);
 function quad(fragmentShader){
   const o=new T.Mesh(plane,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false}));
   o.frustumCulled=false;return o;
 }
 const clouds=quad(sky),bloom=quad(glow),post=quad(finish),towers=skyline();
 const scene=new T.Scene();clouds.renderOrder=-1;scene.add(clouds,towers);
 const district=midtown(renderer,noise,world);
 function raw(){
   gl.bindVertexArray(null);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);
   gl.activeTexture(gl.TEXTURE0);gl.clearColor(0,0,0,0);
 }
 raw();
 return {
   get city(){return district.ready;},
   get streamCoverage(){return district.streamCoverage;},
   get streamedArt(){return district.streamedArt;},
   get streamRoadCoverage(){return district.streamRoadCoverage;},
   get streamedRoads(){return district.streamedRoads;},
   begin(c,time,w,h){
     renderer.resetState();
     if(target.width!==w||target.height!==h){
       renderer.setSize(w,h,false);target.setSize(w,h);
       bright.setSize(Math.ceil(w/4),Math.ceil(h/4));
       uniforms.pixel.value.set(1/w,1/h);
     }
     camera.fov=c.fov*180/Math.PI;camera.aspect=w/h;camera.updateProjectionMatrix();
     camera.position.set(0,c.y,0);camera.lookAt(c.tx-c.x,c.ty,c.tz-c.z);camera.updateMatrixWorld();
     uniforms.eye.value.set(c.x,c.y,c.z);uniforms.rotation.value.setFromMatrix4(camera.matrixWorld);
     uniforms.clock.value=time;uniforms.lens.value.set(w/h,1).multiplyScalar(Math.tan(c.fov*.5));
     renderer.setRenderTarget(target);renderer.render(scene,camera);
     // Existing WebGL draws use a different far plane. Keep only the distant color.
     renderer.clearDepth();
     if(district.ready)district.draw(c,target);
     raw();
   },
   end(){
     renderer.resetState();
     renderer.setRenderTarget(bright);renderer.render(bloom,screen);
     renderer.setRenderTarget(null);renderer.render(post,screen);
     renderer.resetState();raw();
   }
 };
};
