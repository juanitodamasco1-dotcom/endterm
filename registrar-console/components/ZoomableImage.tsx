"use client";

import { useEffect, useRef, useState } from "react";

type View = { zoom: number; x: number; y: number };
const FIT: View = { zoom: 1, x: 0, y: 0 };

export function fitPhoto(width: number, height: number, photoWidth: number, photoHeight: number) {
  const ratio = photoWidth && photoHeight ? Math.min(width / photoWidth, height / photoHeight) : 0;
  return { width: photoWidth * ratio, height: photoHeight * ratio };
}

export function zoomAtPoint(view: View, zoom: number, x: number, y: number): View {
  const next = Math.max(1, Math.min(4, zoom));
  return { zoom: next, x: x - (x-view.x)*next/view.zoom, y: y - (y-view.y)*next/view.zoom };
}

export function boundPhotoView(view: View, width: number, height: number, photoWidth: number, photoHeight: number): View {
  const zoom = Math.max(1, Math.min(4, view.zoom));
  if (zoom === 1 || !width || !height || !photoWidth || !photoHeight) return { zoom, x: 0, y: 0 };
  const fit = Math.min(width / photoWidth, height / photoHeight);
  const maxX = Math.max(0, (photoWidth * fit * zoom - width) / 2);
  const maxY = Math.max(0, (photoHeight * fit * zoom - height) / 2);
  return { zoom, x: Math.max(-maxX, Math.min(maxX, view.x)), y: Math.max(-maxY, Math.min(maxY, view.y)) };
}

export function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [view, setView] = useState<View>(FIT);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; view: View; x: number; y: number } | null>(null);

  function measure() {
    setSize(fitPhoto(stage.current?.clientWidth || 0, stage.current?.clientHeight || 0,
      image.current?.naturalWidth || 0, image.current?.naturalHeight || 0));
  }
  function endPointer(id: number) {
    if (!pointers.current.delete(id)) return;
    pinch.current = null;
    const remaining = pointers.current.entries().next().value;
    drag.current = remaining ? { id: remaining[0], startX: remaining[1].x, startY: remaining[1].y, x: view.x, y: view.y } : null;
  }

  function bounded(next: View) {
    return boundPhotoView(next, stage.current?.clientWidth || 0, stage.current?.clientHeight || 0,
      image.current?.naturalWidth || 0, image.current?.naturalHeight || 0);
  }
  function zoomBy(amount: number) {
    setView(current => bounded({ ...current, zoom: current.zoom + amount }));
  }

  useEffect(() => {
    const frame = stage.current;
    if (!frame) return;
    const constrain = (next: View) => boundPhotoView(next, frame.clientWidth, frame.clientHeight,
      image.current?.naturalWidth || 0, image.current?.naturalHeight || 0);
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const rect = frame.getBoundingClientRect();
      setView(current => constrain(zoomAtPoint(current, current.zoom + (event.deltaY < 0 ? 0.25 : -0.25),
        event.clientX-rect.left-rect.width/2, event.clientY-rect.top-rect.height/2)));
    };
    const observer = new ResizeObserver(() => { measure(); setView(current => constrain(current)); });
    observer.observe(frame);
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => { observer.disconnect(); frame.removeEventListener("wheel", wheel); };
  }, []);

  return <div className="photo-zoom">
    <div className="photo-zoom-tools" role="group" aria-label="Photo zoom controls">
      <button type="button" className="btn small" aria-label="Zoom out" disabled={view.zoom <= 1} onClick={() => zoomBy(-0.25)}>−</button>
      <input type="range" min="1" max="4" step="0.05" value={view.zoom} aria-label="Photo zoom" aria-valuetext={`${Math.round(view.zoom*100)} percent`}
        onChange={event => setView(current => bounded({ ...current, zoom: Number(event.target.value) }))}
        onKeyDown={event => { if (event.key.startsWith("Arrow") || ["Home", "End"].includes(event.key)) event.stopPropagation(); }} />
      <output aria-label="Zoom level" aria-live="polite">{Math.round(view.zoom * 100)}%</output>
      <button type="button" className="btn small" aria-label="Zoom in" disabled={view.zoom >= 4} onClick={() => zoomBy(0.25)}>+</button>
      <button type="button" className="btn small" aria-label="Reset zoom" onClick={() => setView(FIT)}>Fit</button>
    </div>
    <div ref={stage} className="photo-zoom-stage" role="region" aria-label="Photo preview, zoom in then drag to pan" tabIndex={0}
      style={{ cursor: view.zoom > 1 ? "grab" : "zoom-in", touchAction: "none" }}
      onDoubleClick={() => setView(current => current.zoom > 1 ? FIT : bounded({ zoom: 2, x: 0, y: 0 }))}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const [a,b] = Array.from(pointers.current.values());
        if (b) {
          const rect = event.currentTarget.getBoundingClientRect();
          pinch.current = { distance: Math.hypot(b.x-a.x,b.y-a.y), view,
            x: (a.x+b.x)/2-rect.left-rect.width/2, y: (a.y+b.y)/2-rect.top-rect.height/2 };
          drag.current = null;
        } else {
        drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: view.x, y: view.y };
        }
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const [a,b] = Array.from(pointers.current.values());
        const startPinch = pinch.current;
        if (a && b && startPinch && startPinch.distance) {
          const rect = event.currentTarget.getBoundingClientRect();
          const next = zoomAtPoint(startPinch.view, startPinch.view.zoom*Math.hypot(b.x-a.x,b.y-a.y)/startPinch.distance, startPinch.x, startPinch.y);
          setView(bounded({ ...next, x: next.x+(a.x+b.x)/2-rect.left-rect.width/2-startPinch.x,
            y: next.y+(a.y+b.y)/2-rect.top-rect.height/2-startPinch.y }));
          return;
        }
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        setView(current => bounded({ ...current, x: start.x + event.clientX - start.startX, y: start.y + event.clientY - start.startY }));
      }}
      onPointerUp={event => {
        endPointer(event.pointerId);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={event => endPointer(event.pointerId)}
      onLostPointerCapture={event => endPointer(event.pointerId)}
      onKeyDown={event => {
        if (["+", "=", "-", "0"].includes(event.key)) {
          event.preventDefault(); event.stopPropagation();
          if (event.key === "0") setView(FIT); else zoomBy(event.key === "-" ? -0.25 : 0.25);
        } else if (view.zoom > 1 && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault(); event.stopPropagation();
          setView(current => bounded({ ...current, x: current.x + (event.key === "ArrowLeft" ? 40 : event.key === "ArrowRight" ? -40 : 0), y: current.y + (event.key === "ArrowUp" ? 40 : event.key === "ArrowDown" ? -40 : 0) }));
        }
      }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={image} src={src} alt={alt} draggable={false} onLoad={measure}
        style={{ width: size.width, height: size.height, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }} />
    </div>
    <p className="photo-zoom-hint">Scroll or pinch to zoom · Drag to move · Double-click to zoom or fit</p>
  </div>;
}
