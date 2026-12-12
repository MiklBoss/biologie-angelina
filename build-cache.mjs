// Run after every change. One build id ties every file of a release together:
// - the family adapter is published under an API-specific file name (learning-sync-device.js), so an older
//   service worker (which matched cached files while ignoring "?v=") can never serve an older adapter to this page;
// - every script, stylesheet, content file and atlas image is requested as "<file>?v=<build>";
// - the service worker caches exactly these URLs and matches them exactly (no ignoreSearch).
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
const file=name=>path.join(root,name);
const read=name=>fs.readFileSync(file(name));
fs.writeFileSync(file('install.webmanifest'),read('manifest.webmanifest'));
const ADAPTER='learning-sync-device.js';
fs.writeFileSync(file(ADAPTER),read('learning-sync.js'));
fs.writeFileSync(file('learning-sync-api4.js'),read('learning-sync.js'));
// Versioned subresources (requested with ?v=<build>).
const versioned=['pwa.js',ADAPTER,'learning-assessments.js',
  ...fs.readdirSync(file('bioquest')).filter(f=>/\.(js|css)$/.test(f)).sort().map(f=>'bioquest/'+f),
  'content/curriculum.json','content/glossar.json','content/sources.json','content/atlas-photos.json',
  ...fs.readdirSync(file('content/modules')).filter(f=>f.endsWith('.json')).sort().map(f=>'content/modules/'+f),
  ...fs.readdirSync(file('img/atlas')).filter(f=>/\.(jpg|png|webp)$/.test(f)).sort().map(f=>'img/atlas/'+f)];
// Fixed URLs (install identity of the PWA must not change).
const fixed=['vendor/jsQR-1.4.0.js','manifest.webmanifest','install.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const pages=['index.html','tierwelt.html'];
const normalize=html=>html.replace(/\?v=[\w.-]+/g,'?v=').replace(/<meta name="bioquest-build" content="[^"]*">/,'');
const hash=crypto.createHash('sha256');
for(const name of [...versioned,...fixed])hash.update(name).update(read(name));
for(const name of pages)hash.update(name).update(normalize(read(name).toString()));
const build=hash.digest('hex').slice(0,12);
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
for(const name of pages){
  let html=read(name).toString();
  html=html.replace(/(src|href)="\.\/learning-sync\.js(\?v=[\w.-]*)?"/g,`$1="./${ADAPTER}"`);
  for(const a of versioned)html=html.replace(new RegExp(`((?:src|href)="\\./${esc(a)})(\\?v=[\\w.-]*)?"`,'g'),`$1?v=${build}"`);
  if(/<meta name="bioquest-build" content="[^"]*">/.test(html))html=html.replace(/<meta name="bioquest-build" content="[^"]*">/,`<meta name="bioquest-build" content="${build}">`);
  else html=html.replace(/<meta charset="utf-8">/i,m=>`${m}<meta name="bioquest-build" content="${build}">`);
  if(!html.includes(`content="${build}"`))throw new Error(name+': build meta missing');
  if(html.includes('learning-sync.js'))throw new Error(name+': still loads the unversioned adapter');
  fs.writeFileSync(file(name),html);
}
// The old address Biologie_Klasse5_Illustrationen.html keeps showing the cat/dog trainer.
fs.writeFileSync(file('Biologie_Klasse5_Illustrationen.html'),read('tierwelt.html'));
const assets=['./','./index.html','./tierwelt.html','./Biologie_Klasse5_Illustrationen.html',...fixed.map(a=>'./'+a),...versioned.map(a=>`./${a}?v=${build}`)];
let sw=read('sw.js').toString();
sw=sw.replace(/const BUILD = '[a-f0-9]*';/,`const BUILD = '${build}';`);
sw=sw.replace(/const ASSETS = \[[^\]]*\];/,'const ASSETS = '+JSON.stringify(assets).replace(/"/g,"'").replace(/,/g,', ')+';');
if(!sw.includes(`'${build}'`))throw new Error('sw.js build not updated');
fs.writeFileSync(file('sw.js'),sw);
console.log('Build:',build,'versioned:',versioned.length,'fixed:',fixed.length);
