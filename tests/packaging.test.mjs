// Static boundary/resource checks. No desktop executable or installer is built.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const json=async file=>JSON.parse(await readFile(file,'utf8'));
test('MSI payload validation handles duplicate notice basenames and fails closed',{skip:process.platform!=='win32'},()=>{
 const powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
 execFileSync(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','tests/installer-payload.test.ps1'],{windowsHide:true,timeout:30000,stdio:'pipe'});
});

test('every exposed native command has an explicit local capability',async()=>{
 const main=await readFile('src-tauri/src/main.rs','utf8');
 const build=await readFile('src-tauri/build.rs','utf8');
 const handlers=[...main.match(/generate_handler!\[([\s\S]*?)\]/)[1].matchAll(/\w+::(\w+)/g)].map(m=>m[1]).sort();
 const declared=[...build.match(/\.commands\(&\[([\s\S]*?)\]/)[1].matchAll(/"(\w+)"/g)].map(m=>m[1]).sort();
 assert.deepEqual(declared,handlers,'A handler missing from AppManifest bypasses the explicit command ACL');
 const capability=await json('src-tauri/capabilities/main.json');
 assert.equal(capability.local,true);assert.equal(capability.remote,undefined);assert.deepEqual(capability.windows,['main']);
 const permissions=capability.permissions.filter(p=>!p.startsWith('core:')).sort();
 assert.deepEqual(permissions,handlers.map(c=>'allow-'+c.replaceAll('_','-')).sort());
});

async function walk(root,relative=''){
 const files=[];
 for(const item of await readdir(path.join(root,relative),{withFileTypes:true})){
  assert.equal(item.isSymbolicLink(),false,'Linked package asset: '+item.name);
  const name=path.posix.join(relative,item.name);
  if(item.isDirectory())files.push(...await walk(root,name));else if(item.isFile())files.push(name);
 }
 return files.sort();
}
test('native extension validator covers the entire authoritative loadable folder',async()=>{
 const source='browser-companion/extension';
 const native=await readFile('src-tauri/src/companion/assets.rs','utf8');
 const required=[...native.match(/FILES:.*?= &\[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]).sort();
 assert.deepEqual(required,await walk(source));
});

test('Windows package identity, sidecars, offline assets and notices remain consistent',async()=>{
 const config=await json('src-tauri/tauri.conf.json'),pkg=await json('package.json');
 const cargo=await readFile('src-tauri/Cargo.toml','utf8');
 assert.equal(config.identifier,'com.clipclipgo.app');assert.equal(pkg.name,'clip-clip-go');
 assert.match(cargo,/name = "clip-clip-go"/);assert.match(cargo,new RegExp('version = "'+pkg.version.replaceAll('.','\\.')+'"'));
 assert.equal(config.version,pkg.version);assert.deepEqual(config.bundle.targets,['msi']);
 const resources=config.bundle.resources;
 for(const [from,to] of Object.entries(resources)){
  assert.ok(!/office/i.test(from+to));assert.ok(!path.isAbsolute(to));assert.ok(!to.split(/[\\/]/).includes('..'));
  assert.ok((await walk(path.resolve('src-tauri',from))).length>0,from);
 }
 for(const name of ['ffmpeg','downloader','pdf','text','heic'])assert.equal(resources[`../third-party/${name}/`],`notices/${name}/`);
 for(const name of ['ffmpeg','ffprobe','yt-dlp','deno','clipclipgo-native-host'])assert.ok(config.bundle.externalBin.includes('binaries/'+name));
 for(const file of [...config.bundle.icon,'../public/fonts/montserrat/Montserrat-Variable.ttf','../public/fonts/montserrat/OFL.txt','../public/fonts/plus-jakarta-sans/OFL.txt'])assert.ok((await readFile(path.resolve('src-tauri',file))).length>0);
 assert.ok(!config.app.security.assetProtocol?.enable);
 assert.ok(!/unsafe-eval|unsafe-inline/.test(config.app.security.csp));
 const readme=await readFile('README.md','utf8');
 for(const [,name] of readme.matchAll(/(?:src="|\]\()(demo-images\/[^"\s)]+)/g))assert.ok((await readFile(name)).length>0,name);
});
