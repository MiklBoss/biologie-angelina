// Preserve the two existing addresses. Stamp only the family SDK and this PWA cache.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const hash=data=>crypto.createHash('sha256').update(data).digest('hex').slice(0,12);
const sdk=fs.readFileSync('learning-sync.js');
fs.writeFileSync('learning-sync-device.js',sdk);
const stamp=s=>s.replace(/learning-sync-device\.js\?v=[\da-f]+/g,'learning-sync-device.js?v='+hash(sdk));
for(const file of ['index.html','Biologie_Klasse5_Illustrationen.html'])fs.writeFileSync(file,stamp(fs.readFileSync(file,'utf8')));
const sw=stamp(fs.readFileSync('sw.js','utf8')).replace(/device-[\da-f]{12}'/,"device-BUILD'");
const assets=JSON.parse(sw.match(/const ASSETS = (\[.*\]);/)[1]);
const data=Buffer.concat([Buffer.from(sw),...assets.filter(f=>f!=='./').map(f=>fs.readFileSync(f.split('?')[0]))]);
fs.writeFileSync('sw.js',sw.replace('device-BUILD', 'device-'+hash(data)));
