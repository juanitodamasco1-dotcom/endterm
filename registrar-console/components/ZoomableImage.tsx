"use client";

import { useEffect, useRef, useState } from "react";

type View = { zoom: number; x: number; y: number };
const FIT: View = { zoom: 1, x: 0, y: 0 };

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
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number } | null>(null);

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
      setView(current => constrain({ ...current, zoom: current.zoom + (event.deltaY < 0 ? 0.25 : -0.25) }));
    };
    const observer = new ResizeObserver(() => setView(current => constrain(current)));
    observer.observe(frame);
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => { observer.disconnect(); frame.removeEventListener("wheel", wheel); };
  }, []);

  return <div className="photo-zoom">
    <div className="photo-zoom-tools" role="group" aria-label="Photo zoom controls">
      <button type="button" className="btn small" aria-label="Zoom out" disabled={view.zoom <= 1} onClick={() => zoomBy(-0.25)}>−</button>
      <output aria-label="Zoom level" aria-live="polite">{Math.round(view.zoom * 100)}%</output>
      <button type="button" className="btn small" aria-label="Zoom in" disabled={view.zoom >= 4} onClick={() => zoomBy(0.25)}>+</button>
      <button type="button" className="btn small" aria-label="Reset zoom" onClick={() => setView(FIT)}>Fit</button>
    </div>
    <div ref={stage} className="photo-zoom-stage" role="region" aria-label="Photo preview, zoom in then drag to pan" tabIndex={0}
      style={{ cursor: view.zoom > 1 ? "grab" : "zoom-in", touchAction: view.zoom > 1 ? "none" : "pan-y" }}
      onDoubleClick={() => setView(current => current.zoom > 1 ? FIT : bounded({ zoom: 2, x: 0, y: 0 }))}
      onPointerDown={event => {
        if (view.zoom <= 1 || event.button !== 0) return;
        event.preventDefault();
        drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: view.x, y: view.y };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        setView(current => bounded({ ...current, x: start.x + event.clientX - start.startX, y: start.y + event.clientY - start.startY }));
      }}
      onPointerUp={event => {
        if (drag.current?.id !== event.pointerId) return;
        drag.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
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
      <img ref={image} src={src} alt={alt} draggable={false} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }} />
    </div>
    <p className="photo-zoom-hint">Scroll or use + / − to zoom. Drag to move; double-click to zoom or fit.</p>
  </div>;
}
