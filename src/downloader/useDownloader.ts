import {loadedThumbnail} from './thumbnailSnapshot';
import {featureResults, useQueue, queue, submitDownload} from '../queue/session';
import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {nativeError} from '../converter/conversion';
import {selectDownloadOutput,type DownloadDestination} from './destination';
import {active,mergeJob,initialSettings,inspectionSettings,changeSettings,settingsError,urlError,contract,defaultName,type DownloadSettings,type DownloadJob,type DownloadPlan,type Capabilities} from './model';
import {sourceIsCurrent, type DownloadInspection, type InspectionSource} from './source';

export function useDownloader(engineReady:boolean, pendingCandidateId?:string){
 const [url,setUrl]=useState(''),[job,setJob]=useState<DownloadJob|null>(null),[retrieved,setInspection]=useState<DownloadInspection|null>(null);
 const [startingInspection,setStartingInspection]=useState<InspectionSource|null>(null);
 const [cancellingInspectionId,setCancellingInspectionId]=useState<number|null>(null);
 const request=useRef<{id:number;source:InspectionSource}|null>(null);
 const lastHandled=useRef<number>(0);
 const browserAttempt=useRef<string|null>(null);
 const inspection=retrieved&&retrieved.id===job?.id&&sourceIsCurrent(retrieved.source,url,pendingCandidateId)?retrieved:null;
 const inspectionJob = job && active(job) && request.current?.id === job.id ? job : null;
 const cancellingInspection = inspectionJob!==null&&(inspectionJob.stage==='cancelling'||inspectionJob.id===cancellingInspectionId);
 const loadingSource = startingInspection ?? (inspectionJob && request.current?.source);
 const fetchingSource = loadingSource && sourceIsCurrent(loadingSource,url,pendingCandidateId) ? loadingSource : null;
 const currentSelection=useRef({url,pendingCandidateId});
 currentSelection.current={url,pendingCandidateId};
 const [settings,setSettings]=useState(initialSettings),[capabilities,setCapabilities]=useState<Capabilities|null>(null),[error,setError]=useState<string|null>(null),[pending,setPending]=useState(false),[name,setName]=useState('media'),[plan,setPlan]=useState<DownloadPlan|null>(null),[planning,setPlanning]=useState(false),[planError,setPlanError]=useState<string|null>(null);
 const explicitVideoFormat=useRef<string|null>(null);
 const lock=useRef(false),initial=useRef<Promise<DownloadJob|null>|null>(null),capRequest=useRef<Promise<Capabilities>|null>(null),revision=useRef(0);
 const [plannedKey,setPlannedKey]=useState<string|null>(null);
 const planKey=inspection?JSON.stringify([inspection.id,settings]):null;
 const visiblePlan=planKey===plannedKey?plan:null;
 const busy=pending||active(job);
 const [submittedId,setSubmittedId]=useState<string>();
 const entries=useQueue(), lastEntry=entries.find(e=>e.id===submittedId)??[...entries].reverse().find(e=>e.type==='Downloader');
 const queueBusy=entries.some(e=>['running','cancelling'].includes(e.status));
 const otherBusy=false;
 const outputEntry=entries.find(e=>e.download&&['running','cancelling'].includes(e.status))??[...entries].reverse().find(e=>e.download);
 const outputJob=outputEntry?.status==='cancelling'&&outputEntry.download?{...outputEntry.download,stage:'cancelling',message:'Cancelling and cleaning up…',percent:null}:outputEntry?.download;
 useEffect(()=>{let live=true;initial.current??=invoke<DownloadJob|null>('download_status');initial.current.then(j=>{if(live)setJob(old=>mergeJob(old,j));}).catch(()=>{});return()=>{live=false;};},[]);
 useEffect(()=>{if(!engineReady)return;let live=true;capRequest.current??=invoke<Capabilities>('download_capabilities');capRequest.current.then(c=>{if(live){if(JSON.stringify(c.contract)!==JSON.stringify(contract)){// Object key ordering differs across the IPC serializer; compare canonical data.
 const canonical=(x:unknown):string=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
 if(canonical(c.contract)!==canonical(contract)){setError('Downloader settings do not match this app version. Repair ClipClipGO.');return;}}
 setCapabilities(c);}}).catch(cause=>{if(live)setError(nativeError(cause));});return()=>{live=false;};},[engineReady]);
 useEffect(()=>{if(!active(job))return;let live=true;let timer:ReturnType<typeof setTimeout>;async function poll(){try{const next=await invoke<DownloadJob|null>('download_status');if(live){setJob(old=>mergeJob(old,next));setError(null);}}catch(cause){if(live)setError(nativeError(cause));}if(live)timer=setTimeout(poll,350);}void poll();return()=>{live=false;clearTimeout(timer);};},[job?.id,active(job)]);
 useEffect(()=>{
  const candidate=job?.browserSource;
  if(!candidate||active(job))return;
  const timer=setTimeout(()=>{
   setInspection(old=>old?.id===job!.id?null:old);
   if(!pendingCandidateId||pendingCandidateId===candidate.id)setError('Browser source expired. Detect and send it again.');
   setJob(old=>old?.id===job!.id?{...old,browserSource:null}:old);
  },Math.max(0,candidate.expiresAt-Date.now()));
  return()=>clearTimeout(timer);
 },[job?.id,job?.stage,job?.browserSource?.expiresAt,pendingCandidateId]);
 useEffect(()=>{
  if(!job||request.current?.id!==job.id||lastHandled.current===job.id)return;
  const {source}=request.current;
  if(job.stage==='failed'){
   lastHandled.current=job.id;
   if(sourceIsCurrent(source,url,pendingCandidateId))featureResults.fail('Downloader',job.message);
  }
  if(job.stage==='ready'&&job.media){
   lastHandled.current=job.id;
   if(source.kind==='browser'&&(!job.browserSource||job.browserSource.expiresAt<=Date.now()))return;
   setInspection({id:job.id,media:job.media,source});
   setName(defaultName(job.media.title));explicitVideoFormat.current=null;
   setSettings(inspectionSettings(job.media));
  }
 },[job?.id,job?.stage,pendingCandidateId,url]);
 const localError=inspection&&capabilities?settingsError(settings,inspection.media,capabilities.encoders):null;
 useEffect(()=>{
  const current=++revision.current;
  setPlan(null);setPlanError(null);
  if(!inspection||!capabilities||localError||busy){setPlanning(false);return;}
  setPlanning(true);
  const timer=setTimeout(()=>{
   invoke<DownloadPlan>('plan_download',{inspectionId:inspection.id,settings}).then(p=>{
    if(current!==revision.current)return;
    if(settings.mode==='video'&&!explicitVideoFormat.current&&p.recommendedFormat&&p.recommendedFormat!==settings.format){
     setSettings(s=>s===settings?{...s,format:p.recommendedFormat!}:s);
     return;
    }
    setPlan(p);setPlannedKey(planKey);
   }).catch(cause=>{
    if(current!==revision.current)return;
    const message=nativeError(cause);
    setPlanError(message);
    featureResults.fail('Downloader',message,{title:inspection.media.title,source:inspection.media.source});
   }).finally(()=>{if(current===revision.current)setPlanning(false);});
  },120);
  return()=>{revision.current++;clearTimeout(timer);};
 },[inspection,settings,capabilities,localError,busy]);
 async function inspectSource(source:InspectionSource){
  if(lock.current||busy||otherBusy||!capabilities)return;
  lock.current=true;
  setStartingInspection(source);setPending(true);setError(null);setInspection(null);setPlan(null);
  try{
   const next=source.kind==='link'
    ? await invoke<DownloadJob>('inspect_download',{url:source.url})
    : await invoke<DownloadJob>('inspect_browser_download',{id:source.candidateId});
   request.current={id:next.id,source};
   setJob(old=>mergeJob(old,next));
  }catch(cause){
   const current=currentSelection.current;
   if(sourceIsCurrent(source,current.url,current.pendingCandidateId))featureResults.fail('Downloader',nativeError(cause));
  }
  finally{lock.current=false;setPending(false);setStartingInspection(null);}
 }
 function inspect(){
  const invalid=urlError(url);
  if(invalid){featureResults.fail('Downloader',invalid);return;}
  return inspectSource({kind:'link',url:url.trim()});
 }
 const inspectBrowser=(id:string)=>inspectSource({kind:'browser',candidateId:id});
 useEffect(()=>{
  if(!pendingCandidateId||browserAttempt.current===pendingCandidateId||!capabilities||busy||lock.current)return;
  browserAttempt.current=pendingCandidateId;
  void inspectBrowser(pendingCandidateId);
 },[pendingCandidateId,capabilities,busy]);
 function change(patch:Partial<DownloadSettings>){if(busy)return;setSettings(s=>{if(patch.format&&(patch.mode??s.mode)==='video')explicitVideoFormat.current=patch.format;const next=changeSettings(s,patch,capabilities?.encoders??[]);return patch.mode==='video'&&explicitVideoFormat.current?{...next,format:explicitVideoFormat.current}:next;});}
 async function start(){
  if(lock.current||busy||!inspection||!visiblePlan||localError)return;
  const input={inspectionId:inspection.id,settings,title:inspection.media.title,source:inspection.media.source,name,thumbnail:loadedThumbnail(inspection.media.thumbnail)};
  lock.current=true;setPending(true);setError(null);
  try{
   const selected=await selectDownloadOutput(input,(suggested,format)=>invoke<DownloadDestination|null>('choose_download_folder',{suggested,format}));
   if(!selected)return;
   setName(selected.name);
   setSubmittedId(await submitDownload(selected.inspectionId,selected.settings,selected.name,selected.title,selected.source,input.thumbnail));
  }catch(cause){featureResults.fail('Downloader',nativeError(cause),input);}finally{lock.current=false;setPending(false);}
 }
 async function cancelInspection(){
  if(!inspectionJob||cancellingInspection)return;
  const {id}=inspectionJob;
  setCancellingInspectionId(id);
  try{await invoke('cancel_download',{id});}catch(cause){
   setCancellingInspectionId(current=>current===id?null:current);
   const activeRequest=request.current, current=currentSelection.current;
   if(activeRequest?.id===id&&sourceIsCurrent(activeRequest.source,current.url,current.pendingCandidateId))setError(nativeError(cause));
  }
 }
 return {browserSource:job?.browserSource,queueBusy,lastEntry,url,setUrl,job:outputJob??null,inspection,settings,change,capabilities,error,pending,busy,otherBusy,plan:visiblePlan,planning,planError:localError??planError,inspect,inspectBrowser,start,
  operationKey:planKey??undefined,fetchingSource,inspectionJob,cancellingInspection,cancelInspection,cancel:()=>{if(outputEntry)queue.cancel(outputEntry.id);}};
}
export type DownloaderController=ReturnType<typeof useDownloader>;
