'use strict';
// Local-only convenience server. Serve only the game's public files.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const types = { 'index.html':'text/html; charset=utf-8', 'classic.html':'text/html; charset=utf-8', 'style3d.css':'text/css; charset=utf-8', 'world3d.js':'text/javascript; charset=utf-8', 'worldstream.js':'text/javascript; charset=utf-8', 'swing-engine.js':'text/javascript; charset=utf-8', 'swing-anchors.js':'text/javascript; charset=utf-8', 'swing-visual.js':'text/javascript; charset=utf-8', 'buildings-pack.js':'text/javascript; charset=utf-8', 'building-render.js':'text/javascript; charset=utf-8', 'stream-visual.js':'text/javascript; charset=utf-8', 'surface3d.js':'text/javascript; charset=utf-8', 'surface-maps.js':'text/javascript; charset=utf-8', 'engine3d.js':'text/javascript; charset=utf-8', 'city3d.js':'text/javascript; charset=utf-8', 'actors3d.js':'text/javascript; charset=utf-8', 'runtime3d.js':'text/javascript; charset=utf-8', 'app3d.js':'text/javascript; charset=utf-8', 'player-model.js':'text/javascript; charset=utf-8', 'player-render.js':'text/javascript; charset=utf-8', 'vehicle-model.js':'text/javascript; charset=utf-8', 'vehicle-render.js':'text/javascript; charset=utf-8', 'LICENSE-ROCKETBOX.md':'text/plain; charset=utf-8', 'style.css':'text/css; charset=utf-8', 'world.js':'text/javascript; charset=utf-8', 'engine.js':'text/javascript; charset=utf-8', 'art.js':'text/javascript; charset=utf-8', 'app.js':'text/javascript; charset=utf-8' };
types['atmosphere3d.js']=types['hands3d.js']=types['roofline-props.js']='text/javascript; charset=utf-8';
types['LICENSE-THREE.txt']='text/plain; charset=utf-8';
types['Buildings.glb']=types['Streets.glb']=types['StreamBuildings.glb']=types['StreamBuildings-near.glb']='model/gltf-binary';
for(const file of fs.readdirSync(path.join(root,'haven'))){
  if(/^[a-z0-9_]+\.(jpg|png)$/.test(file))types['haven/'+file]=file.endsWith('.png')?'image/png':'image/jpeg';
}
const args=process.argv.slice(2);
const autoOpen=args.length===1&&args[0]==='--open';
if(autoOpen&&process.platform!=='win32'){console.error('Use npm start on this platform.');process.exit(2);}
const port=autoOpen?0:Number(args[0] || 4173);
if (!autoOpen&&(!Number.isInteger(port) || port < 1 || port > 65535 || args.length>1)) { console.error('Use a port from 1 to 65535.'); process.exit(2); }
const server = http.createServer((req,res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, {Allow:'GET, HEAD'}); res.end(); return; }
  const url = (req.url || '/').split('?')[0];
  const name = url === '/' ? 'index.html' : url.slice(1);
  if (!Object.prototype.hasOwnProperty.call(types,name)) { res.writeHead(404); res.end('Not found'); return; }
  fs.readFile(path.join(root,name), (err,bytes) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': types[name], 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  });
});
server.on('error', err => { console.error('Cannot start local server:',err.message); process.exitCode=1; });
server.listen(port,'127.0.0.1', () => {
  const url='http://127.0.0.1:'+server.address().port+'/';
  console.log('Night Shift: '+url+' - Ctrl+C to stop');
  if(autoOpen){
    const {spawn}=require('node:child_process');
    const explorer=path.join(process.env.SystemRoot||'C:/Windows','explorer.exe');
    const browser=spawn(explorer,[url],{stdio:'ignore',detached:true});
    browser.on('error',()=>console.error('Could not open the browser. Open '+url+' manually.'));
    browser.unref();
  }
});
