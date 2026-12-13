"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AuditLogEntry, fetchAuditLogs } from "@/lib/auditLog";
import { fmtDateTime } from "@/lib/utils";
import { Modal } from "@/components/Modal";

export function RegistrarLogsView() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [consoleFilter, setConsoleFilter] = useState<
    "all" | "Club Console" | "Registrar Console"
  >("all");
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAuditLogs(200);
      setLogs(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchAuditLogs(200)
      .then((data) => {
        if (!cancelled) {
          setLogs(data);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const refresh = () => { void loadLogs(); };
    window.addEventListener("console-data-refreshed", refresh);
    return () => window.removeEventListener("console-data-refreshed", refresh);
  }, [loadLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (consoleFilter !== "all" && l.console !== consoleFilter) return false;
      if (!q) return true;
      return (
        l.actor.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        (l.club_name || "").toLowerCase().includes(q) ||
        (l.club_id || "").toLowerCase().includes(q) ||
        (l.reason || "").toLowerCase().includes(q) ||
        JSON.stringify(l.details || {}).toLowerCase().includes(q)
      );
    });
  }, [logs, search, consoleFilter]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Activity Log</h1>
          <p>
            Full audit trail across Club Console and Registrar Console — actors,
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
              style={{ maxWidth: "300px" }}
            />
            <select
              value={consoleFilter}
              onChange={(e) =>
                setConsoleFilter(
                  e.target.value as "all" | "Club Console" | "Registrar Console"
                )
              }
              style={{ width: "auto" }}
            >
              <option value="all">All Consoles</option>
              <option value="Registrar Console">Registrar Console</option>
              <option value="Club Console">Club Console</option>
            </select>
          </div>
          <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>
            {filtered.length} {filtered.length === 1 ? "entry" : "entries"}
          </span>
        </div>

        {loading && logs.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>Loading activity log…</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>No activity log entries found.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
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
                      {entry.console}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <div>
                        <b>{entry.actor}</b>
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                        {entry.actor_role}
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
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)}>
        {selected && (
          <div>
            <h2 style={{ marginBottom: "6px" }}>Audit Log Details</h2>
            <p className="card-sub" style={{ marginTop: 0 }}>
              Log ID: <code>{selected.id}</code>
              <br />
              {selected.created_at} ({fmtDateTime(selected.created_at)})
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "12px" }}>
              <span className="pill">{selected.console}</span>
              <span className="pill">{selected.action}</span>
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
                  {selected.target_id ? `: ${selected.target_id}` : ""}
                </span>
              )}
            </div>
            <div style={{ fontSize: "13px", lineHeight: 1.6, marginBottom: "12px" }}>
              <div>
                <b>Actor:</b> {selected.actor} ({selected.actor_role})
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
            <pre
              style={{
                background: "rgba(15, 23, 42, 0.85)",
                border: "1px solid var(--line)",
                borderRadius: "8px",
                padding: "12px",
                fontSize: "12px",
                overflowX: "auto",
                color: "#e2e8f0",
                marginBottom: "16px",
              }}
            >
              {JSON.stringify(selected.details || {}, null, 2)}
            </pre>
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
