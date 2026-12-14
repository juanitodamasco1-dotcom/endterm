"use client";
import { useEffect, useRef, useState } from "react";
export type ConsoleNotice = {id:string;title:string;detail:string;target:string};
export function NotificationBell({owner,items,onNavigate}:{owner:string;items:ConsoleNotice[];onNavigate:(target:string)=>void}){
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 const storageKey="notice-read:"+owner;
 const [read,setRead]=useState<string[]>(()=>{try{const value: unknown=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(value)?value.filter((id):id is string=>typeof id==="string"):[]}catch{return []}});
 const unread=items.filter(item=>!read.includes(item.id)).length;
 function mark(ids:string[]){const next=Array.from(new Set([...read,...ids])).slice(-500);setRead(next);try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{}}
 useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false)};const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setOpen(false)};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape)}},[open]);
 return <div className="console-notifications" ref={root}>
  <button type="button" className="notice-toggle" aria-expanded={open} aria-label={"Notifications, "+unread+" unread"} onClick={()=>setOpen(!open)}>
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
    Notifications {unread>0&&<span className="notice-count">{unread}</span>}
  </button>
  {open&&<section className="notice-panel" aria-label="Notifications"><div className="notice-panel-head"><strong>Notifications</strong><button type="button" onClick={()=>mark(items.map(n=>n.id))}>Mark all read</button></div>
   <p className="notice-hint">{unread} unread · Updates while you are signed in</p>
   <div className="notice-list">{items.length?items.map(item=><button type="button" key={item.id} className={"notice-item "+(!read.includes(item.id)?"unread":"")} onClick={()=>{mark([item.id]);setOpen(false);onNavigate(item.target)}}><strong>{item.title}</strong><span>{item.detail}</span></button>):<p className="notice-empty">You are all caught up. New updates will appear here.</p>}</div>
  </section>}
 </div>;
}
