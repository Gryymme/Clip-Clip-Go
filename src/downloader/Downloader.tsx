import Disclosure from '../components/Disclosure';
import {captureLoadedThumbnail} from './thumbnailSnapshot';
import {displayPath, displayPathText} from '../pathDisplay';
import {useState,type ReactNode} from 'react';
import {displayDuration} from '../converter/conversion';
import Icon from '../components/Icon';
import {SelectionCard} from '../converter/SelectionCard';
import {active,orderedSources,bestVideo,sourceChoices,sourceLabel,audioTrackLabel,audioVariants,bytes,contract,effectiveAudio,lossy,formatRule,type DownloadMedia,type DownloadSettings} from './model';
import type {DownloaderController} from './useDownloader';
import type {CompanionController} from '../companion/useCompanion';
import {receivedBrowserSource} from '../companion/types';
import BrowserSource from '../companion/BrowserSource';
import {useFeatureResult} from '../queue/session';
import {canRepeat} from '../queue/featureResults';

function Select({id,label,value,onChange,children,disabled=false,help}:{id:string;label:string;value:string|number;onChange:(v:string)=>void;children:ReactNode;disabled?:boolean;help?:string}){
 return <div className="download-field"><label className="field-label" htmlFor={id}>{label}</label><select id={id} value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} aria-describedby={help?`${id}-help`:undefined}>{children}</select>{help&&<p className="field-help" id={`${id}-help`}>{help}</p>}</div>;
}
const number=(v:string)=>v===''?null:Number(v);
function Thumbnail({url}:{url:string|null}){const [failed,setFailed]=useState(false);return <div className="file-preview">{url&&!failed?<img src={url} onLoad={e=>captureLoadedThumbnail(e.currentTarget)} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<Icon name="download"/>}</div>;}
export function DownloadStatus({controller:c}:{controller:DownloaderController}){
 const j=c.job;if(!j||!active(j)||j.stage==='inspecting')return null;
 const names:Record<string,string>={downloading:'Downloading',merging:'Merging',converting:'Converting',finalizing:'Finalizing',cancelling:'Cancelling'};
 const stream=j.stage==='downloading'&&j.stream&&j.streams?'Source '+j.stream+' of '+j.streams:null;
 const amount=j.percent===null?null:(j.progressKind==='estimated'?'About ':'')+Math.floor(j.percent)+'%'+(j.progressKind==='fragments'?' of fragments':'');
 return <section className="conversion-job workflow-section download-job process-status" aria-labelledby="download-status">
  <h2 id="download-status">Download progress</h2>
  <p className="job-message" data-phase={j.stage} role="status">{displayPathText(j.message)}</p>
  <progress max={100} value={j.percent??undefined} aria-label={(stream??names[j.stage]??'Download')+' progress'} aria-valuetext={j.percent===null?'Total unavailable':(j.progressKind==='estimated'?'Estimated ':'')+Math.floor(j.percent)+' percent'}/>
   <p className="field-help numeric-value download-progress-facts">{[stream,amount,j.bytes!==null?bytes(j.bytes)+(j.total!==null?' / '+(j.progressKind==='estimated'?'about ':'')+bytes(j.total):''):null,j.speed!==null?bytes(j.speed)+'/s':null].filter(Boolean).join(' · ')}</p>
   <div className="download-job-actions"><button type="button" className="button button-secondary button-destructive" disabled={j.stage==='cancelling'} onClick={()=>void c.cancel()}>{j.stage==='cancelling'?'Cancelling…':'Cancel'}</button></div>
  {j.destination&&<p className="download-path" dir="auto">{displayPath(j.destination)}</p>}
  {Boolean(j.diagnostics?.length)&&<Disclosure className="download-diagnostics field-help"><summary>Technical diagnostics</summary><ol>{j.diagnostics!.map((d,i)=><li key={i}><p>{d.stage} · {d.engine} · {d.exitCode===null?'no exit status':'exit '+d.exitCode}{d.selectedIds.length?' · formats '+d.selectedIds.join(', '):''}</p>{d.detail&&<pre>{displayPathText(d.detail)}</pre>}</li>)}</ol></Disclosure>}
 </section>;
}
function InspectionStatus({controller:c}:{controller:DownloaderController}){
 return <div className="inspection-status">
  <p role="status"><span className="inspection-spinner" aria-hidden="true"/>{c.cancellingInspection?'Cancelling…':'Fetching Media'}</p>
  <button type="button" className="button button-secondary button-destructive" aria-label="Cancel inspection"
   disabled={!c.inspectionJob||c.cancellingInspection} onClick={()=>void c.cancelInspection()}>Cancel</button>
 </div>;
}
export default function Downloader({controller:c,companion,onBrowserSetup}:{controller:DownloaderController;companion?:CompanionController;onBrowserSetup?:()=>void}){
 const result=useFeatureResult('Downloader');
 const source=c.inspection?.source, media=c.inspection?.media;
 const linkMedia=source?.kind==='link'?media:undefined;
 const candidate=companion?.status.candidate;
 const fetchingCandidateId=c.fetchingSource?.kind==='browser'?c.fetchingSource.candidateId:undefined;
 const browserFetching=fetchingCandidateId!==undefined;
 const browserCandidate=receivedBrowserSource(candidate,c.browserSource);
 const received=browserFetching&&browserCandidate?.id!==fetchingCandidateId?null:browserCandidate;
 const browserMedia=source?.kind==='browser'&&source.candidateId===received?.id?media:undefined;
 const disabled=c.busy||c.otherBusy;
 const repeat=canRepeat(result,c.operationKey);
 const downloadButton=<button type="button" className="button button-primary" disabled={disabled||!c.plan||Boolean(c.planError)} onClick={()=>void c.start()}>{c.pending?'Preparing…':(c.queueBusy?'Add to queue':`Download ${c.settings.format.toUpperCase()}`)+(repeat?' again':'')}</button>;
 const facts=(m:DownloadMedia)=><p className="file-facts"><span>{m.source}</span>{m.duration!=null&&<span>{displayDuration(m.duration)}</span>}</p>;
 return <div className="downloader">
  <section className="workflow-section download-link-card" aria-label="Media Link">
   <SelectionCard title={linkMedia?.title??'Media Link'} icon="download"
    description={linkMedia?undefined:'Inspect a page or direct link to detect video.'}
    preview={linkMedia&&<Thumbnail key={c.inspection!.id} url={linkMedia.thumbnail}/>}
    actions={linkMedia?downloadButton:<button form="download-link-form" className="button button-primary" disabled={disabled||!c.url.trim()||!c.capabilities} type="submit">Inspect link</button>}
    footer={c.fetchingSource?.kind==='link'?<InspectionStatus controller={c}/>:linkMedia&&<DownloadOptions key={c.inspection!.id} c={c} media={linkMedia}/>}>
    {linkMedia&&facts(linkMedia)}
    <form id="download-link-form" onSubmit={e=>{e.preventDefault();if(!linkMedia)void c.inspect();}}>
     <label className="sr-only" htmlFor="media-url">HTTP or HTTPS media URL</label>
     <input id="media-url" type="url" className="text-input" value={c.url} maxLength={8192} placeholder="https://…" disabled={disabled} onChange={e=>c.setUrl(e.target.value)} required autoComplete="off" spellCheck={false}/>
    </form>
   </SelectionCard>
   {!c.capabilities&&!c.error&&<p role="status" className="field-help">Checking bundled engines…</p>}
  </section>
  {(onBrowserSetup||received||browserFetching)&&<section className="workflow-section browser-entry" aria-label="Browser Companion">
   <SelectionCard title={browserMedia?.title??'Browser Companion'} icon="video"
    preview={browserMedia&&<Thumbnail key={c.inspection!.id} url={browserMedia.thumbnail}/>}
    actions={browserMedia?downloadButton:onBrowserSetup&&<button type="button" className="button button-secondary" onClick={onBrowserSetup}>Browser companion setup</button>}
    footer={browserFetching?<InspectionStatus controller={c}/>:browserMedia&&<DownloadOptions key={c.inspection!.id} c={c} media={browserMedia}/>}>
    {browserMedia&&facts(browserMedia)}
    {received&&<BrowserSource key={received.id} candidate={received} inspected={Boolean(browserMedia)} disabled={disabled||!c.capabilities}
     onInspect={candidate?.id===received.id&&!browserMedia?()=>void c.inspectBrowser(received.id):undefined}
     onDismiss={candidate?.id===received.id&&!browserMedia?()=>void companion!.dismiss(received.id):undefined}/>}
    {!received&&companion&&<span className="connection-pill" role="status" data-connected={companion.status.phase==='connected'}>{companion.status.phase==='connected'?'Connected to extension':'Not connected to extension'}</span>}
   </SelectionCard>
  </section>}
  {c.error&&<div className="process-status" role="alert"><p className="selection-error">{displayPathText(c.error)}</p></div>}
  {c.capabilities&&<Disclosure className="engine-details field-help"><summary>Supported links and engines</summary><p>yt-dlp {c.capabilities.ytDlp} · Deno {c.capabilities.deno} · bundled FFmpeg / FFprobe</p><p>Site support varies. One completed item at a time. No playlists, live streams, login/cookie imports, DRM bypass or automatic engine updates.</p></Disclosure>}
 </div>;
}
function DownloadOptions({c,media:m}:{c:DownloaderController;media:DownloadMedia}){
 const s=c.settings,disabled=c.busy||c.otherBusy;
 const v=bestVideo(m,s),rule=formatRule(s.format),audio=effectiveAudio(s,c.capabilities?.encoders??[]),hasAudio=s.mode==='audio'||s.keepAudio;
 const sources=sourceChoices(m),streams=orderedSources(m.formats);
 const patch=(p:Partial<DownloadSettings>)=>c.change(p);
 const encoderLabel=(id:string)=>contract.encoders.find(e=>e.id===id)?.label??id;
 const encoders=(ids:string[])=>ids.map(id=><option key={id} value={id} disabled={!c.capabilities?.encoders.includes(id)}>{encoderLabel(id)}{!c.capabilities?.encoders.includes(id)?' · unavailable in bundled FFmpeg':''}</option>);
 return <div className="download-options">
 <h3>Output Format</h3>
 <div className="download-fields"><Select id="download-mode" label="Save as" value={s.mode} onChange={mode=>patch({mode:mode as 'video'|'audio'})} disabled={disabled}><option value="video" disabled={!m.formats.some(f=>f.video)}>Video{!m.formats.some(f=>f.video)?' · no video source':''}</option><option value="audio" disabled={!m.formats.some(f=>f.audio||f.uncertain)}>Audio{!m.formats.some(f=>f.audio||f.uncertain)?' · no reported audio source':''}</option></Select>
 <Select id="download-format" label={s.mode==='video'?'Container':'Audio format'} value={s.format} onChange={format=>patch({format})} disabled={disabled}>{contract.containers.filter(f=>(f.video.length>0)===(s.mode==='video')).map(f=><option key={f.id} value={f.id} disabled={!f.audio.some(e=>c.capabilities?.encoders.includes(e))||(s.mode==='video'&&!f.video.some(e=>c.capabilities?.encoders.includes(e)))}>{f.id.toUpperCase()}</option>)}</Select>
 {s.mode==='video'&&<Select id="source-quality" label="Source quality" value={s.videoSource} onChange={videoSource=>patch({videoSource})} disabled={disabled} ><option value="best">Best available{v?` · ${sourceLabel(v)}`:''}</option>{sources.map(f=><option value={f.id} key={f.id}>{sourceLabel(f)}</option>)}{s.videoSource!=='best'&&!sources.some(f=>f.id===s.videoSource)&&v&&<option value={v.id}>{sourceLabel(v)} · stream {v.id}</option>}</Select>}
 {s.mode==='video'&&m.formats.some(f=>f.audio||f.uncertain)&&<Select id="audio-setting" label="Audio setting" value={s.keepAudio?'keep':'mute'} disabled={disabled} onChange={value=>patch({keepAudio:value==='keep'})}>
   <option value="keep">Keep audio</option>
   <option value="mute">Mute audio</option>
 </Select>}
 {(m.audioTracks?.length??0)>1&&hasAudio&&<Select id="audio-track" label="Audio track" value={s.audioTrack??m.defaultAudioTrack??''} onChange={audioTrack=>patch({audioTrack})} disabled={disabled}>{m.audioTracks!.map(track=><option key={track.id} value={track.id}>{audioTrackLabel(track,m.audioTracks)}</option>)}</Select>}
 </div>
 <Disclosure className="download-advanced"><summary>Advanced source selection</summary><div className="download-fields">{s.mode==='video'&&<Select id="exact-video" label="Video stream" value={s.videoSource} onChange={videoSource=>patch({videoSource})} disabled={disabled}><option value="best">Best available</option>{streams.filter(f=>f.video).map(f=><option key={f.id} value={f.id}>{sourceLabel(f)} · {f.vcodec??'codec unknown'} · {f.id}</option>)}</Select>}
 <Select id="exact-audio" label="Audio source" value={s.audioSource} onChange={audioSource=>patch({audioSource})} disabled={disabled||!hasAudio}><option value="auto">Automatic · within selected track</option>{orderedSources(audioVariants(m,s)).map(f=><option key={f.id} value={f.id}>{f.acodec??'Codec unknown'} · {f.bitrate?`${Math.round(f.bitrate)} kb/s total`:'bitrate unknown'} · {f.id}{f.video?' · includes video':''}</option>)}</Select></div>
 <div className="download-streams" role="region" aria-label="Reported source stream details" tabIndex={0}><table><caption>Reported streams ({m.formats.length})</caption><thead><tr><th>ID</th><th>Media</th><th>Codecs</th><th>Bitrate</th><th>Size</th></tr></thead><tbody>{streams.map(f=><tr key={f.id}><td>{f.id}</td><td>{sourceLabel(f)}</td><td>{[f.vcodec,f.acodec].filter(Boolean).join(' / ')||'Unknown'}</td><td>{f.bitrate?`${Math.round(f.bitrate)} kb/s`:'Unknown'}</td><td>{f.size!==null&&f.approximateSize?'About ':''}{bytes(f.size)}</td></tr>)}</tbody></table></div></Disclosure>
 <Disclosure className="download-advanced"><summary>Advanced output settings</summary><div className="download-fields">{s.mode==='video'&&<>
 <Select id="output-resolution" label="Resolution" value={s.resolution??''} onChange={value=>patch({resolution:number(value)})} disabled={disabled} help="Aspect ratio is preserved; dimensions are rounded down when required by the encoder."><option value="">Original resolution</option>{contract.resolutions.map(h=><option key={h} value={h} disabled={!v?.height||h>v.height}>{h}p{!v?.height?' · source resolution unknown':h>v.height?' · exceeds source':''}</option>)}</Select>
 <Select id="output-fps" label="Frame rate" value={s.fps??''} onChange={value=>patch({fps:number(value)})} disabled={disabled} help="Increasing frame rate duplicates frames; it cannot recover detail. Interpolation is not used."><option value="">Original frame rate</option>{contract.frameRates.map(f=><option key={f} value={f}>{f} fps{v?.fps&&f>v.fps?' · duplicates frames':''}</option>)}</Select>
 <Select id="video-encoder" label="Video encoding" value={s.videoEncoder} onChange={videoEncoder=>patch({videoEncoder})} disabled={disabled}><option value="auto">Auto · copy if compatible</option>{encoders(rule?.video??[])}</Select>
 <Select id="video-quality" label="Video quality mode" value={s.quality} onChange={quality=>patch({quality,videoKbps:quality==='bitrate'?2500:null})} disabled={disabled} help="Preserve copies compatible streams. If encoding is needed, it uses the balanced preset."><option value="preserve">Preserve source where possible</option><option value="high">High quality</option><option value="balanced">Balanced quality</option><option value="small">Smaller file</option><option value="bitrate">Target bitrate</option></Select>
 {s.quality==='bitrate'&&<div><label className="field-label" htmlFor="video-bitrate">Video target bitrate (kb/s)</label><input id="video-bitrate" className="text-input" type="number" min={100} max={100000} step={1} value={s.videoKbps??''} onChange={e=>patch({videoKbps:number(e.target.value)})} disabled={disabled}/><p className="field-help">100–100000 kb/s. The achieved average and final size can vary.</p></div>}
 </>}
 {hasAudio&&<>
 <Select id="audio-encoder" label="Audio codec" value={s.audioEncoder} onChange={audioEncoder=>patch({audioEncoder})} disabled={disabled}><option value="auto">Auto · copy if compatible</option>{encoders(rule?.audio??[])}</Select>
 {lossy(audio)&&<><Select id="audio-bitrate" label="Audio bitrate" value={s.audioKbps===null?'':contract.audioBitrates.includes(s.audioKbps)?s.audioKbps:'custom'} onChange={value=>patch({audioKbps:value==='custom'?193:number(value)})} disabled={disabled}><option value="">Preserve / compatible default</option>{contract.audioBitrates.map(b=><option key={b} value={b}>{b} kb/s</option>)}<option value="custom">Custom</option></Select>{s.audioKbps!==null&&<div><label className="field-label" htmlFor="custom-audio-bitrate">Target audio bitrate (kb/s)</label><input id="custom-audio-bitrate" className="text-input" type="number" min={6} max={512} step={1} value={s.audioKbps} onChange={e=>patch({audioKbps:e.target.value===''?0:Number(e.target.value)})} disabled={disabled}/></div>}</>}
 <Select id="audio-rate" label="Sample rate" value={s.sampleRate??''} onChange={value=>patch({sampleRate:number(value)})} disabled={disabled} help={audio==='libopus'?'Opus uses 48000 Hz. Choose that explicitly when encoding from a different source rate.':undefined}><option value="">Same as source</option>{contract.sampleRates.map(r=><option key={r} value={r} disabled={audio==='libopus'&&r!==48000||audio==='libmp3lame'&&r>48000}>{r.toLocaleString()} Hz{audio==='libopus'&&r!==48000||audio==='libmp3lame'&&r>48000?' · incompatible':''}</option>)}</Select>
 <Select id="audio-channels" label="Channels" value={s.channels??''} onChange={value=>patch({channels:number(value)})} disabled={disabled}><option value="">Same as source</option><option value="1">Mono</option><option value="2">Stereo</option></Select>
 </>}
 </div></Disclosure>
 {c.planError&&<p className="selection-error" role="alert">{displayPathText(c.planError)}</p>}
 <div className="download-plan" aria-live="polite">
  {c.planning&&<p className="field-help">Checking output settings…</p>}
  {c.plan&&(c.plan.uncertain||s.mode==='video'&&v&&(!v.height||!v.fps))&&<p className="field-help">Some source details aren't available yet. The downloaded streams will be checked.</p>}
 </div>
 </div>;
}
