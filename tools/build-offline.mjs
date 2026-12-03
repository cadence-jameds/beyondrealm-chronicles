import {readdir,readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
const dist=path.resolve('dist');
const commit=process.env.GAME_COMMIT??execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(!/^[a-f0-9]{40}$/.test(commit))throw Error('GAME_COMMIT must be an exact commit SHA');
const version='0.3.2-prototype';
await writeFile(path.join(dist,'version.json'),JSON.stringify({name:'Beyondrealm Chronicles',version,commit,saveProfile:'isekai-beyondrealm-prototype-v1'})+'\n');
await writeFile(path.join(dist,'.nojekyll'),'');
async function list(dir){
 const output=[];
 for(const n of (await readdir(dir)).sort()){
  const p=path.join(dir,n);
  if((await stat(p)).isDirectory())output.push(...await list(p));
  else if(n!=='sw.js'&&n!=='.nojekyll')output.push(p);
 }
 return output;
}
const paths=await list(dist);
const urls=paths.map(p=>path.relative(dist,p).split(path.sep).join('/'));
const h=createHash('sha256');
for(const p of paths)h.update(path.relative(dist,p)).update(await readFile(p));
const cache='beyondrealm-v1-'+h.digest('hex').slice(0,20);
const sw=`
const CACHE=${JSON.stringify(cache)};
const urls=${JSON.stringify(urls)};
const scope=self.registration.scope;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(['./',...urls.filter(x=>x!=='index.html')].map(x=>new Request(new URL(x,scope),{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith('beyondrealm-v1-')&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const u=new URL(event.request.url);
 if(!u.href.startsWith(scope)||event.request.method!=='GET')return;
 const r=u.href.slice(scope.length).split('?')[0];
 if(event.request.mode==='navigate'){
  event.respondWith(caches.open(CACHE).then(c=>c.match(new URL('./',scope))).then(r=>r||fetch(event.request)));
 }else if(urls.includes(r)){
  event.respondWith(caches.open(CACHE).then(c=>c.match(new URL(r,scope))).then(v=>v||fetch(event.request)));
 }
});
`;
await writeFile(path.join(dist,'sw.js'),sw);
console.log(`${version} · ${commit} · ${urls.length} offline files · ${cache}`);
