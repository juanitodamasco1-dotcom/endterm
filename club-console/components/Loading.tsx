"use client";

import React, { useCallback, useEffect, useState } from "react";

/** Returns false for the first `ms` milliseconds after mount, then true. */
export function useMinDelay(ms = 500): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return done;
}

/** Small inline spinner (inherits text color). */
export function Spinner({ size = 14, label }: { size?: number; label?: string }) {
  return (
    <span
      className="spinner"
      role="status"
      aria-label={label || "Loading"}
      style={{ width: size, height: size }}
    />
  );
}

/** Shimmering placeholder block. */
export function Skeleton({
  width = "100%",
  height = 14,
  radius,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      className="skeleton"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

/** Full-screen skeleton shown while the console boots (sidebar + dashboard). */
export function ConsoleSkeleton() {
  return (
    <div id="app" className="console-skeleton" aria-busy="true" aria-label="Loading">
      <div className="sidebar">
        <div className="brand">
          <Skeleton width={40} height={40} radius={9} />
          <div style={{ flex: 1, display: "grid", gap: 6 }}>
            <Skeleton width="70%" height={14} />
            <Skeleton width="50%" height={10} />
          </div>
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} height={34} radius={6} style={{ marginBottom: 4 }} />
        ))}
      </div>
      <main id="main">
        <Skeleton width={220} height={28} style={{ marginBottom: 10 }} />
        <Skeleton width={320} height={14} style={{ marginBottom: 26 }} />
        <div className="skeleton-stats">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="card" key={i}>
              <Skeleton width={60} height={28} style={{ marginBottom: 10 }} />
              <Skeleton width="70%" height={12} />
            </div>
          ))}
        </div>
        <div className="card" style={{ marginTop: 18 }}>
          <Skeleton width={160} height={16} style={{ marginBottom: 16 }} />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} height={34} radius={6} style={{ marginBottom: 8 }} />
          ))}
        </div>
      </main>
    </div>
  );
}

/** Centered loader for the landing / sign-in screen while it boots. */
export function ScreenLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="screen-loader" aria-busy="true">
      <Spinner size={28} label={label} />
      <span>{label}</span>
    </div>
  );
}

/**
 * Wraps an async handler with a loading flag. Keeps the spinner visible for
 * at least `minMs` so very fast actions still give visual feedback.
 */
export function useAsyncAction<A extends unknown[]>(
  fn: (...args: A) => unknown | Promise<unknown>,
  minMs = 450
): [(...args: A) => Promise<void>, boolean] {
  const [loading, setLoading] = useState(false);
  const run = useCallback(
    async (...args: A) => {
      if (loading) return;
      setLoading(true);
      const started = Date.now();
      try {
        await fn(...args);
      } finally {
        const left = minMs - (Date.now() - started);
        if (left > 0) await new Promise((r) => setTimeout(r, left));
        setLoading(false);
      }
    },
    [fn, loading, minMs]
  );
  return [run, loading];
}

/** Button that shows a spinner and disables itself while `loading`. */
export function LoadingButton({
  loading,
  loadingText,
  children,
  className = "btn",
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  loadingText?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`${className}${loading ? " is-loading" : ""}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading && <Spinner size={14} />}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}

/** Search box with a live "searching" spinner, clear button and result count. */
export function SearchInput({
  id,
  value,
  onChange,
  placeholder,
  isSearching,
  count,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  isSearching?: boolean;
  count?: number;
}) {
  return (
    <div className="search-field">
      <span className="search-icon" aria-hidden="true">
        {isSearching ? <Spinner size={13} /> : "⌕"}
      </span>
      <input
        id={id}
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onChange("");
        }}
        autoComplete="off"
        spellCheck={false}
      />
      {value && (
        <>
          {typeof count === "number" && (
            <span className="search-count">
              {count} result{count === 1 ? "" : "s"}
            </span>
          )}
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={() => onChange("")}
          >
            ×
          </button>
        </>
      )}
    </div>
  );
}
