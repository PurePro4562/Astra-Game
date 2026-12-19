// Offline web texture encoding. Inputs are the maps in Roofline Midtown/Haven.
const fs=require('fs'),path=require('path'),sharp=require('sharp');
const game=path.resolve(__dirname,'..'),root=path.resolve(game,'../Astra-Game-Art/Roofline Midtown/Haven');
const out=path.join(root,'web');fs.mkdirSync(out,{recursive:true});
(async()=>{
 for (const n of fs.readdirSync(root).filter(n=>/_(diff|nor_gl|rough)_[12]k\.jpg$/.test(n))){
   const size=/^asphalt_02|^brick_|^brown_brick|^concrete_pavement/.test(n)?2048:1024;
   await sharp(path.join(root,n)).resize(size,size,{fit:'fill'}).jpeg({quality:n.includes('nor_gl')?89:85,chromaSubsampling:'4:4:4'}).toFile(path.join(out,n.replace(/_[12]k.jpg$/,'.jpg')));
 }
 const dest=path.join(game,'haven');
 fs.mkdirSync(dest,{recursive:true});
 for(const n of fs.readdirSync(out).filter(n=>/_(diff|nor_gl|rough)\.jpg$/.test(n)))
   fs.copyFileSync(path.join(out,n),path.join(dest,n));
 await sharp(path.join(root,'belfast.jpg')).resize(4096,2048).jpeg({quality:92}).toFile(path.join(dest,'belfast.jpg'));
 const data={};
 for(const [key,name] of Object.entries({asphalt:'asphalt_02',patch:'asphalt_04',concrete:'concrete_pavement_02'})){
   data[key]={};
   for(const [kind,id] of Object.entries({color:'diff',normal:'nor_gl',rough:'rough'})){
     if(key==='patch'&&kind==='rough')continue;
     const buf=await sharp(path.join(out,name+'_'+id+'.jpg')).resize(key==='asphalt'?1024:512).jpeg({quality:88,chromaSubsampling:'4:4:4'}).toBuffer();
     data[key][kind]='data:image/jpeg;base64,'+buf.toString('base64');
   }
 }
 fs.writeFileSync(path.join(game,'surface-maps.js'),'/* Poly Haven Asphalt 02, Asphalt 04, Concrete Pavement 02 */\n(globalThis.Midnight||(globalThis.Midnight={})).SurfaceMaps='+JSON.stringify(data)+';\n');
})();
