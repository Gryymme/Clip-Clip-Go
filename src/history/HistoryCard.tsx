import type {ReactNode} from 'react';
import type {Entry} from '../queue/scheduler';
import JobCard from '../queue/JobCard';
import JobDetails from '../queue/JobDetails';
import RemoveButton from '../components/RemoveButton';
import OutputActions from '../queue/OutputActions';
export default function HistoryCard({entry,thumbnail,open,remove}:{entry:Entry;thumbnail:ReactNode;open?:(entry:Entry,folder:boolean)=>void;remove:(id:string)=>void}){
 const canOpen=entry.status==='completed'&&!entry.outputDeleted&&Boolean(entry.destination||entry.historyOutput)&&Boolean(open);
 return <JobCard history entry={entry} thumbnail={thumbnail} actions={<><OutputActions disabled={!canOpen} folderOnly={entry.type==='Split PDF'&&(entry.outputCount??0)>1} onOpen={folder=>open?.(entry,folder)}/><RemoveButton label="Remove from History" onClick={()=>remove(entry.id)}/></>}><JobDetails entry={entry} history/></JobCard>;
}
