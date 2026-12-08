// Static boundary/resource checks. No desktop executable or installer is built.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,lstat} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const json=async file=>JSON.parse(await readFile(file,'utf8'));
test('MSI payload validation handles duplicate notice basenames and fails closed',{skip:process.platform!=='win32'},()=>{
 const powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
 execFileSync(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','tests/installer-payload.test.ps1'],{windowsHide:true,timeout:30000,stdio:'pipe'});
});
test('desktop-only shortcut ICO has exact background in all existing resolutions',{skip:process.platform!=='win32'},async()=>{
 const powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
 execFileSync(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','tests/shortcut-icon.test.ps1'],{windowsHide:true,timeout:30000,stdio:'pipe'});
 const svg=await readFile('src-tauri/icons/desktop-shortcut.svg','utf8');
 assert.match(svg,/<rect x="8" y="8" width="496" height="496" rx="96" fill="#181818"/);
 assert.equal((svg.match(/fill="#FFFFFF"/g)||[]).length,2);
 assert.equal((svg.match(/fill="#4285F4"/g)||[]).length,1);
});

test('every exposed native command has an explicit local capability',async()=>{
 const main=await readFile('src-tauri/src/main.rs','utf8');
 const build=await readFile('src-tauri/build.rs','utf8');
 const handlers=[...main.match(/generate_handler!\[([\s\S]*?)\]/)[1].matchAll(/\w+::(\w+)/g)].map(m=>m[1]).sort();
 const declared=[...build.match(/\.commands\(&\[([\s\S]*?)\]/)[1].matchAll(/"(\w+)"/g)].map(m=>m[1]).sort();
 assert.deepEqual(declared,handlers,'A handler missing from AppManifest bypasses the explicit command ACL');
 const capability=await json('src-tauri/capabilities/main.json');
 assert.equal(capability.local,true);assert.equal(capability.remote,undefined);assert.deepEqual(capability.windows,['main']);
 const editor=await json('src-tauri/capabilities/sign-pdf.json');
 assert.equal(editor.local,true);assert.equal(editor.remote,undefined);assert.deepEqual(editor.windows,['sign-pdf']);
 assert.deepEqual([...editor.permissions].sort(),[
  'allow-close-sign-pdf','allow-render-sign-pdf-page','allow-stage-sign-pdf-draft',
  'allow-sign-pdf-document','allow-sign-pdf-font',
  'allow-pick-signature-image',
  'allow-read-dropped-signature-image',
  'allow-list-saved-signatures',
  'allow-use-saved-signature',
  'allow-rename-saved-signature',
  'allow-delete-saved-signature',
  'allow-adjust-signature-image',
  'allow-create-signature-asset',
  'allow-preview-signature-asset',
  'allow-release-signature-resource',
  'core:event:allow-listen','core:event:allow-unlisten',
 ].sort());
 const permissions=[...capability.permissions,...editor.permissions].filter(p=>!p.startsWith('core:')).sort();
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
 assert.equal(config.version,pkg.version);assert.deepEqual(config.bundle.targets,['nsis']);
 assert.equal(config.bundle.windows.nsis.installMode,'currentUser');
 assert.equal(config.bundle.windows.webviewInstallMode.type,'offlineInstaller');
 const release=await json('src-tauri/tauri.release.conf.json');
 assert.equal(release.build.devUrl,null);assert.equal(release.app.security.devCsp,null);
 assert.ok((await readFile(path.resolve('src-tauri',config.bundle.licenseFile),'utf8')).includes('TERMS AND CONDITIONS'));
 assert.match(cargo,/name = "clipclipgo-native-host"/);
 const resources=config.bundle.resources;
 for(const [from,to] of Object.entries(resources)){
  assert.ok(!/office/i.test(from+to));assert.ok(!path.isAbsolute(to));assert.ok(!to.split(/[\\/]/).includes('..'));
  const source=path.resolve('src-tauri',from),info=await lstat(source);assert.equal(info.isSymbolicLink(),false);
  assert.ok(info.isFile()?info.size>0:(await walk(source)).length>0,from);
 }
 for(const name of ['ffmpeg','downloader','pdf','text','heic'])assert.equal(resources[`../third-party/${name}/`],`notices/${name}/`);
 assert.deepEqual(config.bundle.externalBin,[]);
 for(const name of ['ffmpeg','ffprobe','yt-dlp','deno'])assert.equal(resources[`binaries/${name}-x86_64-pc-windows-msvc.exe`],`runtime/${name}.exe`);
 const hooks=await readFile('src-tauri/installer/hooks.nsh','utf8');
 assert.ok(hooks.includes('Rename "$INSTDIR\\clipclipgo-native-host.exe" "$INSTDIR\\runtime\\clipclipgo-native-host.exe"'));
 const shortcut=await readFile('src-tauri/installer/desktop-shortcut.ps1','utf8');
 assert.ok(shortcut.includes('$link.IconLocation=')&&shortcut.includes('$link.TargetPath'));
 assert.equal(resources['icons/desktop-shortcut.ico'],'icons/desktop-shortcut.ico');
 const ico=await readFile('src-tauri/icons/desktop-shortcut.ico');assert.equal(ico.readUInt16LE(2),1);assert.equal(ico.readUInt16LE(4),7);
 assert.deepEqual(await readFile('src-tauri/icons/icon.ico'),ico,'Windows app and shortcut use the same seven-size square icon');
 assert.equal(config.bundle.windows.nsis.installerIcon,'icons/icon.ico');assert.equal(config.bundle.windows.nsis.uninstallerIcon,'icons/icon.ico');
 const terms=await readFile('TERMS.txt','utf8');assert.ok(terms.startsWith('TERMS AND CONDITIONS - ClipClipGO 1.1.0'));assert.ok(terms.includes('Public redistribution is NOT cleared:'));assert.ok(terms.includes('MIT License'));
 for(const file of [...config.bundle.icon,'../public/fonts/montserrat/Montserrat-Variable.ttf','../public/fonts/montserrat/OFL.txt','../public/fonts/plus-jakarta-sans/OFL.txt'])assert.ok((await readFile(path.resolve('src-tauri',file))).length>0);
 assert.ok(!config.app.security.assetProtocol?.enable);
 assert.ok(!/unsafe-eval|unsafe-inline/.test(config.app.security.csp));
 const readme=await readFile('README.md','utf8');
 for(const [,name] of readme.matchAll(/(?:src="|\]\()(demo-images\/[^"\s)]+)/g))assert.ok((await readFile(name)).length>0,name);
});
