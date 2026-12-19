/* Deterministic open blocks around the permanent Times Square core. */
(function(root,build) {
  const api=build();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  (root.Midnight||(root.Midnight={})).WorldStream=api;
})(globalThis,function(){
  "use strict";
  const VERSION=1, DEFAULT_SEED="night-shift-midtown";
  const SPAN=240, RADIUS=2, MAX_CACHE=36, MAX_CELL=1e9;
  const PALETTE=["#555460","#504d58","#5a5357","#4d5559","#635457","#47545f","#625b60","#56515d"];
  const STYLES=["prewar-brick","stone-retail","loft-masonry","midcentury","dark-concrete","terracotta"];
  const LABELS=["Annex","Terrace","House","Court","Exchange","Building","Mercantile","Works"];
  const EMPTY=Object.freeze([]);
  const validCell=n=>Number.isSafeInteger(n)&&Math.abs(n)<=MAX_CELL;
  const keyOf=(x,y)=>x+","+y;
  function hash(s) {
    let h=2166136261;
    // Seed hashing for repeatable level composition, not for secrets.
    for(let i=0;i<s.length;i++) h=Math.imul(h^s.charCodeAt(i),16777619);
    h=Math.imul(h^(h>>>16),0x7feb352d);
    h=Math.imul(h^(h>>>15),0x846ca68b);
    return (h^(h>>>16))>>>0;
  }
  function sample(seed,tag){return hash(seed+"|"+tag)/4294967296;}
  function makeAxis(size,span) {
    const count=Math.ceil(size/span), inner=size/count;
    return {
      count,size,
      index(v) {
        if(v<0)return Math.floor(v/span);
        if(v>=size)return count+Math.floor((v-size)/span);
        return Math.min(count-1,Math.floor(v/inner));
      },
      edge(i) {
        if(i<=0)return i*span;
        if(i>=count)return size+(i-count)*span;
        return i*inner;
      }
    };
  }
  function portMaps(core) {
    const ports={west:new Map(),east:new Map(),north:new Map(),south:new Map()};
    const gap=24, width=core.width, height=core.height;
    function add(side,at,end,r) {
      const old=ports[side].get(at);
      if(!old||r.width>old.width)ports[side].set(at,{at,end,width:r.width,name:r.name||"Connector"});
    }
    for(const r of core.roads){
      if(r.y1===r.y2 && r.y1>0&&r.y1<height) {
        const a=Math.min(r.x1,r.x2),b=Math.max(r.x1,r.x2);
        if(a>=0&&a<=gap)add("west",r.y1,a,r);
        if(b<=width&&b>=width-gap)add("east",r.y1,b,r);
      }
      if(r.x1===r.x2 && r.x1>0&&r.x1<width) {
        const a=Math.min(r.y1,r.y2),b=Math.max(r.y1,r.y2);
        if(a>=0&&a<=gap)add("north",r.x1,a,r);
        if(b<=height&&b>=height-gap)add("south",r.x1,b,r);
      }
    }
    return ports;
  }
  function connectorLanes(index,axis,portsA,portsB,seed,tag) {
    const a=axis.edge(index),b=axis.edge(index+1);
    const lanes=new Map();
    for(const p of [...portsA.values(),...portsB.values()]) {
      if(p.at<a||p.at>=b)continue;
      const old=lanes.get(p.at);
      if(!old||p.width>old.width)lanes.set(p.at,{at:p.at,width:p.width,name:p.name});
    }
    if(lanes.size)return Array.from(lanes.values()).sort((a,b)=>a.at-b.at);
    const f=.43+sample(seed,tag+index)*.14;
    const x=a+(b-a)*f;
    const outer=index<0||index>=axis.count;
    const major=outer&&((index<0?-index:index-axis.count+1)%3===0);
    return [{at:Math.round(x*4)/4,width:major?50:42,
      name:tag==="row"?(index<0?"North Connector":"South Connector")+(outer?" "+Math.abs(index<0?index:index-axis.count+1):"")
          :(index<0?"West Avenue":"East Avenue")+(outer?" "+Math.abs(index<0?index:index-axis.count+1):"")}];
  }
  function lots(lo,hi,lanes) {
    const gaps=[];
    let edge=lo+9;
    for(const lane of lanes){
      const available=Math.min(hi,lane.at-lane.width*.5-11);
      if(available-edge>=27)gaps.push([edge,available]);
      edge=Math.max(edge,lane.at+lane.width*.5+11);
    }
    if(hi-9-edge>=27)gaps.push([edge,hi-9]);
    return gaps;
  }
  function create(core,options={}) {
    if(!core||!Number.isFinite(core.width)||!Number.isFinite(core.height)||!(core.width>0&&core.height>0)||!Array.isArray(core.roads)||!core.roads.length||
      !Array.isArray(core.buildings)||!Array.isArray(core.pois)||
      !core.spawn||!Number.isFinite(core.spawn.x)||!Number.isFinite(core.spawn.y))
        throw new TypeError("WorldStream needs a finite authored city and spawn.");
    const seed=String(options.seed??DEFAULT_SEED);
    const span=options.span??SPAN, radius=options.radius??RADIUS;
    if(!Number.isInteger(span)||span<120||span>500||!Number.isInteger(radius)||radius<1||radius>3)
      throw new RangeError("WorldStream spans 120–500 units; active rings are 1–3 cells.");
    const minimum=(radius*2+1)**2;
    const maxCache=options.maxCache??Math.max(minimum,MAX_CACHE);
    if(!Number.isInteger(maxCache)||maxCache<minimum||maxCache>128)
      throw new RangeError("WorldStream cache must hold its active ring and at most 128 cells.");
    const xs=makeAxis(core.width,span),ys=makeAxis(core.height,span);
    const ports=portMaps(core);
    const districtSalt=VERSION+":"+hash(seed).toString(36);
    // Only this projection changes; authoring arrays and POI objects are untouched.
    const roads=[...core.roads],buildings=[...core.buildings];
    const world={...core,isOpen:true,roads,buildings};
    const cache=new Map();
    let xIndex=NaN,yIndex=NaN,revision=0,active=EMPTY,activeIds=new Set();
    const inside=(i,j)=>i>=0&&i<xs.count&&j>=0&&j<ys.count;
    function generate(i,j) {
      const x=xs.edge(i), y=ys.edge(j), x1=xs.edge(i+1), y1=ys.edge(j+1);
      const key=keyOf(i,j),isCore=inside(i,j);
      const id=(isCore?"core":"midtown-"+districtSalt)+":"+key;
      const chunk={id,key,ix:i,iy:j,cx:i,cy:j,x,y,width:x1-x,height:y1-y,isCore,
        bounds:Object.freeze({minX:x,minY:y,maxX:x1,maxY:y1}),roads:EMPTY,buildings:EMPTY};
      if(isCore)return Object.freeze(chunk);
      const horizontal=connectorLanes(j,ys,ports.west,ports.east,seed,"row");
      const vertical=connectorLanes(i,xs,ports.north,ports.south,seed,"col");
      const roadList=[],lotsList=[];
      function addRoad(name,a,b,c,d,w) {
        if(a===c&&b===d)return;
        roadList.push(Object.freeze({id:id+":road:"+roadList.length,x1:a,y1:b,x2:c,y2:d,width:w,name}));
      }
      for(const lane of horizontal) {
        let a=x,b=x1;
        if(i===-1&&j>=0&&j<ys.count)b=ports.west.get(lane.at)?.end??x1-14;
        if(i===xs.count&&j>=0&&j<ys.count)a=ports.east.get(lane.at)?.end??x+14;
        addRoad(lane.name,a,lane.at,b,lane.at,lane.width);
      }
      for(const lane of vertical) {
        let a=y,b=y1;
        if(j===-1&&i>=0&&i<xs.count)b=ports.north.get(lane.at)?.end??y1-14;
        if(j===ys.count&&i>=0&&i<xs.count)a=ports.south.get(lane.at)?.end??y+14;
        addRoad(lane.name,lane.at,a,lane.at,b,lane.width);
      }
      const lx=lots(x,x1,vertical),ly=lots(y,y1,horizontal);
      for(let p=0;p<lx.length;p++)for(let q=0;q<ly.length;q++){
        const [a,b]=lx[p], [c,d]=ly[q], tag=key+"|"+p+"|"+q;
        const pick=k=>sample(seed,tag+"|"+k);
        if(pick("empty")<.12)continue;
        const w=Math.min(b-a,Math.max(26,(b-a)*(.68+.27*pick("width"))));
        const h=Math.min(d-c,Math.max(26,(d-c)*(.62+.34*pick("depth"))));
        const dx=(b-a-w)*pick("offset-x"),dy=(d-c-h)*pick("offset-y");
        const district=Math.max(i<0?-i:Math.max(0,i-xs.count+1),j<0?-j:Math.max(0,j-ys.count+1));
        const style=STYLES[Math.floor(pick("style")*STYLES.length)];
        const high=pick("tower")>.70&&district<6;
        const height=Math.round(high?153+pick("height")*91:84+pick("height")*(district<5?76:56));
        const name=(120+Math.floor(pick("address")*799))+" "+LABELS[Math.floor(pick("label")*LABELS.length)];
        lotsList.push(Object.freeze({id:id+":lot:"+p+":"+q,x:a+dx,y:c+dy,w,h,height,name,
          tone:PALETTE[Math.floor(pick("tone")*PALETTE.length)],style,facadeVariant:Math.floor(pick("facade")*8),
          artVariant:Math.floor(pick("authored-kit")*6),artTurn:Math.floor(pick("front")*4),
          setback:11,generated:true,hero:false}));
      }
      chunk.roads=Object.freeze(roadList);chunk.buildings=Object.freeze(lotsList);
      return Object.freeze(chunk);
    }
    function trim(preserve) {
      if(cache.size<=maxCache)return;
      for(const key of cache.keys()){
        if(!preserve.has(key))cache.delete(key);
        if(cache.size<=maxCache)break;
      }
    }
    function get(i,j) {
      const key=keyOf(i,j);
      if(cache.has(key)){
        const entry=cache.get(key);cache.delete(key);cache.set(key,entry);
        return entry;
      }
      const entry=generate(i,j);
      cache.set(key,entry);
      return entry;
    }
    function getChunk(i,j) {
      if(!validCell(i)||!validCell(j))return null;
      const c=get(i,j);trim(activeIds);return c;
    }
    function chunkAt(x,y) {
      if(!Number.isFinite(x)||!Number.isFinite(y))return null;
      return getChunk(xs.index(x),ys.index(y));
    }
    function update(x,y) {
      if(!Number.isFinite(x)||!Number.isFinite(y))return false;
      const i=xs.index(x),j=ys.index(y);
      if(!validCell(i)||!validCell(j)||(xIndex===i&&yIndex===j))return false;
      const ids=new Set(),chunks=[];
      for(let row=j-radius;row<=j+radius;row++)for(let col=i-radius;col<=i+radius;col++){
        if(inside(col,row))continue;
        const chunk=get(col,row);ids.add(chunk.key);chunks.push(chunk);
      }
      xIndex=i;yIndex=j;
      // Keep observable array identities so renderer, radar and collision use one projection.
      roads.length=core.roads.length;buildings.length=core.buildings.length;
      for(const c of chunks){roads.push(...c.roads);buildings.push(...c.buildings);}
      active=Object.freeze(chunks);activeIds=ids;
      trim(activeIds);revision++;
      return true;
    }
    const stream={
      world,core,seed,span,radius,maxCache,version:VERSION,
      update,getChunk,chunkAt,activeChunks:()=>active,
      get revision(){return revision;},
      stats:()=>({revision,active:active.length,cached:cache.size,maxCache,
        roads:roads.length,buildings:buildings.length,focus:{ix:xIndex,iy:yIndex}})
    };
    Object.defineProperty(world,"stream",{value:stream,enumerable:false,writable:false,configurable:false});
    update(core.spawn.x,core.spawn.y);
    return Object.freeze(stream);
  }
  return {create,VERSION,DEFAULT_SEED,DEFAULT_SPAN:SPAN,DEFAULT_RADIUS:RADIUS,DEFAULT_MAX_CACHE:MAX_CACHE};
});
