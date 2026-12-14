"use client";

import React, { useEffect, useRef } from "react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function Modal({ open, onClose, children }: ModalProps) {
  const modalRef=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose);
  useEffect(()=>{closeRef.current=onClose;},[onClose]);
  useEffect(() => {
    if (!open) return;
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const focus=requestAnimationFrame(()=>{const first=modalRef.current?.querySelector<HTMLElement>("input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled),a[href]");(first||modalRef.current)?.focus();});
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if(document.querySelectorAll('[role="dialog"][aria-modal="true"]').item(document.querySelectorAll('[role="dialog"][aria-modal="true"]').length-1)!==modalRef.current)return;
      if(e.key==="Escape"){e.preventDefault();closeRef.current();}
      if(e.key==="Tab"){
        const controls=Array.from(modalRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')||[]).filter(node=>node.getClientRects().length>0);
        const first=controls[0],last=controls[controls.length-1];
        if(!first){e.preventDefault();modalRef.current?.focus();}
        else if(e.shiftKey&&(document.activeElement===first||document.activeElement===modalRef.current)){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(focus);
      document.body.style.overflow = prevOverflow;
      if(previousFocus?.isConnected)previousFocus.focus();
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      id="modalBackdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={modalRef} tabIndex={-1} className="modal" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}
