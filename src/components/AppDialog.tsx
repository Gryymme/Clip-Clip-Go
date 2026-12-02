import {useLayoutEffect,useRef,type ReactNode} from 'react';
import {setupDialogLifecycle} from '../companion/setupDialogLifecycle';
export default function AppDialog({title,pending=false,onClosed,children}:{title:string;pending?:boolean;onClosed:()=>void;children:(controls:{close:()=>void;dismiss:()=>void})=>ReactNode}){
 const node=useRef<HTMLDialogElement>(null),owner=useRef<ReturnType<typeof setupDialogLifecycle>|null>(null),busy=useRef(pending),closed=useRef(onClosed);busy.current=pending;closed.current=onClosed;
 useLayoutEffect(()=>{owner.current=setupDialogLifecycle(node.current!,()=>closed.current(),()=>!busy.current);return()=>owner.current?.dispose();},[]);
 const controls={close:()=>owner.current?.close(),dismiss:()=>owner.current?.dismiss()};
 return <dialog ref={node} className="companion-dialog" aria-label={title}><header className="setup-dialog-heading"><h2>{title}</h2><button type="button" className="button button-secondary button-destructive" aria-label={'Close '+title} disabled={pending} onClick={controls.dismiss}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div className="companion-dialog-content">{children(controls)}</div></dialog>;
}
