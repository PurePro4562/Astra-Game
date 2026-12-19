'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node tools/compile-player.cjs source.glb player-model.js');
const data = fs.readFileSync(input);
const sha256 = crypto.createHash('sha256').update(data).digest('hex');
if (sha256 !== 'eccf6089f5a292ac4239031033113355e9feea98e6b93e60cd03a510648e5ba0') {
  throw Error('Courier export changed; validate its mesh, textures and rig before replacing the approved runtime payload');
}
const parts = data.toString('base64').match(/.{1,16384}/g).map(line => '  "'+line+'"');
const header = '/* Generated from the validated Night Shift Courier GLB; see LICENSE-ROCKETBOX.md.\\n SHA-256 '+sha256+' */\n';
const out = header+'(globalThis.Midnight || (globalThis.Midnight={})).CourierGLB = [\n'+parts.join(',\n')+'\n].join("");\n';
fs.writeFileSync(output,out,{flag:'wx'});