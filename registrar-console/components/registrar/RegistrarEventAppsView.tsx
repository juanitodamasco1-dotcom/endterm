"use client";

import { HistoricalEventDetails } from "@/components/HistoricalEventDetails";

import React, { useMemo, useState } from "react";
import { EVAPP_LABELS } from "@/lib/registrarStore";
import { useFastSearch } from "@/lib/search";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { Announcement, Club } from "@/types/club";
import { EventAppStatus, RegistrarEventApp } from "@/types/registrar";
import { CampusEventsBoard } from "@/components/CampusEventsBoard";
import { Modal } from "@/components/Modal";
import { LoadingButton, SearchInput, useAsyncAction } from "@/components/Loading";
import { useToast } from "@/components/ToastProvider";

const EVAPP_SEARCH_FIELDS = (a: RegistrarEventApp): unknown[] => [
  a.name,
  a.clubName,
  a.category,
  a.venue,
  a.description,
  a.date,
  a.status,
];

const TINY_PLACEHOLDER_PREFIX =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";

interface RegistrarEventAppsViewProps {
  eventApps: RegistrarEventApp[];
  sharedClubs: Club[];
  announcements: Announcement[];
  onAnnouncementsChange: (next: Announcement[]) => void;
  onDecide: (
    app: RegistrarEventApp,
    decision: "approved" | "missing" | "declined",
    note: string
  ) => void;
}

const FILTER_TABS: ("all" | EventAppStatus)[] = [
  "all",
  "pending",
  "missing",
  "declined",
  "approved",
];

