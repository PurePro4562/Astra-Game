import * as T from 'three';

// Physical repeats in metres. World space projection keeps successive facade bays aligned.
const finishes=[
 [/Sienna/,'brick_wall_02',2.5,0xffddd0],
 [/Ironspot/,'brick_wall_08',2.85,0xaaaeb3],
 [/Umber/,'brown_brick_02',2.6,0xefdbca],
 [/Galvanized/,'metal_plate',1.6,0xb4b8bf],
 [/steel/,'rusty_metal_02',2.1,0x504c51],
 [/bronze/,'metal_plate',1.25,0xd3915a],
 [/Cedar/,'wood_planks_grey',2.05,0xc09573],
 [/limestone/,'white_plaster_02',1.8,0xf4ebdb],
 [/composite/,'concrete_panels',3.6,0xc5c6c4],
 [/paving/,'concrete_pavement_02',1.86,0xd4d6d7],
 [/roofs/,'asphalt_04',3.45,0xa4a4ac],
 [/membrane/,'rough_concrete',2.3,0x6a6b71],
 [/Seventh/,'asphalt_02',2.65,0xf2f3f8],
 [/Rubber/,'rubber_tiles',1.35,0x38383b],
 [/enamel|amber|thermoplastic/,'metal_plate',1.42,null],
 [/Window|Low-E|Tube/,'white_plaster_02',3,null]
];
const sampler=new T.TextureLoader(),cache=new Map();
function load(name,color=false,tile=true){
 if(!cache.has(name))cache.set(name,sampler.loadAsync('haven/'+name).then(map=>{
   if(color)map.colorSpace=T.SRGBColorSpace;
   if(tile)map.wrapS=map.wrapT=T.RepeatWrapping;
   map.anisotropy=4;return map;
 }));
 return cache.get(name);
}
export function skyMap(){return load('belfast.jpg');}
const ads=['drakensberg_solitary_mountain_1k','rooftop_night_1k','venice_sunset_1k','moonless_golf_1k'];
function project(o,meters,poster){
 const {position,normal}=o.geometry.attributes;
 const uvs=new Float32Array(position.count*2);
 const p=new T.Vector3(),n=new T.Vector3(),matrix=new T.Matrix3().getNormalMatrix(o.matrixWorld);
 const lo=new T.Vector2(Infinity,Infinity),hi=new T.Vector2(-Infinity,-Infinity);
 for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
   n.fromBufferAttribute(normal,i).applyNormalMatrix(matrix);
   let u,v;
   if(Math.abs(n.y)>.71){u=p.x;v=-p.z*Math.sign(n.y);}
   else if(Math.abs(n.x)>Math.abs(n.z)){u=-p.z*Math.sign(n.x);v=p.y;}
   else {u=p.x*Math.sign(n.z);v=p.y;}
   uvs[i*2]=u/meters;uvs[i*2+1]=v/meters;
   if(poster){lo.x=Math.min(lo.x,u);lo.y=Math.min(lo.y,v);hi.x=Math.max(hi.x,u);hi.y=Math.max(hi.y,v);}
 }
 if(poster)for(let i=0;i<position.count;i++){
   uvs[i*2]=.40+.20*(uvs[i*2]-lo.x)/Math.max(.01,hi.x-lo.x);
   uvs[i*2+1]=.30+.40*(uvs[i*2+1]-lo.y)/Math.max(.01,hi.y-lo.y);
 }
 o.geometry.setAttribute('uv',new T.BufferAttribute(uvs,2));
}
export async function dressDistrict(items){
 let index=0;
 const changes=[],done=new Set();
 for(const {scene} of items){
   scene.updateMatrixWorld(true);
   scene.traverse(o=>{
     if(!o.isMesh)return;
     o.castShadow=o.receiveShadow=true;
     let m=o.material;
     if(/campaigns/.test(m.name)){
       m=o.material=m.clone();
       project(o,1,true);
       const id=[0,3,2,3,0,1,2,0,1,3][index++%10];
       changes.push(load(ads[id]+'.jpg',true).then(t=>{
         m.map=m.emissiveMap=t;m.emissive.setHex([0xff5641,0x689aff,0x4e99ff,0xff648e][id]);
         m.color.setScalar(.16);
         m.emissiveIntensity=1.12;
       }));
       return;
     }
     const def=finishes.find(a=>a[0].test(m.name));
     if(!def)throw new Error('Missing surface '+m.name);
     const [,name,scale,tint]=def;
     m.userData.rooflineTileMeters=scale;
     project(o,scale,false);
     if(done.has(m))return;done.add(m);
     const pane=/Window|Low-E/.test(m.name),tube=m.name.includes('Tube');
     changes.push(Promise.all([load(name+'_diff.jpg',true),load(name+'_nor_gl.jpg'),load(name+'_rough.jpg')]).then(([map,n,r])=>{
       m.map=map;m.normalMap=n;m.roughnessMap=r;
       m.normalScale.setScalar(pane?.03:tube?.12:/Seventh/.test(m.name)?1.32:.88);
       m.roughness=pane?.23:tube?.38:/metal/.test(name)?.72:1.;
       if(tint)m.color.setHex(tint);
       if(/enamel|thermoplastic|amber/.test(m.name))m.color.multiplyScalar(2.1);
       if(/Window|Tube/.test(m.name))m.emissiveMap=map;
     }));
   });
 }
 const [sky,glass,paint]=await Promise.all([skyMap(),load('rooftop_night_1k.jpg'),load('markings.png',false,false),...changes]);
 return {sky,glass,paint};
}
