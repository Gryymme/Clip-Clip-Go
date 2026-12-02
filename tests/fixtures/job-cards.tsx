// Isolated headless-only fixture. This entry is never imported by the desktop app.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import History from '../../src/history/History';
import {history} from '../../src/history/store';
import {QueueView} from '../../src/queue/JobList';
import type {Entry} from '../../src/queue/scheduler';
import '../../src/styles.css';
const diagnostic={stage:'downloading',engine:'yt-dlp',exitCode:1,selectedIds:['137','140'],detail:'ERROR: extractor returned an unavailable format. [redacted]'};
const base={startedAt:1800000000000,finishedAt:1800000030000,summary:'WEBM · Japanese ∙ Original · source-preserving remux',source:'Portfolio interview.wav',output:null,failure:null,category:'video'};
const records=[
 {...base,id:'complete',task:'Downloader',title:'[redacted]',status:'completed',output:'C:\\Fixture outputs\\Secret Cookie recipe final.webm',diagnostics:{version:1,items:[{stage:diagnostic.stage,engine:diagnostic.engine,exitCode:0,selectedIds:diagnostic.selectedIds}]}},
 {...base,id:'failed',task:'Converter',title:'Đặng Thị Ngọc Hân — 王秀英 — نور الهدى عبد الرحمن — Portfolio annual review FINAL (revised after approval).wav',status:'failed',failure:'Output unavailable or already exists. Choose a new destination.'},
 {...base,id:'cancelled',task:'Images to PDF',title:'J',status:'cancelled'},
 {...base,id:'no-output',task:'Merge PDF',title:'Untitled',status:'completed'}];
const dataset=new URL(location.href).searchParams.get('data')||'worst';
const selected=dataset==='empty'?[]:dataset==='one'?records.slice(0,1):dataset==='many'?Array.from({length:500},(_,i)=>({...records[i%records.length],id:'fixture-'+i})):dataset==='demo'?[{...records[0],title:'Portfolio interview.webm'}]:records;
const fixture={calls:[] as {cmd:string;args:unknown}[],entries:[] as Entry[],update:()=>{},view:(value:string)=>{},loaded:false};
(window as any).fixture=fixture;
(window as any).__TAURI_INTERNALS__={async invoke(cmd:string,args:unknown){fixture.calls.push({cmd,args});if(cmd==='history_change')return {records:selected,enabled:true};if(cmd==='history_thumbnail_cache')return [];if(cmd==='history_open')return null;throw Error('Fixture refuses native action: '+cmd);}};
const statuses=['running','waiting','waiting','cancelling','completed','failed','cancelled','completed'] as const;
const entries:Entry[]=statuses.map((status,i)=>({id:'queue-'+i,type:i%2?'Converter':'Downloader',title:i===0?'Portfolio interview original audio.webm':i===1?records[1].title:i===6?'J':'Configured job '+i,source:base.source,destination:status==='completed'&&i!==7?'C:\\Fixture outputs\\final.webm':'',status,stage:status==='running'?'Downloading selected source…':status==='cancelling'?'Cancelling and cleaning up…':status==='failed'?'The job failed. Choose a different destination.':status==='waiting'?'Waiting for processing slot.':'Output saved and validated.',error:status==='failed'?'The job failed. Choose a different destination.':undefined,percent:status==='running'?25:null,summary:base.summary,download:{id:i,revision:1,stage:'downloading',message:'Downloading selected source…',percent:25,bytes:1024,total:4096,speed:2048,eta:3,stream:1,streams:2,diagnostics:[diagnostic],media:null,destination:null},thumbnail:{category:'video',state:{status:'fallback',path:''}}}));
await history.change({action:'load'});
function App(){
 const [view,setView]=useState('History'),[jobs,setJobs]=useState(entries);
 fixture.entries=jobs;fixture.view=setView;fixture.update=()=>setJobs(current=>current.map(entry=>entry.id==='queue-0'?{...entry,percent:73,stage:'Downloading selected source: refreshed progress',download:{...entry.download!,revision:2,percent:73}}:entry));
 const action=(cmd:string,args?:unknown)=>fixture.calls.push({cmd,args});
 return <><nav aria-label="Fixture pages"><button onClick={()=>setView('History')}>History</button><button onClick={()=>setView('Queue')}>Queue</button></nav><main style={{height:'calc(100% - 48px)',margin:0,padding:20,overflow:'auto',containerType:'inline-size'}}><h1>{view}</h1>{view==='History'?<History/>:<QueueView entries={jobs} cancel={id=>action('cancel',id)} move={(id,direction)=>action('move',{id,direction})} remove={id=>action('remove',id)} clear={()=>action('clear')} open={(entry,folder)=>action('open',{id:entry.id,folder})}/>}</main><aside id="fixture-data-switch" style={{position:'fixed',bottom:0,left:0,background:'#333',color:'#fff',font:'11px system-ui',zIndex:10000}}>Fixture data: {['demo','worst','empty','one','many'].map(value=><button key={value} disabled={value===dataset} onClick={()=>location.search='data='+value}>{value==='demo'?'Demo data':value==='worst'?'Worst case':value==='many'?'500 rows':value}</button>)}</aside></>;
}
createRoot(document.getElementById('root')!).render(<App/>);fixture.loaded=true;