export function RegistrarEventAppsView({
  eventApps,
  sharedClubs,
  announcements,
  onAnnouncementsChange,
  onDecide,
}: RegistrarEventAppsViewProps) {
  const { toast } = useToast();
  const [subView, setSubView] = useState<"board" | "queue">("board");
  const [filter, setFilter] = useState<"all" | EventAppStatus>("all");
  const [search, setSearch] = useState("");
  const [viewingKey, setViewingKey] = useState<string | null>(null);
  const [decision, setDecision] = useState<
    "" | "approved" | "missing" | "declined"
  >("");
  const [note, setNote] = useState("");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const counts: Record<EventAppStatus, number> = {
    pending: 0,
    approved: 0,
    declined: 0,
    missing: 0,
  };
  eventApps.forEach((a) => {
    counts[a.status]++;
  });

  const { results: searched, isSearching } = useFastSearch(
    eventApps,
    EVAPP_SEARCH_FIELDS,
    search
  );

  const rows = useMemo(() => {
    const order: Record<EventAppStatus, number> = {
      pending: 0,
      missing: 1,
      declined: 2,
      approved: 3,
    };
    return searched
      .filter((a) => filter === "all" || a.status === filter)
      .slice()
      .sort(
        (a, b) =>
          order[a.status] - order[b.status] ||
          b.submittedAt.localeCompare(a.submittedAt)
      );
  }, [searched, filter]);

  const viewing = viewingKey
    ? eventApps.find((x) => x.key === viewingKey) || null
    : null;

  const openModalFor = (app: RegistrarEventApp) => {
    setViewingKey(app.key);
    setDecision(app.status === "pending" ? "" : app.status);
    setNote(
      app.status === "declined" || app.status === "missing"
        ? app.note || ""
        : ""
    );
  };

  const handleSave = () => {
    if (!viewing) return;
    if (!decision) {
      toast("Choose Approve, Missing info or Decline first.", true);
      return;
    }
    const trimmed = note.trim();
    if ((decision === "declined" || decision === "missing") && !trimmed) {
      toast(
        decision === "declined"
          ? "Add the reason for declining."
          : "Say what is missing.",
        true
      );
      return;
    }
    onDecide(viewing, decision, trimmed);
    setViewingKey(null);
  };

  const [runSave, savingDecision] = useAsyncAction(handleSave, 450);

  const timeStr = viewing
    ? viewing.startTime
      ? `${viewing.startTime}${viewing.endTime ? ` – ${viewing.endTime}` : ""}`
      : "—"
    : "—";

  const needsNote = decision === "declined" || decision === "missing";

  const viewingPhotos = useMemo(() => {
    if (!viewing) return [];
    return viewing.photos.filter(
      (src) => !src.startsWith(TINY_PLACEHOLDER_PREFIX)
    );
  }, [viewing]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Events &amp; Announcements</h1>
          <p>
            Post official Registrar notices and photos to the campus board,
            filter organization events, and review club event applications.
          </p>
        </div>
        <div className="head-actions" />
      </div>

      {/* Sub-view Switcher */}
      <div className="eb-view-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subView === "board"}
          className={`eb-view-tab${subView === "board" ? " active" : ""}`}
          onClick={() => setSubView("board")}
        >
          <span>Campus Board &amp; Announcements</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === "queue"}
          className={`eb-view-tab${subView === "queue" ? " active" : ""}`}
          onClick={() => setSubView("queue")}
        >
          <span>Event Review Queue</span>
          <span className="tab-cnt">{eventApps.length}</span>
          {counts.pending > 0 && (
            <span className="nav-badge" style={{ marginLeft: 2 }}>
              {counts.pending}
            </span>
          )}
        </button>
      </div>

      {subView === "board" ? (
        <CampusEventsBoard
          clubs={sharedClubs}
          announcements={announcements}
          viewerRole="admin"
          onAnnouncementsChange={onAnnouncementsChange}
        />
      ) : (
        <>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <div className="eb-seg-group">
              {FILTER_TABS.map((k) => {
                const n = k === "all" ? eventApps.length : counts[k];
                return (
                  <button
                    key={k}
                    type="button"
                    className={`eb-seg${filter === k ? " active" : ""}`}
                    onClick={() => setFilter(k)}
                  >
                    {k === "all" ? "All" : EVAPP_LABELS[k]} ({n})
                  </button>
                );
              })}
            </div>

            <SearchInput
              id="eventAppSearch"
              value={search}
              onChange={setSearch}
              placeholder="Search events, clubs, venues…"
              isSearching={isSearching}
              count={rows.length}
            />
          </div>

          <div className="card">
            <div className={`table-wrap${isSearching ? " is-stale" : ""}`}>
              {!rows.length ? (
                <div className="empty">
                  <div className="big">No event applications</div>
                  <div>
                    Events that clubs submit for approval will show up here.
                  </div>
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Club</th>
                      <th>Date</th>
                      <th>Venue</th>
                      <th>Submitted</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((a) => (
                      <tr key={a.key}>
                        <td>{a.name}</td>
                        <td>{a.clubName}</td>
                        <td>{fmtDate(a.date)}</td>
                        <td>{a.venue || "—"}</td>
                        <td>{fmtDateTime(a.submittedAt)}</td>
                        <td>
                          <span className={`badge rv-${a.status}`}>
                            {EVAPP_LABELS[a.status]}
                          </span>
                          {(a.status === "declined" || a.status === "missing") &&
                            a.note && (
                              <div className="review-note">
                                <b>
                                  {a.status === "declined"
                                    ? "Reason"
                                    : "Missing"}
                                  :
                                </b>{" "}
                                {a.note}
                              </div>
                            )}
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn small"
                              onClick={() => openModalFor(a)}
                            >
                              {a.status === "pending" ? "Review" : "View"}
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
        </>
      )}

      <Modal open={!!viewing} onClose={() => setViewingKey(null)}>
        {viewing && (
          <>
            <h2>{viewing.name}</h2>
            <HistoricalEventDetails event={viewing} />
            <div className="app-detail">
              <div>
                <span>Club</span>
                <span>{viewing.clubName}</span>
              </div>
              <div>
                <span>Category</span>
                <span>{viewing.category}</span>
              </div>
              <div>
                <span>Date</span>
                <span>{fmtDate(viewing.date)}</span>
              </div>
              <div>
                <span>Time</span>
                <span>{timeStr}</span>
              </div>
              <div>
                <span>Venue</span>
                <span>{viewing.venue || "—"}</span>
              </div>
              <div>
                <span>Target participants</span>
                <span>{viewing.target || "—"}</span>
              </div>
              <div>
                <span>Submitted</span>
                <span>
                  {fmtDateTime(viewing.submittedAt)}
                  {viewing.resubmitted ? " (resubmitted)" : ""}
                </span>
              </div>
              <div>
                <span>Status</span>
                <span>
                  <span className={`badge rv-${viewing.status}`}>
                    {EVAPP_LABELS[viewing.status]}
                  </span>
                </span>
              </div>
            </div>

            {viewing.description && (
              <p style={{ fontSize: "13px", color: "var(--ink-soft)" }}>
                {viewing.description}
              </p>
            )}

            <div
              style={{
                fontSize: "12.5px",
                fontWeight: 600,
                marginTop: "10px",
              }}
            >
              Attached Photos ({viewingPhotos.length})
            </div>
            {viewingPhotos.length > 0 ? (
              <div className="photo-grid">
                {viewingPhotos.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    className="photo-thumb"
                    title="Click to enlarge"
                    onClick={() => setLightboxSrc(src)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Event photo ${i + 1}`} />
                  </button>
                ))}
              </div>
            ) : (
              <p
                style={{
                  fontSize: "12.5px",
                  color: "var(--ink-soft)",
                  margin: "4px 0 12px",
                }}
              >
                No custom photos attached.
              </p>
            )}

            <div style={{ fontSize: "12.5px", fontWeight: 600 }}>Decision</div>
            <div className="decide-opts">
              {(["approved", "missing", "declined"] as const).map((k) => (
                <label
                  key={k}
                  className={decision === k ? "sel" : ""}
                  onClick={(e) => {
                    e.preventDefault();
                    setDecision(k);
                  }}
                >
                  <input
                    type="radio"
                    name="evDecision"
                    value={k}
                    checked={decision === k}
                    onChange={() => setDecision(k)}
                  />
                  {k === "approved"
                    ? "Approve"
                    : k === "missing"
                    ? "Missing info"
                    : "Decline"}
                </label>
              ))}
            </div>

            {needsNote && (
              <div className="field">
                <label htmlFor="evNote">
                  {decision === "declined"
                    ? "Why is this event declined?"
                    : "What is missing?"}
                </label>
                <textarea
                  id="evNote"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    decision === "declined"
                      ? "Explain the reason so the club understands."
                      : "List what the club still needs to provide (e.g. more photos, venue permit, adviser sign-off)."
                  }
                />
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setViewingKey(null)}
              >
                Close
              </button>
              <LoadingButton
                className="btn primary"
                onClick={() => runSave()}
                loading={savingDecision}
                loadingText="Saving…"
              >
                {viewing.status !== "pending"
                  ? "Update decision"
                  : "Send decision"}
              </LoadingButton>
            </div>
          </>
        )}
      </Modal>

      {lightboxSrc && (
        <div className="lightbox" onClick={() => setLightboxSrc(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightboxSrc} alt="Event photo" />
        </div>
      )}
    </>
  );
}
