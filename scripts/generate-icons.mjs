// Internal/extension marks retain the transparent app.svg master. Windows shell
// icons are generated separately from the existing rounded-square variant.
import {spawnSync} from 'node:child_process';
import {readFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const pkg=JSON.parse(await readFile(resolve(root,'node_modules/@tauri-apps/cli/package.json'),'utf8'));
const cli=resolve(root,'node_modules/@tauri-apps/cli',typeof pkg.bin==='string'?pkg.bin:pkg.bin.tauri);
const sizes=[16,24,32,48,64,128,256,512];
const cache=resolve(root,'.engine-cache/branding/png');
const result=spawnSync(process.execPath,[cli,'icon','src-tauri/icons/app.svg','--output',cache,...sizes.flatMap(s=>['--png',String(s)])],{cwd:root,stdio:'inherit',windowsHide:true});
if(result.error)throw result.error;
if(result.status!==0)throw Error('Icon rasterization failed.');
const extension=resolve(root,'browser-companion/extension/icons');await mkdir(extension,{recursive:true});
for(const size of [16,24,32,48,64,128])await copyFile(resolve(cache,`${size}x${size}.png`),resolve(extension,`icon-${size}.png`));
console.log('Generated internal/extension icons from src-tauri/icons/app.svg.');
