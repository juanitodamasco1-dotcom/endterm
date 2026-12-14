"use client";

import React, { useMemo, useState } from "react";
import { fmtDateTime, fullName, getAccredList } from "@/lib/utils";
import { useFastSearch } from "@/lib/search";
import { RegistrarApplication } from "@/types/registrar";
import { Modal } from "@/components/Modal";
import { LoadingButton, SearchInput, useAsyncAction } from "@/components/Loading";

const APP_SEARCH_FIELDS = (a: RegistrarApplication): unknown[] => [
  a.clubName,
  a.category,
  fullName(a.adviserFirstName, a.adviserMiddleName, a.adviserLastName, a.adviserExtName),
  a.adviserEmail,
  fullName(
    a.presidentFirstName,
    a.presidentMiddleName,
    a.presidentLastName,
    a.presidentExtName
  ),
  a.presidentEmail,
  a.clubEmail,
  a.status,
  a.id,
];

interface RegistrarApplicationsViewProps {
  applications: RegistrarApplication[];
  onApprove: (app: RegistrarApplication) => void;
  onReject: (app: RegistrarApplication, reason: string) => void;
}

export function RegistrarApplicationsView({
  applications,
  onApprove,
  onReject,
}: RegistrarApplicationsViewProps) {
  const [rejectionReason,setRejectionReason]=useState("");
  const [rejectMode,setRejectMode]=useState(false);
  const [preview,setPreview]=useState<string|null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [viewingId, setViewingId] = useState<string | null>(null);

  const { results: searched, isSearching } = useFastSearch(
    applications,
    APP_SEARCH_FIELDS,
    search
  );
  const rows = useMemo(
    () =>
      searched.filter(a => (statusFilter === "all" || a.status === statusFilter) && (categoryFilter === "all" || a.category === categoryFilter)).slice().sort((a, b) => {
        if (a.status === "pending" && b.status !== "pending") return -1;
        if (b.status === "pending" && a.status !== "pending") return 1;
        return b.submittedAt.localeCompare(a.submittedAt);
      }),
    [searched, statusFilter, categoryFilter]
  );

  const viewing = viewingId
    ? applications.find((x) => x.id === viewingId) || null
    : null;

  const [runApprove, approving] = useAsyncAction((a: RegistrarApplication) => {
    onApprove(a);
    setViewingId(null);
  }, 450);

  const [runReject, rejecting] = useAsyncAction((a: RegistrarApplication) => {
    const reason = rejectionReason.trim();
    if (!reason) return;
    onReject(a, reason);
    setViewingId(null);
  }, 450);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Applications</h1>
          <p>
            Clubs that register in the Club Console appear here automatically.
            Open one to approve or reject it.
          </p>
        </div>
        <div className="head-actions" />
      </div>

      <div className="search-bar list-toolbar">
        <SearchInput
          id="appSearch"
          value={search}
          onChange={setSearch}
          placeholder="Search applications…"
          isSearching={isSearching}
          count={rows.length}
        />
        <div className="compact-filters">
          <span role="status">{rows.length} of {applications.length} applications</span>
          <label>Status<select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
          </select></label>
          <label>Category<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="all">All categories</option>
            {Array.from(new Set(applications.map(c => c.category))).sort().map(c => <option key={c} value={c}>{c}</option>)}
          </select></label>
          <button type="button" className="btn small" onClick={() => { setSearch(""); setStatusFilter("all"); setCategoryFilter("all"); }}>Reset</button>
        </div>

      </div>

      <div className="card">
        <div className={`table-wrap${isSearching ? " is-stale" : ""}`}>
          {!rows.length ? (
            <div className="empty">
              <div className="big">No applications</div>
              <div>Club applications will show up here.</div>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Club</th>
                  <th>Category</th>
                  <th>President</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>{a.clubName}</td>
                    <td>{a.category}</td>
                    <td>
                      {fullName(
                        a.presidentFirstName,
                        a.presidentMiddleName,
                        a.presidentLastName,
                        a.presidentExtName
                      )}
                    </td>
                    <td>{fmtDateTime(a.submittedAt)}</td>
                    <td>
                      <span className={`badge ${a.status}`}>{a.status}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => { setViewingId(a.id);setRejectMode(false);setRejectionReason("");setPreview(null); }}
                        >
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal open={!!viewing} onClose={() => setViewingId(null)}>
        {viewing && (
          <>
            <h2>{viewing.clubName}</h2>
            <div className="app-detail">
              <div>
                <span>Category</span>
                <span>{viewing.category}</span>
              </div>
              <div>
                <span>President</span>
                <span>
                  {fullName(
                    viewing.presidentFirstName,
                    viewing.presidentMiddleName,
                    viewing.presidentLastName,
                    viewing.presidentExtName
                  )}{" "}
                  · {viewing.presidentEmail}
                </span>
              </div>
              <div>
                <span>Adviser</span>
                <span>
                  {fullName(
                    viewing.adviserFirstName,
                    viewing.adviserMiddleName,
                    viewing.adviserLastName,
                    viewing.adviserExtName
                  )}{" "}
                  · {viewing.adviserEmail}
                </span>
              </div>
              <div>
                <span>Submitted</span>
                <span>{fmtDateTime(viewing.submittedAt)}</span>
              </div>
              <div>
                <span>Status</span>
                <span>
                  <span className={`badge ${viewing.status}`}>
                    {viewing.status}
                  </span>
                </span>
              </div>
            </div>
            {viewing.description && (
              <p style={{ fontSize: "13px", color: "var(--ink-soft)" }}>
                {viewing.description}
              </p>
            )}
            <section className="application-proof"><h3>Uploaded accreditation pictures</h3>
              {getAccredList(viewing).length ? <div className="application-proof-grid">{getAccredList(viewing).map((src,i)=><button type="button" className="application-proof-photo" key={i} onClick={()=>setPreview(src)} aria-label={"Enlarge accreditation picture "+(i+1)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={"Club accreditation picture "+(i+1)}/>
              </button>)}</div> : <p className="approval-warning">No accreditation picture was uploaded. The club must provide its picture before approval.</p>}
              {preview&&<div className="application-proof-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="Enlarged club accreditation"/><button type="button" className="btn small" onClick={()=>setPreview(null)}>Close picture</button>
              </div>}
            </section>
            {viewing.status === "pending" && rejectMode && <div className="field"><label htmlFor="applicationRejectionReason">Reason for rejection *</label><textarea id="applicationRejectionReason" required maxLength={1000} value={rejectionReason} onChange={e=>setRejectionReason(e.target.value)} placeholder="Explain what the club must correct." disabled={rejecting}/><p className="hint">This reason will be shown to the club and saved in the activity log.</p></div>}
            {viewing.status === "pending" ? (
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setViewingId(null)}
                >
                  Close
                </button>
                <LoadingButton
                  className="btn danger"
                  onClick={() => rejectMode ? runReject(viewing) : setRejectMode(true)}
                  disabled={approving || (rejectMode && !rejectionReason.trim())}
                  loading={rejecting}
                  loadingText="Rejecting…"
                >
                  {rejectMode ? "Confirm rejection" : "Reject"}
                </LoadingButton>
                <LoadingButton
                  className="btn primary"
                  onClick={() => runApprove(viewing)}
                  disabled={rejecting || !getAccredList(viewing).length}
                  loading={approving}
                  loadingText="Approving…"
                >
                  Approve
                </LoadingButton>
              </div>
            ) : viewing.status === "approved" ? (
              <>
                <p style={{ fontSize: "12.5px", color: "var(--ink-soft)" }}>
                  Assigned club ID:{" "}
                  <span className="mono">{viewing.assignedClubId}</span>
                </p>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setViewingId(null)}
                  >
                    Close
                  </button>
                </div>
              </>
            ) : (
              <>
                <p style={{ fontSize: "12.5px", color: "var(--ink-soft)" }}>
                  Reason: {viewing.reason || "—"}
                </p>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setViewingId(null)}
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
