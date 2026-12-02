import type {ReactNode} from 'react';
import type {Entry} from '../queue/scheduler';
import JobCard from '../queue/JobCard';
import JobDetails from '../queue/JobDetails';
export default function HistoryCard({entry,thumbnail,open,remove}:{entry:Entry;thumbnail:ReactNode;open?:(entry:Entry,folder:boolean)=>void;remove:(id:string)=>void}){
 const canOpen=entry.status==='completed'&&Boolean(entry.destination||entry.historyOutput)&&Boolean(open);
 return <JobCard history entry={entry} thumbnail={thumbnail} actions={<><button className="button button-secondary" type="button" disabled={!canOpen} onClick={()=>open?.(entry,false)}>Open output</button><button className="button button-secondary" type="button" disabled={!canOpen} onClick={()=>open?.(entry,true)}>Open folder</button><button className="button button-secondary button-destructive" type="button" onClick={()=>remove(entry.id)}>Remove</button></>}><JobDetails entry={entry} history/></JobCard>;
}
