import {dressDistrict} from './haven.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'meshoptimizer/decoder';

export function midtown(renderer,noise){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.65,760),mirror=camera.clone();
 const pool=new T.WebGLRenderTarget(640,360);
 const size=new T.Vector2(),streetLights=new T.Group();
 scene.add(streetLights,new T.HemisphereLight(0xc3d8ff,0x927882,1.62));
 const sun=new T.DirectionalLight(0xffddbc,1.22);sun.position.set(-.6,1,-.37);scene.add(sun);
 for(const [x,y,z,color] of [[387,42,368,0xff5035],[507,40,379,0xffb146],[466,38,291,0x547cff],[385,32,521,0xff4130],[464,44,628,0xff7151]]){
   const light=new T.PointLight(color,2650,133,2);light.position.set(x,y,z);streetLights.add(light);
 }
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 let road=null,ready=false,assets;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 sun.castShadow=true;sun.target.position.set(450,0,390);scene.add(sun.target);
 sun.position.set(-290,716,-100);sun.shadow.mapSize.set(2048,2048);
 Object.assign(sun.shadow.camera,{left:-650,right:650,top:650,bottom:-650,near:10,far:2200});
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.21;sun.shadow.bias=-.00014;
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
 const edit=new Set();
 function dress(o){
   if(!o.isMesh)return;
   const m=o.material;
   const wet=m.name.includes('Seventh');
   if(wet)road=o;
   if(edit.has(m))return;
   edit.add(m);
   if(m.map)m.map.anisotropy=4;
   if(m.normalMap)m.normalMap.anisotropy=4;
   if(m.name.includes('Window'))m.emissiveIntensity*=.58;
   const pane=/Low-E|Window/.test(m.name);
   const metal=/steel|Galvanized|bronze/.test(m.name);
   m.customProgramCacheKey=()=>wet?'wet':pane?'pane':metal?'metal':'lit';
   m.onBeforeCompile=shader=>{
     shader.uniforms.panorama={value:assets.sky};
     shader.uniforms.glassCity={value:assets.glass};
     shader.uniforms.paintMask={value:assets.paint};
     shader.uniforms.reflected={value:pool.texture};
     shader.uniforms.screenSize={value:size};
     shader.vertexShader='varying vec3 cityPos;\n'+shader.vertexShader.replace('#include <project_vertex>',
       '#include <project_vertex>\n cityPos=(modelMatrix*vec4(transformed,1.)).xyz;');
     shader.fragmentShader='varying vec3 cityPos;\nuniform sampler2D panorama,glassCity,paintMask,reflected;uniform vec2 screenSize;\n'+noise+'\n'+shader.fragmentShader.replace('#include <map_fragment>',`
       #include <map_fragment>
       ${wet?`
         vec3 lines=texture2D(paintMask,vec2(cityPos.x/920.,1.-cityPos.z/785.)).rgb;
         float chip=noise(cityPos.xz*2.7)*.42+noise(cityPos.xz*.66)*.58;
         float fade=smoothstep(.22,.59,chip-.12*lines.b)*smoothstep(.012,.135,diffuseColor.g);
         vec3 pigment=mix(vec3(.68,.65,.55),vec3(.79,.42,.038),lines.r);
         diffuseColor.rgb=mix(diffuseColor.rgb,pigment,fade*max(lines.r,lines.g));
       `:`
         float stain=noise(vec2((cityPos.x+cityPos.z)*.49,cityPos.y*.029));
         diffuseColor.rgb*=.79+.31*stain-.23*exp(-abs(cityPos.y)*.08);
       `}
     `).replace('#include <opaque_fragment>',`
       vec2 streetXY=cityPos.xz;
       vec3 viewRay=normalize(cameraPosition-cityPos);
       float streetFade=exp(-abs(cityPos.y)*.074);
       float lamps=exp(-pow(abs(abs(streetXY.x-414.)-30.)*.048,2.)-pow(abs(mod(streetXY.y-120.+41.,83.)-41.)*.049,2.));
       outgoingLight+=diffuseColor.rgb*streetFade*lamps*vec3(1.3,.69,.24);
       outgoingLight=1.055*pow(max(outgoingLight,vec3(0.)),vec3(.45455))-.055;
       outgoingLight=max(vec3(.015),outgoingLight);
       ${pane||metal?`
         vec3 N=inverseTransformDirection(normal,viewMatrix);
         vec3 dir=reflect(-viewRay,N);
         vec2 st=vec2(fract(.56+atan(dir.x,-dir.z)*.159155),.5+asin(clamp(dir.y,-1.,1.))*.31831);
         vec3 sky=texture2D(panorama,st).rgb*vec3(.61,.71,.93);
         vec3 city=texture2D(glassCity,vec2(st.x,.47+dir.y*.28)).rgb;
         vec3 reflectedCity=mix(city,sky,smoothstep(.01,.37,dir.y));
         float f=pow(1.-abs(dot(N,viewRay)),3.);
         outgoingLight+=reflectedCity*(.22+.51*f)*${pane?'1.0':'.43'};
       `:''}
       ${wet?`
         vec2 suv=gl_FragCoord.xy/screenSize;
         vec2 p=streetXY*vec2(.067,.118);
         float wetness=noise(p)+.30*noise(p*2.79)+.13*noise(p*7.4);
         float water=smoothstep(.73,.84,wetness);
         float fresnel=pow(1.-clamp(abs(viewRay.y),0.,1.),2.);
         vec2 bend=vec2(noise(p*6.),noise(p*9.3))-.5;
         vec2 q=vec2(1.-suv.x,suv.y)+bend*mix(.019,.002,water)+normal.xy*.002;
         vec2 offset=vec2(.003,.018)*(1.-water*.94);
         vec3 refl=texture2D(reflected,q).rgb*.36;
         refl+=(texture2D(reflected,q+offset).rgb+texture2D(reflected,q-offset).rgb+
             texture2D(reflected,q+offset*2.).rgb+texture2D(reflected,q-offset*2.).rgb)*.16;
         refl+=vec3(.057,.085,.13);
         outgoingLight*=.77-.29*water;
         outgoingLight+=refl*(.14+.65*water)*(.29+.71*fresnel);
         outgoingLight+=vec3(.44,.25,.086)*lamps*(.1+.39*water);
       ` : ''}
       #include <opaque_fragment>`);
   };
 }
 if(location.protocol!=='file:'){
   Promise.all(['Buildings.glb','Streets.glb'].map(name=>loader.loadAsync(name))).then(async items=>{
     assets=await dressDistrict(items);
     for(const {scene:group} of items){
       group.scale.setScalar(5);group.position.set(414,0,462);
       group.traverse(dress);scene.add(group);
     }
     if(!road)throw Error('Missing asphalt mesh');
     ready=true;
   }).catch(e=>console.warn('Keeping streamed city',e));
 }
 return {
   get ready(){return ready;},
   draw(c,target){
     const w=target.width,h=target.height;
     size.set(w,h);
     for(const cam of [camera,mirror]){
       const sign=cam===camera?1:-1;
       cam.position.set(c.x,c.y*sign,c.z);
       cam.up.set(0,sign,0);cam.lookAt(c.tx,c.ty*sign,c.tz);
       cam.aspect=w/h;cam.fov=c.fov*180/Math.PI;cam.updateProjectionMatrix();
     }
     pool.setSize(Math.ceil(w*.5),Math.ceil(h*.5));
     renderer.setRenderTarget(pool);road.visible=false;
     renderer.render(scene,mirror);
     road.visible=true;
     renderer.setRenderTarget(target);renderer.autoClear=false;
     renderer.render(scene,camera);renderer.autoClear=true;
   }
 };
}
