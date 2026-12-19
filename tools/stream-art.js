import * as T from "three";

// The kit contains lightly simplified meshes from six authored Midtown buildings.
// Reuse their exact geometry and existing cached Haven material maps; only placement
// is procedural. One bank per part, not one copy per city block.
const LIMIT=60,NEAR_LIMIT=16;
const CELL_ORDER=(a,b)=>a.dist-b.dist||a.cell.iy-b.cell.iy||a.cell.ix-b.cell.ix;

function floats(geometry,name,count){
  const a=geometry.getAttribute(name);
  if(!a)return;
  const v=new Float32Array(a.count*count);
  for(let i=0;i<a.count;i++){
    v[i*count]=a.getX(i);v[i*count+1]=a.getY(i);
    if(count===3)v[i*count+2]=a.getZ(i);
  }
  geometry.setAttribute(name,new T.BufferAttribute(v,count));
}

function archetypes(authored,drawScene,envelopes=null,shade=null){
  authored.updateMatrixWorld(true);
  const groups=[];
  authored.traverse(node=>{if(Array.isArray(node.userData?.game_bounds))groups.push(node);});
  return groups.map(group=>{
    const box=envelopes?.get(group.name)||new T.Box3().setFromObject(group,true);
    const w=box.max.x-box.min.x,d=box.max.z-box.min.z;
    const height=group.userData.game_bounds[4]*.2;
    if(!Number.isFinite(w+d+height)||Math.min(w,d,height)<.1)return null;
    const normalize=new T.Matrix4().makeScale(1/w,1/height,1/d)
      .multiply(new T.Matrix4().makeTranslation(-box.min.x,-box.min.y,-box.min.z));
    const banks=[];
    let tris=0;
    group.traverse(o=>{
      if(!o.isMesh)return;
      const geometry=o.geometry.clone();
      floats(geometry,"position",3);floats(geometry,"normal",3);
      // UVs still refer to real projected metres in the source building.
      geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(normalize,o.matrixWorld));
      geometry.computeBoundingSphere();
      const material=o.material;
      if(!Array.isArray(material)&&/Window|Low-E|Tube/.test(material.name)){
        // Simplified inset glass/lettering can share depth with its backing.
        // Push only those thin visible layers forward, not the entire wall.
        material.polygonOffset=true;
        material.polygonOffsetFactor=-.55;
        material.polygonOffsetUnits=/Window|Tube/.test(material.name)?-5:-2;
      }
      const bank=new T.InstancedMesh(geometry,material,LIMIT);
      bank.count=0;bank.visible=false;bank.name="Streamed Midtown / "+group.name;
      bank.instanceMatrix.setUsage(T.DynamicDrawUsage);
      bank.receiveShadow=true;
      shade?.(bank);
      drawScene.add(bank);banks.push(bank);
      tris+=(geometry.index?.count??geometry.attributes.position.count)/3;
    });
    return banks.length?{banks,tris,name:group.name}:null;
  }).filter(Boolean);
}

function place(out,lot){
  const {x,y:z,w,h:d,height}=lot;
  switch(lot.artTurn&3){
    case 1: return out.set(0,0,-w,x+w, 0,height,0,0, d,0,0,z, 0,0,0,1);
    case 2: return out.set(-w,0,0,x+w, 0,height,0,0, 0,0,-d,z+d, 0,0,0,1);
    case 3: return out.set(0,0,w,x, 0,height,0,0, -d,0,0,z+d, 0,0,0,1);
    default:return out.set(w,0,0,x, 0,height,0,0, 0,0,d,z, 0,0,0,1);
  }
}

