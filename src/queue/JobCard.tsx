import {useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {collapseMotion} from '../components/collapseMotion';
import type {Entry} from './scheduler';
import {jobTitle} from '../history/title';
const labels={waiting:'Waiting',running:'Running',cancelling:'Cancelling',completed:'Completed',failed:'Failed',cancelled:'Cancelled'};
// Presentation only: the scheduler and History continue to own their independent data/actions.
export default function JobCard({entry,thumbnail,actions,feedback,children,history=false,active}:{entry:Entry;thumbnail:ReactNode;actions:ReactNode;feedback?:ReactNode;children?:ReactNode;history?:boolean;active?:{title:string;label:string}}){
 const [expanded,setExpanded]=useState(false),id=useId(),panel=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),motion=useRef<ReturnType<typeof collapseMotion>|null>(null);
 const title=active?.title ?? jobTitle(entry);
 const splitCount=entry.type==='Split PDF' && entry.status==='completed' ? entry.outputCount : undefined;
 const hasDetails=Boolean(children);
 useLayoutEffect(()=>{
  if(!panel.current||!trigger.current)return;
  const owner=collapseMotion(panel.current,trigger.current);motion.current=owner;
  return()=>{motion.current=null;owner.dispose();};
 },[hasDetails]);
 useLayoutEffect(()=>motion.current?.set(expanded),[expanded]);
 return <li className={`queue-card job-card${history?' history-card':''}`} data-expanded={expanded} onClick={hasDetails?event=>{
  if((event.target as Element).closest('a,button,input,select,textarea,details,summary,[role=button]')||!window.getSelection()?.isCollapsed||event.detail>1)return;
  setExpanded(value=>!value);
 }:undefined}>
 <div className="job-card-summary">{thumbnail}<div className="queue-card-content"><div className="queue-card-heading"><div><p className="field-help" role={active?'status':undefined}>{active?.label??entry.type}</p><h3 dir="auto">{title}</h3></div>{!active&&<span className="queue-state" data-status={entry.status}>{labels[entry.status]}</span>}</div>
 {splitCount && <p className="field-help numeric-value">{splitCount.toLocaleString()} {splitCount === 1 ? 'PDF' : 'PDFs'} created</p>}
 {feedback}{(actions||hasDetails)&&<div className="queue-actions" role="group" aria-label={`Actions for ${title}`}>{actions}{hasDetails&&<button ref={trigger} className="button button-secondary history-disclosure" type="button" aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(value=>!value)}>{expanded?'Hide details':'Show details'}</button>}</div>}</div></div>
 {hasDetails&&<div ref={panel} id={id} className="history-card-details job-card-details" hidden><div className="disclosure-body">{children}</div></div>}
 </li>;
}
