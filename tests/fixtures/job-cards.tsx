// Isolated headless-only fixture. This entry is never imported by the desktop app.
import React,{useReducer,useState} from 'react';
import {createRoot} from 'react-dom/client';
import History from '../../src/history/History';
import {history} from '../../src/history/store';
import type {HistoryRecord} from '../../src/history/model';
import {QueueView} from '../../src/queue/JobList';
import Queue from '../../src/queue/Queue';
import type {Entry, TaskType} from '../../src/queue/scheduler';
import FeatureResult from '../../src/queue/FeatureResult';
import {featureResults,queue} from '../../src/queue/session';
import Converter from '../../src/converter/Converter';
import ImagesToPdf from '../../src/converter/ImagesToPdf';
import MergePdf from '../../src/converter/MergePdf';
import {SignPdfPage} from '../../src/sign-pdf/SignPdfPage';
import {initialSelection,selectionReducer} from '../../src/converter/selection';
import {initialSize, type PageSize} from '../../src/converter/pageSize';
import {engineFormats} from '../../src/converter/conversion';
import {moveImage} from '../../src/converter/pdf';
import type {ConversionController} from '../../src/converter/useConversion';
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
const files=new Map<number,string>();
let historyRemoval:HistoryRecord[]|null=null;
const fixture={calls:[] as {cmd:string;args:unknown}[],entries:[] as Entry[],update:()=>{},view:(value:string)=>{},loaded:false,
 historyEnabled:true, recycleFails:false, files, fileExists:(id:number)=>files.has(id)};
