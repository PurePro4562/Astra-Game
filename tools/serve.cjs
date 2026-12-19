'use strict';
// Local-only convenience server. Serve only the game's public files.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const types = { 'index.html':'text/html; charset=utf-8', 'style.css':'text/css; charset=utf-8', 'world.js':'text/javascript; charset=utf-8', 'engine.js':'text/javascript; charset=utf-8', 'art.js':'text/javascript; charset=utf-8', 'app.js':'text/javascript; charset=utf-8' };
const port = Number(process.argv[2] || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Use a port from 1 to 65535.'); process.exit(2); }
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
server.listen(port,'127.0.0.1', () => console.log('Night Shift: http://127.0.0.1:' + port + ' — Ctrl+C to stop'));
