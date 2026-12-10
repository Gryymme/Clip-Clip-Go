import {captureHistoryPreview,retainHistoryPreview} from '../history/retainPreview';
import {retainQueueBitmaps} from '../downloader/thumbnailSnapshot';
import {history} from '../history/store';
import {recordFrom} from '../history/model';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import { useSyncExternalStore } from 'react';
import { Scheduler, type Progress, type TaskType, type Entry } from './scheduler';
import {executeNative} from './runner';
import {FeatureResults} from './featureResults';
import {afterMainCommit} from '../mainStartup';
import type { ConversionJob } from '../converter/conversion';
import type { SplitRequest } from '../converter/splitPdfPlan';
import type { DownloadJob, DownloadSettings } from '../downloader/model';

export const queue = new Scheduler();
export const featureResults = new FeatureResults();
function retainSessionBitmaps() {
  const entries = [...queue.getSnapshot(), ...Object.values(featureResults.getSnapshot())];
  retainQueueBitmaps(entries.flatMap(e => e.thumbnail?.bitmapKey ? [e.thumbnail.bitmapKey] : []));
}
queue.subscribe(retainSessionBitmaps);
featureResults.subscribe(retainSessionBitmaps);
queue.onTerminal(entry => featureResults.accept(entry));
queue.onTerminal(entry=>{const record=recordFrom(entry);if(record&&isTauri()){const copy=record.status==='completed'?captureHistoryPreview(entry):Promise.resolve(null);const saved=history.change({action:'append',record},entry.publicationId);retainHistoryPreview(record.id,copy,saved,()=>history.getSnapshot().records.some(r=>r.id===record.id));}});
export function markOutputDeleted(publicationId:number) {
  queue.markOutputDeleted(publicationId);
  featureResults.markOutputDeleted(publicationId);
}
export function useQueue() { return useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot); }
export function useFeatureResult(type:TaskType) {
  return useSyncExternalStore(featureResults.subscribe, featureResults.getSnapshot, featureResults.getSnapshot)[type];
}
export const outputBusy = () => queue.getSnapshot().some(e => e.status === 'running' || e.status === 'cancelling');
// Counts are read directly from the authoritative scheduler at close time.
function counts() {
  const entries = queue.getSnapshot();
  return {waiting:entries.filter(e => e.status === 'waiting').length, running:entries.filter(e => ['running','cancelling'].includes(e.status)).length};
}
// Registered once with the session, independent of StrictMode and page mounts.
if (isTauri()) afterMainCommit(() => {
  void Promise.all([

    listen('queue-close-requested', () => { void invoke('confirm_queue_close', counts()); }),
    listen('queue-shutdown', () => queue.shutdown()),
    listen('history-flush-requested', async()=>{while(queue.getSnapshot().some(e=>['running','cancelling'].includes(e.status)))await new Promise(r=>setTimeout(r,50));await history.drain();await invoke('history_flush_done');}),
  ]).then(() => invoke('queue_counts', counts())).catch(() => {});
});
type SignPdfExport = {ticket:number; name:string; source:string; destination:string};
export async function submitSignPdfExport(operationKey?:string) {
  const request = await invoke<SignPdfExport | null>('prepare_sign_pdf_export');
  if (!request) return null;
  const {ticket, name, source, destination} = request;
  const cancel = () => invoke<void>('cancel_sign_pdf_save', {ticket});
  try {
    return queue.submit({type:'Sign PDF', title:name, source, destination, operationKey, summary:'PDF · Edited copy'}, {
      async run(signal, update) {
        const abort = () => { void cancel().catch(() => {}); };
        signal.addEventListener('abort', abort, {once:true});
        try {
          update({stage:'Applying edits and validating the PDF…', percent:null});
          const output = await invoke<{destination:string;publicationId:number|null}>('run_sign_pdf_save', {ticket});
          update({stage:'Output saved and validated.', percent:null, destination:output.destination, publicationId:output.publicationId??undefined});
        } finally {
          signal.removeEventListener('abort', abort);
        }
      },
      dispose: cancel,
    });
  } catch (error) {
    await cancel().catch(() => {});
    throw error;
  }
}

const delay = () => new Promise<void>(resolve => setTimeout(resolve, 250));
export async function runNative(
  kind: 'conversion' | 'download', start: () => Promise<ConversionJob | DownloadJob>,
  signal: AbortSignal, update: (p: Progress) => void,
) {
  return executeNative({start,
    status:id => invoke<ConversionJob | DownloadJob | null>(kind === 'conversion' ? 'get_conversion_status' : 'download_status', kind === 'download' ? {id} : {}),
    cancel:id => invoke<void>(kind === 'conversion' ? 'cancel_conversion' : 'cancel_download', {id}),
    wait:delay,
  }, signal, update);
}
export function submitConversion<T>(type: Exclude<TaskType, 'Downloader'>, title: string, source: string, destination: string, payload: T, start: (snapshot:T) => Promise<ConversionJob>, thumbnail?:Entry['thumbnail']) {
  const split = type === 'Split PDF' ? payload as SplitRequest : undefined;
  const metadata = {type, title, source, destination, outputCount:split?.outputCount,
    summary:split ? (split.mode === 'everyPage' ? 'Every page' : 'Page ranges') : type==='Converter'?(payload as {format?:string}).format?.toUpperCase():type==='Images to PDF'?`PDF · ${JSON.stringify((payload as {size?:unknown}).size??'default')}`:'PDF · source order'};
  return queue.submitSnapshot({...metadata, thumbnail, operationKey:JSON.stringify(payload)}, payload, (snapshot, signal, update) => runNative('conversion', () => start(snapshot), signal, update), JSON.stringify([metadata, payload]));
}
export async function submitDownload(inspectionId: number, settings: DownloadSettings, name: string, title: string, source: string, bitmapKey?:string) {
  const snapshot = structuredClone({inspectionId, settings, name});
  const prepared = await invoke<{ticket:number; destination:string;sourceHost:string;audioSummary?:string|null}>('prepare_download', snapshot);
  try {
    const id = queue.submit({type:'Downloader', title, source, sourceHost:prepared.sourceHost, operationKey:JSON.stringify([snapshot.inspectionId,snapshot.settings]), summary:`${snapshot.settings.format.toUpperCase()} · ${snapshot.settings.mode} · ${snapshot.settings.quality}${snapshot.settings.resolution?' · '+snapshot.settings.resolution+'p':''}${prepared.audioSummary?' · Audio: '+prepared.audioSummary:''}`, destination:prepared.destination, thumbnail:{category:snapshot.settings.mode==='audio'?'audio':'video',bitmapKey,state:{status:'idle',path:''}}}, {
      run:(signal, update) => runNative('download', () => invoke<DownloadJob>('start_download', {ticket:prepared.ticket}), signal, update),
      dispose:() => invoke('discard_download', {ticket:prepared.ticket}),
    }, JSON.stringify(['download', snapshot, prepared.destination]));
    return id;
  } catch (cause) { await invoke('discard_download', {ticket:prepared.ticket}); throw cause; }
}
