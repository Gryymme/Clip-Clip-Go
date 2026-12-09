import type {BrowserCandidate} from '../companion/types';
import compatibility from '../../src-tauri/src/downloader/compatibility.json' with {type:'json'};
export const contract = compatibility;
export interface AudioTrack {id:string;language:string|null;name:string|null;original:boolean;isDefault:boolean;descriptive:boolean;dubbed:boolean}
export interface SourceFormat { id:string; ext:string; video:boolean; audio:boolean; uncertain:boolean; vcodec:string|null; acodec:string|null; width:number|null; height:number|null; fps:number|null; bitrate:number|null; size:number|null; approximateSize:boolean; sampleRate:number|null; channels:number|null; audioTrack?:string|null }
export interface DownloadMedia {title:string; source:string; thumbnail:string|null; duration:number|null; formats:SourceFormat[];audioTracks?:AudioTrack[];defaultAudioTrack?:string|null}
export interface DownloadSettings {mode:'video'|'audio'; format:string; videoSource:string; audioSource:string; audioTrack:string|null; resolution:number|null; fps:number|null; videoEncoder:string; quality:string; videoKbps:number|null; keepAudio:boolean; audioEncoder:string; audioKbps:number|null; sampleRate:number|null; channels:number|null}
export interface DownloadPlan {recommendedFormat?:string|null;sources:string[]; videoSource:string|null; audioSource:string|null;audioTrack?:AudioTrack|null; videoEncoder:string|null; audioEncoder:string|null; copyVideo:boolean; copyAudio:boolean; conversion:boolean; merge:boolean; uncertain:boolean; summary:string}
export interface DownloadDiagnostic {stage:string; engine:string; exitCode:number|null; selectedIds:string[]; detail:string}
export interface DownloadJob {id:number; revision:number; stage:string; message:string; percent:number|null; bytes:number|null; total:number|null; speed:number|null; eta:number|null; stream:number|null; streams:number|null; progressKind?:string|null; diagnostics?:DownloadDiagnostic[]; browserSource?:BrowserCandidate|null; media:DownloadMedia|null; destination:string|null; publicationId?:number|null}
export interface Capabilities {encoders:string[]; ytDlp:string; deno:string; contract:typeof contract}
export const initialSettings:DownloadSettings={mode:'video',format:'mp4',videoSource:'best',audioSource:'auto',audioTrack:null,resolution:null,fps:null,videoEncoder:'auto',quality:'preserve',videoKbps:null,keepAudio:true,audioEncoder:'auto',audioKbps:null,sampleRate:null,channels:null};
export function inspectionSettings(media:DownloadMedia):DownloadSettings {
 const video=media.formats.some(f=>f.video);
 return {...initialSettings,mode:video?'video':'audio',format:video?'mp4':'mp3',audioTrack:media.defaultAudioTrack??null,keepAudio:media.formats.some(f=>f.audio||f.uncertain)};
}
function trackLanguage(track:AudioTrack){
 try{
  if(!track.language||/^(und|zxx|unknown)$/i.test(track.language))return 'Unknown language';
  const tag=new Intl.Locale(track.language.replace(/-desc$/i,'').replaceAll('_','-'));
  const language=new Intl.DisplayNames(['en'],{type:'language'}).of(tag.language)??tag.language;
  return `${language}${tag.script?` (${new Intl.DisplayNames(['en'],{type:'script'}).of(tag.script)??tag.script})`:''}${tag.region?` (${tag.region})`:''}`;
 }catch{return 'Unknown language';}
}
function conciseTrackName(track:AudioTrack){
 let name=track.name?.replace(/\s*\((?:original|default|dub(?:bed)?)\)\s*/gi,' ').replace(/(?:^|\s+)(?:original|default|dub(?:bed)?)$/i,'').trim()??'';
 try{
  if(track.language){
   const tag=new Intl.Locale(track.language.replace(/-desc$/i,'').replaceAll('_','-'));
   const names=['en',tag.language].flatMap(locale=>{const display=new Intl.DisplayNames([locale],{type:'language'});return [display.of(tag.baseName),display.of(tag.language)];}).filter((s):s is string=>Boolean(s)).sort((a,b)=>b.length-a.length);
   for(const language of names){if(name.toLowerCase()===language.toLowerCase()){name='';break;}if(name.toLowerCase().startsWith(language.toLowerCase())&&/^[\s(∙·—–:-]/u.test(name.slice(language.length))){name=name.slice(language.length).replace(/^[\s(∙·—–:-]+|[\s)]+$/gu,'');break;}}
   if(tag.region&&(name.toUpperCase()===tag.region||['en',tag.language].some(locale=>new Intl.DisplayNames([locale],{type:'region'}).of(tag.region!)?.toLowerCase()===name.toLowerCase())))name='';
  }
 }catch{/* A source-supplied name may still distinguish tracks with unknown language. */}
 return name.length>80?name.slice(0,77)+'…':name;
}
export function audioTrackLabel(track:AudioTrack,tracks:AudioTrack[]=[track]){
 const base=trackLanguage(track);
 const peers=tracks.filter(t=>trackLanguage(t)===base&&t.original===track.original&&t.descriptive===track.descriptive);
 const name=conciseTrackName(track);
 const qualifier=peers.length>1?(name||`Track ${peers.findIndex(t=>t.id===track.id)+1}`):null;
 const duplicate=name&&peers.filter(t=>conciseTrackName(t).toLowerCase()===name.toLowerCase()).length>1;
 return [base,track.original?'Original':null,track.descriptive?'Audio description':null,qualifier?`${qualifier}${duplicate?` (${peers.findIndex(t=>t.id===track.id)+1})`:''}`:null].filter(Boolean).join(' ∙ ');
}
export function orderedSources(formats:SourceFormat[]){return [...formats].sort((a,b)=>{const group=(f:SourceFormat)=>f.video?0:f.audio?1:2;return group(a)-group(b)||(b.height??0)-(a.height??0)||(b.fps??0)-(a.fps??0)||(b.bitrate??0)-(a.bitrate??0);});}
export function audioVariants(media:DownloadMedia,s:DownloadSettings){return media.formats.filter(f=>(f.audio||f.uncertain)&&(!s.audioTrack||f.audioTrack===s.audioTrack));}
export function changeSettings(s:DownloadSettings,patch:Partial<DownloadSettings>,encoders:string[]):DownloadSettings {
 let next={...s,...patch};
 if(patch.mode&&patch.mode!==s.mode)next={...initialSettings,mode:patch.mode,format:patch.mode==='video'?'mp4':'mp3',videoSource:s.videoSource,audioTrack:s.audioTrack,audioSource:s.audioSource,keepAudio:s.keepAudio};
 if(patch.format)next={...next,videoEncoder:'auto',audioEncoder:'auto',audioKbps:null,sampleRate:null,channels:null};
 if(patch.keepAudio===false)next={...next,audioEncoder:'auto',audioKbps:null,sampleRate:null,channels:null};
 if(patch.audioTrack!==undefined)next.audioSource='auto';
 if(patch.videoSource!==undefined)next={...next,resolution:null,fps:null};
 if(patch.quality&&patch.quality!=='bitrate')next.videoKbps=null;
 const e=effectiveAudio(next,encoders);if(!lossy(e))next.audioKbps=null;
 if(e==='libopus'&&(patch.format||patch.audioEncoder))next.sampleRate=48000;
 return next;
}
export function defaultName(title:string){let value='';for(const char of title){if(value.length+char.length>100)break;value+=char;}return value;}
export function active(job:DownloadJob|null){return Boolean(job&&!['ready','succeeded','failed','cancelled'].includes(job.stage));}
export function mergeJob(old:DownloadJob|null,next:DownloadJob|null){return next&&(!old||next.id>old.id||next.id===old.id&&next.revision>=old.revision)?next:old;}
export function urlError(value:string):string|null{try{const u=new URL(value.trim());if(value.length>8192||/[\u0000-\u001f\u007f]/u.test(value)||!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error();return null;}catch{return 'Enter one HTTP or HTTPS media URL without embedded credentials.';}}
export function bestVideo(media:DownloadMedia,s:DownloadSettings){return s.videoSource==='best'?[...media.formats].filter(f=>f.video).sort((a,b)=>(b.height??0)-(a.height??0)||(b.fps??0)-(a.fps??0)||(b.bitrate??0)-(a.bitrate??0))[0]:media.formats.find(f=>f.id===s.videoSource&&f.video);}
export function sourceChoices(media:DownloadMedia){
 const groups=new Map<string,SourceFormat>();
 for(const f of media.formats.filter(f=>f.video)){
  const key=`${f.height??'unknown'}:${f.fps??'unknown'}`;
  const previous=groups.get(key);if(!previous||(f.bitrate??0)>(previous.bitrate??0))groups.set(key,f);
 }
 return [...groups.values()].sort((a,b)=>(b.height??0)-(a.height??0)||(b.fps??0)-(a.fps??0));
}
export function sourceLabel(f:SourceFormat){return `${f.video?f.height?`${f.height}p`:'Video':f.audio?'Audio only':'Stream type unknown'}${f.fps?` · ${new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(f.fps)} fps`:''}${f.uncertain?' · audio unknown':''}`;}
export function bytes(value:number|null){if(value===null||!Number.isFinite(value))return 'Unknown size';if(value<1024)return `${value} B`;const unit=value<1024**2?'KiB':value<1024**3?'MiB':'GiB';const div=unit==='KiB'?1024:unit==='MiB'?1024**2:1024**3;return `${new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value/div)} ${unit}`;}
export function formatRule(format:string){return contract.containers.find(c=>c.id===format);}
export function effectiveAudio(s:DownloadSettings,encoders:string[]){return s.audioEncoder==='auto'?formatRule(s.format)?.audio.find(e=>encoders.includes(e)):s.audioEncoder;}
export function lossy(encoder:string|undefined){return !['flac','pcm_s16le'].includes(encoder??'');}
export function bitrateError(encoder:string|undefined,n:number|null){if(n===null)return null;const range:Record<string,[number,number]>={aac:[16,512],libmp3lame:[8,320],libopus:[6,510],libvorbis:[45,500]};const bounds=range[encoder??''];return !bounds?'Bitrate does not apply to this audio codec.':!Number.isInteger(n)||n<bounds[0]||n>bounds[1]?`Choose ${bounds[0]}–${bounds[1]} kb/s.`:null;}
export function settingsError(s:DownloadSettings,media:DownloadMedia,encoders:string[]):string|null{
 const rule=formatRule(s.format);if(!rule||s.mode==='video'!==Boolean(rule.video.length))return 'Choose a format for the selected mode.';
 if(s.mode==='audio'||s.keepAudio){
  if(s.audioTrack&&!media.audioTracks?.some(t=>t.id===s.audioTrack))return 'The selected audio track is unavailable. Inspect the link and select it again.';
  if(s.audioSource!=='auto'&&!audioVariants(media,s).some(f=>f.id===s.audioSource))return 'Choose an audio stream within the selected track.';
 }
 const v=bestVideo(media,s);if(s.mode==='video'&&!v)return 'No video source is available.';
 if(s.resolution!==null&&(!contract.resolutions.includes(s.resolution)||!v?.height||s.resolution>v.height))return 'Choose Same as source or a smaller resolution.';
 if(s.fps!==null&&!contract.frameRates.includes(s.fps))return 'Choose a supported frame rate.';
 if(s.videoEncoder!=='auto'&&(!rule.video.includes(s.videoEncoder)||!encoders.includes(s.videoEncoder)))return 'That video encoder is incompatible or unavailable.';
 if(s.quality==='bitrate'&&(!Number.isInteger(s.videoKbps)||s.videoKbps!<100||s.videoKbps!>100000))return 'Video bitrate must be 100–100000 kb/s.';
 if((s.mode==='audio'||s.keepAudio)&&s.audioEncoder!=='auto'&&(!rule.audio.includes(s.audioEncoder)||!encoders.includes(s.audioEncoder)))return 'That audio encoder is incompatible or unavailable.';
 if(s.mode==='audio'||s.keepAudio){const e=effectiveAudio(s,encoders);const err=bitrateError(e,s.audioKbps);if(err)return err;if(s.sampleRate!==null&&(!contract.sampleRates.includes(s.sampleRate)||e==='libopus'&&s.sampleRate!==48000||e==='libmp3lame'&&s.sampleRate>48000))return 'Choose a sample rate supported by the audio codec.';}
 return null;
}
