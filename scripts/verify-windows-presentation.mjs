// Static PE/resource and NSIS configuration inspection; never runs the setup.
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
const verification=JSON.parse(await readFile('.engine-cache/nsis-verification.json','utf8'));
const ico=await readFile('src-tauri/icons/icon.ico'),count=ico.readUInt16LE(4),frames=[];
for(let i=0;i<count;i++){const p=6+i*16;frames.push({size:ico[p]||256,hash:sha(ico.subarray(ico.readUInt32LE(p+12),ico.readUInt32LE(p+12)+ico.readUInt32LE(p+8)))});}
assert.deepEqual(frames.map(f=>f.size),[16,24,32,48,64,128,256]);
function resources(b){
 const pe=b.readUInt32LE(0x3c);assert.equal(b.toString('ascii',pe,pe+4),'PE\0\0');
 const optional=pe+24,plus=b.readUInt16LE(optional)===0x20b,table=optional+b.readUInt16LE(pe+20),sections=[];
 for(let i=0;i<b.readUInt16LE(pe+6);i++){const p=table+i*40;sections.push({va:b.readUInt32LE(p+12),size:Math.max(b.readUInt32LE(p+8),b.readUInt32LE(p+16)),raw:b.readUInt32LE(p+20)});}
 const offset=rva=>{const s=sections.find(s=>rva>=s.va&&rva<s.va+s.size);assert.ok(s,'PE RVA outside sections');return s.raw+rva-s.va;};
 const root=offset(b.readUInt32LE(optional+(plus?112:96)+16)),items=[];
 function walk(relative,keys=[]){const p=root+relative,n=b.readUInt16LE(p+12)+b.readUInt16LE(p+14);for(let i=0;i<n;i++){const q=p+16+i*8,name=b.readUInt32LE(q),next=b.readUInt32LE(q+4),ids=[...keys,name];if(next&0x80000000)walk(next&0x7fffffff,ids);else{const d=root+next,start=offset(b.readUInt32LE(d));items.push({keys:ids,data:b.subarray(start,start+b.readUInt32LE(d+4))});}}}
 walk(0);return {machine:b.readUInt16LE(pe+4),items};
}
const iconEvidence=[];
for(const [name,file] of [['application',path.join(verification.payload,'clip-clip-go.exe')],['installer',verification.installer],['uninstaller',path.join(verification.payload,'uninstall.exe')]]){
 const {machine,items}=resources(await readFile(file)),matching=[];
 for(const group of items.filter(r=>r.keys[0]===14)){
  const g=group.data;if(g.readUInt16LE(4)!==7)continue;const actual=[];
  for(let i=0;i<7;i++){const q=6+i*14,id=g.readUInt16LE(q+12),image=items.find(r=>r.keys[0]===3&&r.keys[1]===id);actual.push({size:g[q]||256,hash:image?sha(image.data):'missing'});}
  if(JSON.stringify(actual)===JSON.stringify(frames))matching.push(group.keys[1]);
 }
 assert.ok(matching.length,`${name}: embedded Windows icon group differs from the requested square ICO`);
 iconEvidence.push({name,machine:machine.toString(16),matchingIconGroups:matching,frames:7});
}
const source=await readFile('TERMS.txt'),notice=await readFile(path.join(verification.payload,'notices/ClipClipGO/TERMS.txt'));
assert.equal(sha(source),'2ba18be60ead6c6f9ff3ea15bf2d8483daf64884dce8a9da5a232b1baf8565ce');assert.deepEqual(notice,source);
const generated=await readFile('src-tauri/target/release/nsis/x64/license_file');
const text=generated[0]===255&&generated[1]===254?generated.toString('utf16le'):generated.toString('utf8');
const normalize=t=>t.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');assert.equal(normalize(text),normalize(source.toString('utf8')),'Generated NSIS terms changed paragraphs or legal wording');
const nsi=await readFile('src-tauri/target/release/nsis/x64/installer.nsi','utf8');
const license=nsi.indexOf('!insertmacro MUI_PAGE_LICENSE'),directory=nsi.indexOf('!insertmacro MUI_PAGE_DIRECTORY');assert.ok(license>=0&&directory>license,'Terms must precede destination selection');
assert.match(nsi,/!define VERSION "1\.1\.0"/);assert.match(nsi,/WriteRegStr[^\r\n]*"DisplayIcon"[^\r\n]*MAINBINARYNAME/);
const result={iconEvidence,termsSha256:sha(source),packagedTermsExact:true,generatedTermsTextAndParagraphsExact:true,termsBeforeDirectory:true,installerExecuted:false,nativeIconCacheRefreshTested:false};
await writeFile('.engine-cache/1.1.0-presentation-verification.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