(window as any).fixture=fixture;
(window as any).queueState=queue.getSnapshot;
(window as any).seedQueueRemoval=async(name:string,publicationId?:number)=>{
 fixture.historyEnabled=false;
 await history.change({action:'load'});
 const destination=String.raw`\\?\C:\Fixture outputs`+'\\'+name;
 if(publicationId!=null)fixture.files.set(publicationId,destination);
 return queue.submit({type:'Converter',title:name,source:name,destination}, {run:async(_signal,update)=>{
  update({stage:'Published fixture',percent:null,destination,publicationId});
 }});
};
(window as any).seedHistoryRemoval=async()=>{
 await (window as any).seedQueueRemoval('From History.ico',33);
 const path=files.get(33)!;
 historyRemoval=[{...base,id:'history-removal',task:'Converter',status:'completed',title:'From History.ico',output:path,publishedFiles:[{path,size:1,modified:1}]}];
 fixture.historyEnabled=true;
 await history.change({action:'load'});
};
(window as any).runFeatureJob=(type:TaskType,name:string)=>queue.submit({
 type,title:'Two PDFs',source:'C:\\Fixture\\input.pdf',destination:`C:\\Fixture\\${name}`,
},{run:(signal,update)=>new Promise((resolve,reject)=>{
 (window as any).featureWork={signal,update,complete:resolve,fail:()=>reject(Error('Fixture output failed.'))};
})});
(window as any).showFeatureResult=(status:'completed'|'failed',type:TaskType='Merge PDF',operationKey?:string)=>featureResults.accept({
 id:status, type, status, title:'100 PDFs', source:'C:\\Fixture\\source.pdf', operationKey,
 destination:status==='completed'?'C:\\Fixture\\Ordered report.pdf':'C:\\Fixture\\planned.pdf',
 stage:status==='completed'?'Output saved':'Choose a different destination.', percent:null,
});
(window as any).__TAURI_INTERNALS__={async invoke(cmd:string,args:{output?:string;publicationId?:number;path?:string}={}){
 fixture.calls.push({cmd,args});
 if(cmd==='history_change')return {records:fixture.historyEnabled?(historyRemoval??selected):[],enabled:fixture.historyEnabled};
 if(cmd==='history_thumbnail_cache')return [];
 if(cmd==='history_open')return null;
 if(cmd==='open_queue_output')return null;
 if(cmd==='queue_destination_folder')return args.path==='C:\\Fixture\\active plan.pdf';
 if(cmd==='history_removal_paths')return historyRemoval?.[0]?.publishedFiles?.map(file=>file.path)??[];
 if(cmd==='history_delete'&&historyRemoval?.length){
  if(fixture.recycleFails)throw Error('Could not recycle output. Close the file and try again.');
  historyRemoval=[];
  fixture.files.delete(33);
  return 33;
 }
 if(cmd==='queue_removal_paths'||cmd==='queue_delete_output'){
  const path=fixture.files.get(args.publicationId!);
  if(!path||path!==args.output)throw Error('Fixture could not validate this publication.');
  if(cmd==='queue_removal_paths')return [path];
  if(fixture.recycleFails)throw Error('Could not recycle output. Close the file and try again.');
  fixture.files.delete(args.publicationId!);
  return null;
 }
 throw Error('Fixture refuses native action: '+cmd);
}};
const statuses=['running','waiting','waiting','cancelling','completed','failed','cancelled','completed'] as const;
const entries:Entry[]=statuses.map((status,i)=>({id:'queue-'+i,type:i%2?'Converter':'Downloader',title:i===0?'Portfolio interview original audio.webm':i===1?records[1].title:i===6?'J':'Configured job '+i,source:base.source,destination:status==='completed'&&i!==7?'C:\\Fixture outputs\\final.webm':'',status,stage:status==='running'?'Downloading selected source…':status==='cancelling'?'Cancelling and cleaning up…':status==='failed'?'The job failed. Choose a different destination.':status==='waiting'?'Waiting for processing slot.':'Output saved and validated.',error:status==='failed'?'The job failed. Choose a different destination.':undefined,percent:status==='running'?25:null,summary:base.summary,download:{id:i,revision:1,stage:'downloading',message:'Downloading selected source…',percent:25,bytes:1024,total:4096,speed:2048,eta:3,stream:1,streams:2,diagnostics:[diagnostic],media:null,destination:null},thumbnail:{category:'video',state:{status:'fallback',path:''}}}));
await history.change({action:'load'});
const noop=()=>{};
function FileWorkflow({view}:{view:string}){
 const extension=view==='Images to PDF'||view==='Converter'?'png':'pdf';
 const makeFiles=(length:number)=>Array.from({length},(_,i)=>{
  const name=i===0?'最終版_<review>_'+ 'ApprovedRevision'.repeat(9)+'.'+extension:`Document ${i+1}.${extension}`;
  return {name,path:'C:\\Fixture\\'+name,pages:1,sizeBytes:'1024'};
 });
 const [files,setFiles]=useState(()=>makeFiles(100));
 const [selection,dispatch]=useReducer(selectionReducer, {...initialSelection,file:{...files[0],format:'png',category:'image'},output:'jpg'});
 const [pageSize,setPageSize]=useState<PageSize>('a4'), [staged,setStaged]=useState(true), [customSize,setCustomSize]=useState(initialSize);
 const [hasText,setHasText]=useState(true);
 (window as any).selectConverterInput=(format:string, extractable=true)=>{
  const name='Fixture input.'+format;
  dispatch({type:'start'});dispatch({type:'selected',file:{name,path:'C:\\Fixture\\'+name,sizeBytes:'4096'}});
  setHasText(extractable);
 };
 (window as any).setInvalidCustomWidth=()=>setCustomSize(previous=>({...previous,width:NaN,widthDraft:'0'}));
 (window as any).setFileCount=(count:number)=>{
  if(view==='Converter'&&count){
   dispatch({type:'start'});
   dispatch({type:'selected',file:makeFiles(1)[0]});
  }else if(view==='Converter')dispatch({type:'remove'});
  else setFiles(makeFiles(count));
 };
 const move=(index:number,direction:-1|1)=>setFiles(current=>moveImage(current,index,direction));
 const remove=(index:number)=>setFiles(current=>current.filter((_,i)=>i!==index));
 const file=files[0], draft={staged,editorOpen:false,exporting:false};
 const paths=files.map(file=>file.path);
 const signKey=file?.path;
 const operationKeys={
  Converter:selection.file?JSON.stringify([selection.file.path,selection.output]):undefined,
  'Images to PDF':JSON.stringify([paths,pageSize]),
  'Merge PDF':JSON.stringify(paths),
 };
 (window as any).operationKey=view==='Sign PDF'?signKey:operationKeys[view as keyof typeof operationKeys];
 (window as any).setStaged=setStaged;
 const conversion={
  images:files, mergeFiles:files, mergePages:files.length, canMerge:files.length>1, canConvert:Boolean(selection.file),
  pageSize,setPageSize,operationKeys,customSize,setCustomSize, preview:{state:{status:'idle',path:file?.path??''}},
  engine:{ready:true},formats:engineFormats.map(format=>({format,available:true})),availability:{reason:'Measured output capabilities.'},
  media:{duration:10,video:{index:0},audio:{index:1}},image:{width:48,height:48,format:'png',hasAlpha:true},
  pdf:{pages:4,hasText},pdfPages:'99',rangeError:'Choose pages between 1 and 4.',setPdfPages:noop,
  gifOptions:{maxEdge:480,fps:15},gifSize:{width:480,height:270},setGifOptions:noop,
  moveImage:move,moveMergeFile:move,removeImage:remove,removeMergeFile:remove,
  failImagePreview:noop,chooseImages:noop,chooseMergeFiles:noop,start:noop,startImagePdf:noop,startMerge:noop,
 } as unknown as ConversionController;
 const result=<FeatureResult type={view as TaskType}/>;
 if(view==='Merge PDF')return <>{result}<MergePdf conversion={conversion} selecting={false}/></>;
 if(view==='Images to PDF')return <>{result}<ImagesToPdf conversion={conversion} selecting={false}/></>;
 if(view==='Sign PDF')return <>{result}<SignPdfPage selection={{file,draft,operationKey:signKey,working:null,submittedId:null,choose:async()=>{},exportPdf:async()=>{},remove:async()=>{},open:async()=>{}}}/></>;
 return <>{result}<Converter state={selection} dispatch={dispatch} busy={{current:false}} conversion={conversion}/></>;
}
function App(){
 const [view,setView]=useState('History'),[jobs,setJobs]=useState(entries);
 fixture.entries=jobs;fixture.view=setView;fixture.update=()=>setJobs(current=>current.map(entry=>entry.id==='queue-0'?{...entry,percent:73,stage:'Downloading selected source: refreshed progress',download:{...entry.download!,revision:2,percent:73}}:entry));
 const action=(cmd:string,args?:unknown)=>fixture.calls.push({cmd,args});
 return <><nav aria-label="Fixture pages"><button onClick={()=>setView('History')}>History</button><button onClick={()=>setView('Queue')}>Queue</button></nav><main style={{height:'calc(100% - 48px)',margin:0,padding:20,overflow:'auto',containerType:'inline-size'}}><h1>{view}</h1>{view==='History'?<History/>:view==='Queue deletion'?<Queue/>:view==='Queue'?<QueueView entries={jobs} cancel={id=>action('cancel',id)} move={(id,direction)=>action('move',{id,direction})} remove={id=>action('remove',id)} clear={()=>action('clear')} open={(entry,folder)=>action('open',{id:entry.id,folder})}/>:<FileWorkflow key={view} view={view}/>}</main><aside id="fixture-data-switch" style={{position:'fixed',bottom:0,left:0,background:'#333',color:'#fff',font:'11px system-ui',zIndex:10000}}>Fixture data: {['demo','worst','empty','one','many'].map(value=><button key={value} disabled={value===dataset} onClick={()=>location.search='data='+value}>{value==='demo'?'Demo data':value==='worst'?'Worst case':value==='many'?'500 rows':value}</button>)}</aside></>;
}
createRoot(document.getElementById('root')!).render(<App/>);fixture.loaded=true;
