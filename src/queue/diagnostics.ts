import type {DownloadDiagnostic} from '../downloader/model.ts';
export type DiagnosticSummary=Pick<DownloadDiagnostic,'stage'|'engine'|'exitCode'|'selectedIds'>;
export interface SavedDiagnostics {version:1;items:DiagnosticSummary[]}
const stages=['inspecting','downloading','source validation','merging','converting','finalizing','final validation'];
// Deliberately omit detail/logs, URLs, headers, paths and browser context from History.
export function diagnosticSummary(value:unknown):SavedDiagnostics|undefined {
 if(!Array.isArray(value))return;
 const items:DiagnosticSummary[]=[];
 for(const item of value.slice(-12)){
  if(!item||!stages.includes(item.stage)||!['yt-dlp','FFmpeg','FFprobe'].includes(item.engine))continue;
  items.push({stage:item.stage,engine:item.engine,exitCode:Number.isInteger(item.exitCode)&&item.exitCode>=-2147483648&&item.exitCode<=2147483647?item.exitCode:null,
   selectedIds:Array.isArray(item.selectedIds)?item.selectedIds.filter((id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(id)).slice(0,8):[]});
 }
 return items.length?{version:1,items}:undefined;
}
