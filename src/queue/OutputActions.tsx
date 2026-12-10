import type {Entry} from './scheduler';
import {invoke} from '@tauri-apps/api/core';

export const outputOpenError = 'The saved output or its Windows file association is unavailable. Check the destination path.';

export function openQueueOutput(entry:Entry, folder:boolean) {
  return invoke('open_queue_output', {path:entry.destination, folder});
}

export function queueDestinationFolder(path:string, open:boolean) {
  return invoke<boolean>('queue_destination_folder', {path, open});
}

export default function OutputActions({onOpen, disabled = false, outputDisabled = disabled, folderDisabled = disabled, folderOnly = false}:{onOpen:(folder:boolean)=>void;disabled?:boolean;outputDisabled?:boolean;folderDisabled?:boolean;folderOnly?:boolean}) {
  return <>
    {!folderOnly && <button className="button button-secondary" type="button" disabled={outputDisabled} onClick={() => onOpen(false)}>Open output</button>}
    <button className="button button-secondary" type="button" disabled={folderDisabled} onClick={() => onOpen(true)}>Open folder</button>
  </>;
}