export function buildStreamArt(authored,scene,stream,detail=null,shade=null){
  const envelopes=new Map();
  if(detail){
    detail.updateMatrixWorld(true);
    detail.traverse(group=>{
      if(Array.isArray(group.userData?.game_bounds))envelopes.set(group.name,new T.Box3().setFromObject(group,true));
    });
  }
  // Shared normalization prevents cornices or glass jumping as a lot changes LOD.
  const far=archetypes(authored,scene,envelopes,shade),near=detail?archetypes(detail,scene,envelopes,shade):[];
  const kinds=[...far,...near],nearIndex=new Map(near.map((k,i)=>[k.name,far.length+i]));
  if(!far.length)throw new Error("No authored district building archetypes in StreamBuildings.glb");
  const matrix=new T.Matrix4(),color=new T.Color();
  let revision=-1,covered=null,info=null;
  function sync(){
    if(stream.revision===revision)return;
    revision=stream.revision;
    const cells=new Set(),lots=new Set();
    const focus=stream.stats().focus;
    const ranked=stream.activeChunks().map(cell=>({cell,dist:(cell.ix-focus.ix)**2+(cell.iy-focus.iy)**2})).sort(CELL_ORDER);
    const counts=kinds.map(()=>0);
    let triangles=0,high=0;
    for(const {cell,dist} of ranked){
      if(dist>5||lots.size+cell.buildings.length>LIMIT)continue;
      cells.add(cell.id);
      for(const lot of cell.buildings){
        const low=(lot.artVariant??lot.facadeVariant??0)%far.length;
        const detailed=dist<=1&&high<NEAR_LIMIT?nearIndex.get(far[low].name):undefined;
        if(detailed!==undefined)high++;
        const which=detailed??low,kind=kinds[which],slot=counts[which]++;
        place(matrix,lot);
        const shade=.82+(lot.facadeVariant??0)*.023;
        color.setRGB(shade,shade*.98,shade*(lot.artTurn%2===0?.99:1.035));
        for(const bank of kind.banks){bank.setMatrixAt(slot,matrix);bank.setColorAt(slot,color);}
        triangles+=kind.tris;lots.add(lot.id);
      }
    }
    for(let i=0;i<kinds.length;i++)for(const bank of kinds[i].banks){
      bank.count=counts[i];bank.visible=bank.count>0;
      if(bank.visible){bank.instanceMatrix.needsUpdate=true;bank.instanceColor.needsUpdate=true;bank.computeBoundingSphere();}
    }
    covered={cells,lots,revision};
    info=Object.freeze({instances:lots.size,triangles,archetypes:far.length,cells:cells.size,nearInstances:high,
      maxNearInstances:NEAR_LIMIT,maxInstances:LIMIT,revision});
  }
  return {sync,get coverage(){return covered;},get info(){return info;}};
}

// Preserve storeys nearest the street and translate rooftops as a unit. The
// authored window courses in between gain height; projected materials still tile
// in metres. Physics, anchors and the fallback renderer use the same target roof.
export function liftCoreMeshes(authored,world){
  if(!world)return;
  const byFootprint=new Map(world.buildings.filter(b=>!b.generated).map(b=>[b.x+":"+b.y,b]));
  const p=new T.Vector3(),n=new T.Vector3();
  authored.updateMatrixWorld(true);
  authored.traverse(group=>{
    const source=group.userData?.game_bounds;
    if(!Array.isArray(source))return;
    const lot=byFootprint.get(source[0]+":"+source[1]);
    if(!lot||!Number.isFinite(lot.height)||lot.height<=source[4])return;
    const hi=source[4]*.2,delta=(lot.height-source[4])*.2,lo=Math.min(7,hi*.34);
    const slope=1+delta/(hi-lo);
    group.traverse(o=>{
      if(!o.isMesh)return;
      const geometry=o.geometry.clone(),pos=o.geometry.getAttribute("position"),norm=o.geometry.getAttribute("normal");
      const points=new Float32Array(pos.count*3),normals=norm&&new Float32Array(norm.count*3);
      const m=o.matrixWorld,inv=m.clone().invert(),worldNormal=new T.Matrix3().getNormalMatrix(m),localNormal=new T.Matrix3().getNormalMatrix(inv);
      for(let i=0;i<pos.count;i++){
        p.fromBufferAttribute(pos,i).applyMatrix4(m);
        const inStretch=p.y>lo&&p.y<hi;
        if(p.y>lo)p.y+=delta*Math.min(1,(p.y-lo)/(hi-lo));
        p.applyMatrix4(inv).toArray(points,3*i);
        if(norm){
          n.fromBufferAttribute(norm,i).applyNormalMatrix(worldNormal);
          if(inStretch)n.y/=slope;
          n.applyNormalMatrix(localNormal).toArray(normals,3*i);
        }
      }
      geometry.setAttribute("position",new T.BufferAttribute(points,3));
      if(norm)geometry.setAttribute("normal",new T.BufferAttribute(normals,3));
      geometry.computeBoundingBox();geometry.computeBoundingSphere();
      o.geometry=geometry;
    });
  });
}
