import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {execFileSync} from 'node:child_process';
import path from 'node:path';

test('setup offers a consent-gated recovery only for native-classified recognizable state',async()=>{
 const server=await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
 try{
  const {SetupDialog}=await server.ssrLoadModule('/src/companion/CompanionPanel.tsx');
  const noop=()=>{};
  const view=(kind,canRecover)=>render(h(SetupDialog,{onClose:noop,controller:{pending:false,error:null,action:noop,connect:noop,status:{phase:'unavailable',message:'fixture',published:false,extensionId:'a'.repeat(32),browserChoice:{recommended:null,browsers:[]},extensionFolder:{path:'C:\\Installed App\\extension',source:'installation'},bridgeRecovery:{kind,canRecover,message:'Old target no longer exists; old files are retained.',extensionId:'a'.repeat(32)}}}}));
  for(const kind of ['stale','development','other-installation']){
   const html=view(kind,true);
   assert.match(html,/Recover \/ Use this installation/);
   assert.match(html,/<input type="checkbox"/);
   assert.match(html,/<button[^>]*disabled=""[^>]*>Recover bridge with this installation<\/button>/);
   assert.match(html,/registered extension ID is preserved/);
  }
  for(const kind of ['fresh','current','blocked'])assert.ok(!view(kind,false).includes('Recover bridge with this installation'));
 }finally{await server.close();}
});

test('packaged read-only diagnostics parses without executing registry or app operations',{skip:process.platform!=='win32'},()=>{
 const powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
 const command=`$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PWD 'src-tauri/installer/bridge-diagnostics.ps1'),[ref]$tokens,[ref]$errors);if($errors.Count){throw 'Diagnostic parser errors'};$commands=$ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst]},$true);foreach($c in $commands){if($c.GetCommandName() -match '^(Set-ItemProperty|Remove-Item|New-Item|Start-Process|Invoke-Expression|reg|reg.exe)$'){throw 'Unexpected mutating command in read-only diagnostic'}}`;
 execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:10000,stdio:'pipe'});
});
