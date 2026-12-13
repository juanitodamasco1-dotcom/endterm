"use client";
import { useEffect, useState } from "react";
import { Store } from "@/lib/store";

export function RecoveryStatus() {
  const [count, setCount] = useState(0);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const update = () => { setCount(Store.pendingCount()); setOffline(!navigator.onLine); };
    const leaving = (event: BeforeUnloadEvent) => {
      if (Store.pendingCount()) { event.preventDefault(); event.returnValue = ""; }
    };
    update();
    const poll = setInterval(update, 2000);
    window.addEventListener("pending-writes", update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("beforeunload", leaving);
    return () => {
      clearInterval(poll);
      window.removeEventListener("pending-writes", update);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("beforeunload", leaving);
    };
  }, []);
  if (!count && !offline) return null;
  return <aside role="status" aria-live="polite" style={{
    position: "fixed", bottom: 16, right: 16, zIndex: 10000, maxWidth: 400,
    padding: 16, border: "1px solid #d5a02c", borderRadius: 12,
    background: "#fff8df", color: "#172638", boxShadow: "0 4px 18px #0002",
  }}>
    {offline ? "You are offline. " : ""}
    {count > 0 && <>{count} pending save{count === 1 ? "" : "s"} kept on this browser.
      Reconnect and stay signed in to finish syncing. </>}
    {count > 0 && <button type="button" disabled={busy || offline} onClick={async () => {
      setBusy(true);
      try { await Store.retryPending(); } catch { /* Remain visible until confirmed. */ }
      finally { setCount(Store.pendingCount()); setBusy(false); }
    }}>{busy ? "Retrying..." : "Retry saves"}</button>}
  </aside>;
}
