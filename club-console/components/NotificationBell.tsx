"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
export function notificationPosition(anchor:{left:number;top:number;bottom:number},width:number,height:number,panelHeight=520){
 const margin=12,gap=8,panelWidth=Math.min(390,Math.max(0,width-margin*2));
 const above=Math.max(0,anchor.top-margin-gap),below=Math.max(0,height-anchor.bottom-margin-gap);
 const useAbove=above>=240||above>=below;
 const available=useAbove?above:below;
 const maxHeight=Math.min(520,Math.max(0,height-margin*2),Math.max(180,available));
 const visibleHeight=Math.min(maxHeight,panelHeight);
 const desiredTop=useAbove?anchor.top-gap-visibleHeight:anchor.bottom+gap;
 return {left:Math.max(margin,Math.min(anchor.left,width-margin-panelWidth)),top:Math.max(margin,Math.min(desiredTop,height-margin-visibleHeight)),width:panelWidth,maxHeight};
}
export type ConsoleNotice = {id:string;title:string;detail:string;target:string};
export function NotificationBell({owner,items,onNavigate}:{owner:string;items:ConsoleNotice[];onNavigate:(target:string)=>void}){
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 const panel=useRef<HTMLElement>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 const panelId=useId();
 const [position,setPosition]=useState<ReturnType<typeof notificationPosition>|null>(null);
 function place(){const anchor=root.current?.getBoundingClientRect();if(anchor)setPosition(notificationPosition(anchor,window.innerWidth,window.innerHeight));}
 function close(restoreFocus=false){setOpen(false);if(restoreFocus)root.current?.querySelector<HTMLButtonElement>("button")?.focus();}
 const storageKey="notice-read:"+owner;
 const [read,setRead]=useState<string[]>(()=>{try{const value: unknown=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(value)?value.filter((id):id is string=>typeof id==="string"):[]}catch{return []}});
 const unread=items.filter(item=>!read.includes(item.id)).length;
 function mark(ids:string[]){const next=Array.from(new Set([...read,...ids])).slice(-500);setRead(next);try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{}}
 useEffect(()=>{if(!open)return;
  closeButton.current?.focus();
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)&&!panel.current?.contains(event.target as Node))setOpen(false)};
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){setOpen(false);root.current?.querySelector<HTMLButtonElement>("button")?.focus();}};
  const reposition=()=>{const anchor=root.current?.getBoundingClientRect();if(anchor)setPosition(notificationPosition(anchor,window.innerWidth,window.innerHeight,panel.current?.offsetHeight));};
  const observer=new ResizeObserver(reposition);if(panel.current)observer.observe(panel.current);
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);window.addEventListener("resize",reposition);window.addEventListener("scroll",reposition,true);
  return()=>{observer.disconnect();document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);window.removeEventListener("resize",reposition);window.removeEventListener("scroll",reposition,true)}
 },[open]);
 return <div className="console-notifications" ref={root}>
  <button type="button" className="notice-toggle" aria-expanded={open} aria-controls={open?panelId:undefined} aria-label={"Notifications, "+unread+" unread"} onClick={()=>{if(!open)place();setOpen(!open)}}>
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
    Notifications {unread>0&&<span className="notice-count">{unread}</span>}
  </button>
  {open&&position&&createPortal(<section ref={panel} id={panelId} className="notice-panel" style={position} aria-label="Notifications"><div className="notice-panel-head"><strong>Notifications</strong><div className="notice-panel-actions"><button type="button" onClick={()=>mark(items.map(n=>n.id))}>Mark all read</button><button ref={closeButton} type="button" className="notice-close" aria-label="Close notifications" onClick={()=>close(true)}>×</button></div></div>
   <p className="notice-hint">{unread} unread · Updates while you are signed in</p>
   <div className="notice-list">{items.length?items.map(item=><button type="button" key={item.id} className={"notice-item "+(!read.includes(item.id)?"unread":"")} onClick={()=>{mark([item.id]);setOpen(false);onNavigate(item.target)}}><strong>{item.title}</strong><span>{item.detail}</span></button>):<p className="notice-empty">You are all caught up. New updates will appear here.</p>}</div>
  </section>,document.body)}
 </div>;
}
