import type {DownloadMedia} from './model.ts';

export type InspectionSource = {kind:'link'; url:string} | {kind:'browser'; candidateId:string};
export type DownloadInspection = {id:number; media:DownloadMedia; source:InspectionSource};

export function sourceIsCurrent(source:InspectionSource, url:string, pendingCandidateId?:string) {
  return source.kind === 'link'
    ? source.url === url.trim()
    : pendingCandidateId === undefined || source.candidateId === pendingCandidateId;
}
