"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AuditLogEntry, fetchAuditLogs } from "@/lib/auditLog";
import { fmtDateTime } from "@/lib/utils";
import { Modal } from "@/components/Modal";

export function RegistrarLogsView() {
  const PAGE_SIZE=200;
  const [logs,setLogs]=useState<AuditLogEntry[]>([]);
  const [loading,setLoading]=useState(true);
  const [search,setSearch]=useState("");
  const [query,setQuery]=useState({year:"",console:"all",search:"",page:0});
  const [refreshToken,setRefreshToken]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState<AuditLogEntry|null>(null);
  const [currentYear]=useState(()=>new Date().getFullYear());
  const years=Array.from({length:Math.max(1,currentYear-2022+1)},(_,i)=>currentYear-i);
  const loadLogs=useCallback(()=>{setLoading(true);setRefreshToken(token=>token+1);},[]);
  useEffect(()=>{
    if(query.search===search)return;
    const timer=setTimeout(()=>{setLoading(true);setQuery(current=>({...current,search,page:0}));},300);
    return()=>clearTimeout(timer);
  },[search,query.search]);
  useEffect(()=>{
    let cancelled=false;
    const year=Number(query.year);
    fetchAuditLogs(PAGE_SIZE+1,{
      offset:query.page*PAGE_SIZE,
      ...(query.year?{from:year+"-01-01T00:00:00+08:00",through:(year+1)+"-01-01T00:00:00+08:00"}:{}),
      ...(query.console!=="all"?{console:query.console as "Club Console"|"Registrar Console"}:{}),
      search:query.search,
    }).then(data=>{
      if(cancelled)return;setLogs(data.slice(0,PAGE_SIZE));setHasMore(data.length>PAGE_SIZE);setError("");
    }).catch(failure=>{if(!cancelled){setLogs([]);setHasMore(false);setError(failure instanceof Error?failure.message:"Could not load activity logs.");}})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[query,refreshToken]);
  useEffect(()=>{
    window.addEventListener("console-data-refreshed",loadLogs);
    return()=>window.removeEventListener("console-data-refreshed",loadLogs);
  },[loadLogs]);
  const filtered=logs;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Activity Log</h1>
          <p>
            Full audit trail across Club Console and OSA Console — actors,
            actions, status changes, and reasons.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void loadLogs()}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            marginBottom: "14px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="search"
              placeholder="Search actor, club, action, or reason…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search activity logs"
              style={{ maxWidth: "300px" }}
            />
            <label>Year<select value={query.year} onChange={event=>{setLoading(true);setQuery(current=>({...current,year:event.target.value,page:0}));}} style={{width:"auto"}}>
              <option value="">All years</option>{years.map(year=><option key={year} value={year}>{year}</option>)}
            </select></label>
            <select aria-label="Filter logs by console" value={query.console} onChange={event=>{setLoading(true);setQuery(current=>({...current,console:event.target.value,page:0}));}} style={{width:"auto"}}>
              <option value="all">All Consoles</option><option value="Registrar Console">OSA Console</option><option value="Club Console">Club Console</option>
            </select>
          </div>
          <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>
            Page {query.page+1} · {filtered.length} entries · up to {PAGE_SIZE} per page
          </span>
        </div>

        {error && <p role="alert">{error}</p>}
        {loading && logs.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>Loading activity log…</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>No activity log entries found.</p>
        ) : (
          <div className="table-wrap audit-table-wrap">
            <table className="table audit-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Console</th>
                  <th>Actor</th>
                  <th>Club</th>
                  <th>Action</th>
                  <th>Result</th>
                  <th>Summary</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ whiteSpace: "nowrap", fontSize: "12px" }}>
                      {fmtDateTime(entry.created_at)}
                    </td>
                    <td style={{ whiteSpace: "nowrap", fontSize: "12px" }}>
                      {entry.console === "Registrar Console" ? "OSA Console" : entry.console}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <div>
                        <b>{/^[a-f0-9-]{32,36}$/i.test(entry.actor)?"JDJS Administrator":entry.actor}</b>
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                        {entry.actor_role === "registrar" ? "OSA" : entry.actor_role}
                      </div>
                    </td>
                    <td style={{ fontSize: "12px" }}>
                      {entry.club_name || entry.club_id ? (
                        <>
                          <div>{entry.club_name || "—"}</div>
                          {entry.club_id && (
                            <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                              {entry.club_id}
                            </div>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className="pill">{entry.action}</span>
                    </td>
                    <td>
                      <span
                        className={`pill ${
                          entry.result === "failed" ? "declined" : "approved"
                        }`}
                      >
                        {entry.result}
                      </span>
                    </td>
                    <td>
                      <div>{entry.summary}</div>
                      {(entry.old_value || entry.new_value) && (
                        <div style={{ fontSize: "11.5px", color: "var(--muted)" }}>
                          {entry.old_value || "—"} → {entry.new_value || "—"}
                        </div>
                      )}
                      {entry.reason && (
                        <div style={{ fontSize: "11.5px", color: "#fbbf24" }}>
                          Note: {entry.reason}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="btn ghost small"
                        onClick={() => setSelected(entry)}
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="modal-actions" aria-label="Activity log pagination">
          <button type="button" className="btn small" disabled={loading||query.page===0} onClick={()=>{setLoading(true);setQuery(current=>({...current,page:current.page-1}));}}>Previous page</button>
          <span role="status">Page {query.page+1}{loading?" · Loading…":""}</span>
          <button type="button" className="btn small" disabled={loading||!hasMore} onClick={()=>{setLoading(true);setQuery(current=>({...current,page:current.page+1}));}}>Next page</button>
        </div>
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)}>
        {selected && (
          <div className="audit-detail">
            <h2 style={{ marginBottom: "6px" }}>Activity Timeline</h2>
            <p className="card-sub" style={{ marginTop: 0 }}>
              Recorded {fmtDateTime(selected.created_at)}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "12px" }}>
              <span className="pill">{selected.console === "Registrar Console" ? "OSA Console" : selected.console}</span>
              <span className="pill">{selected.action}</span>
              {selected.details?.is_synthetic===true && <span className="pill">Generated history</span>}
              <span
                className={`pill ${
                  selected.result === "failed" ? "declined" : "approved"
                }`}
              >
                {selected.result}
              </span>
              {selected.target_type && (
                <span className="pill">
                  {selected.target_type}
                  
                </span>
              )}
            </div>
            <div style={{ fontSize: "13px", lineHeight: 1.6, marginBottom: "12px" }}>
              <div>
                <b>Actor:</b> {/^[a-f0-9-]{32,36}$/i.test(selected.actor)?"JDJS Administrator":selected.actor} ({selected.actor_role === "registrar" ? "OSA" : selected.actor_role})
              </div>
              {(selected.club_name || selected.club_id) && (
                <div>
                  <b>Club:</b> {selected.club_name || "—"}{" "}
                  {selected.club_id ? `(${selected.club_id})` : ""}
                </div>
              )}
              {(selected.old_value || selected.new_value) && (
                <div>
                  <b>Change:</b> {selected.old_value || "—"} →{" "}
                  {selected.new_value || "—"}
                </div>
              )}
              {selected.reason && (
                <div>
                  <b>Reason / Note:</b> {selected.reason}
                </div>
              )}
              <div>
                <b>Summary:</b> {selected.summary}
              </div>
            </div>
            <ol className="audit-time-log"><li><time>{fmtDateTime(selected.created_at)}</time><strong>{selected.action.replaceAll("_"," ")}</strong><p>{selected.summary}</p><span>Result: {selected.result}</span></li></ol>
            <div className="modal-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
