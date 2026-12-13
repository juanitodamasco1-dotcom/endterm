"use client";
import { useRef, useState } from "react";
import { Store } from "@/lib/store";

export function RefreshDataButton() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  return <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
    <button type="button" className="btn small" disabled={busy} aria-busy={busy} onClick={async () => {
      if (running.current) return;
      running.current = true;
      setBusy(true); setMessage(""); setFailed(false);
      try {
        await Store.refresh();
        setMessage("Updated at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      } catch (error) {
        setFailed(true);
        setMessage(error instanceof Error ? error.message : "Refresh failed. Try again.");
      } finally { running.current = false; setBusy(false); }
    }}>{busy ? "Refreshing..." : "Refresh data"}</button>
    <span role={failed ? "alert" : "status"} style={{ fontSize: 12, color: failed ? "#a93232" : "var(--ink-soft)" }}>{message}</span>
  </div>;
}
