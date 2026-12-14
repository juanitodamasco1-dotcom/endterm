"use client";

import { readFormDraft, saveFormDraft } from "@/lib/formDraft";
import React, { useEffect, useMemo, useState } from "react";
import { CATEGORIES, MAX_EVENT_PHOTOS } from "@/lib/constants";
import {
  compressImage,
  eventStatusAuto,
  fmtDate,
  reviewOf,
  uid,
} from "@/lib/utils";
import { useFastSearch } from "@/lib/search";
import { recordAuditLog } from "@/lib/auditLog";
import { parseEventParticipants } from "@/lib/eventParticipants";
import { eventReviewAfterSave } from "@/lib/eventReview";
import {
  Announcement,
  Club,
  ClubEvent,
  Collaborator,
  EventStatusOverride,
  ReviewStatus,
} from "@/types/club";
import { CampusEventsBoard } from "@/components/CampusEventsBoard";
import { Modal } from "@/components/Modal";
import { ConfirmModal } from "@/components/ConfirmModal";
import { LoadingButton, SearchInput, useAsyncAction } from "@/components/Loading";
import { EventsTable } from "@/components/views/EventsTable";
import { useToast } from "@/components/ToastProvider";

const EVENT_SEARCH_FIELDS = (e: ClubEvent): unknown[] => [
  e.name,
  e.venue,
  e.category,
  e.description,
  e.date,
  ...(e.collaborators || []).map((c) => c.clubName),
  ...(e.externalPartners || []),
];

interface EventsViewProps {
  club: Club;
  allClubs: Club[];
  announcements: Announcement[];
  suspended: boolean;
  onUpdateClub: (next: Club) => void;
  onAnnouncementsChange: (next: Announcement[]) => void;
}

export function EventsView({
  club,
  allClubs,
  announcements,
  suspended,
  onUpdateClub,
  onAnnouncementsChange,
}: EventsViewProps) {
  const { toast } = useToast();
  const draftKey = "event-draft:" + club.account.application.adviserEmail;
  const [draft] = useState(() => readFormDraft(draftKey, ["eName","eCategory","eDate","eTarget","eStart","eEnd","eVenue","editingId"]));
  const originalEvent = draft?.editingId ? club.events.find(e => e.id === draft.editingId) : undefined;
  const [subView, setSubView] = useState<"board" | "submissions">(draft ? "submissions" : "board");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState<"all" | ReviewStatus>("all");
  const [modalOpen, setModalOpen] = useState(!!draft);
  const [editingId, setEditingId] = useState<string | null>(draft?.editingId || null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [confirmSubmitId, setConfirmSubmitId] = useState<string | null>(null);
  const [confirmSaveAndSubmit, setConfirmSaveAndSubmit] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Event Modal form state
  const [eName, setEName] = useState(draft?.eName || "");
  const [eCategory, setECategory] = useState(draft?.eCategory || CATEGORIES[0]);
  const [eDesc, setEDesc] = useState(originalEvent?.description || "");
  const [eDate, setEDate] = useState(draft?.eDate || "");
  const [eTarget, setETarget] = useState(draft?.eTarget || "");
  const [eStart, setEStart] = useState(draft?.eStart || "");
  const [eEnd, setEEnd] = useState(draft?.eEnd || "");
  const [eVenue, setEVenue] = useState(draft?.eVenue || "");
  const [eCollabs, setECollabs] = useState<Collaborator[]>(originalEvent?.collaborators || []);
  const [eExternal, setEExternal] = useState((originalEvent?.externalPartners || []).join(", "));
  const [ePhotos, setEPhotos] = useState<string[]>(originalEvent?.photos || []);
  const [eStatus, setEStatus] = useState<"" | "cancelled">(originalEvent?.status === "cancelled" ? "cancelled" : "");

  useEffect(() => {
    saveFormDraft(draftKey, modalOpen ? { eName, eCategory, eDate, eTarget, eStart, eEnd, eVenue, editingId: editingId || "" } : null);
  }, [draftKey, modalOpen, eName, eCategory, eDate, eTarget, eStart, eEnd, eVenue, editingId]);

  const otherApproved = allClubs.filter(
    (c) =>
      c.account.application.adviserEmail !== club.account.application.adviserEmail &&
      c.account.status === "approved" &&
      c.account.officialClubId
  );

  const myClubId = club.account.officialClubId;
  const incomingCollabs = useMemo(() => {
    const list: { event: ClubEvent; host: string }[] = [];
    allClubs.forEach((c) => {
      if (
        c.account.application.adviserEmail === club.account.application.adviserEmail ||
        c.account.status !== "approved"
      ) {
        return;
      }
      (c.events || []).forEach((ev) => {
        if ((ev.collaborators || []).some((x) => x.clubId === myClubId)) {
          list.push({ event: ev, host: c.account.application.clubName });
        }
      });
    });
    return list.sort((a, b) => b.event.date.localeCompare(a.event.date));
  }, [allClubs, club.account.application.adviserEmail, myClubId]);

  const openEventModal = (id: string | null) => {
    const ev = id ? club.events.find((x) => x.id === id) || null : null;
    if (ev) {
      setEditingId(ev.id);
      setEName(ev.name);
      setECategory(ev.category || CATEGORIES[0]);
      setEDesc(ev.description || "");
      setEDate(ev.date);
      setETarget(ev.targetParticipants != null ? String(ev.targetParticipants) : "");
      setEStart(ev.startTime || "");
      setEEnd(ev.endTime || "");
      setEVenue(ev.venue || "");
      setECollabs((ev.collaborators || []).slice());
      setEExternal((ev.externalPartners || []).join(", "));
      setEPhotos((ev.photos || []).slice());
      setEStatus(ev.status === "cancelled" ? "cancelled" : "");
    } else {
      setEditingId(null);
      setEName("");
      setECategory(club.account.application.category || CATEGORIES[0]);
      setEDesc("");
      setEDate("");
      setETarget("");
      setEStart("");
      setEEnd("");
      setEVenue("");
      setECollabs([]);
      setEExternal("");
      setEPhotos([]);
      setEStatus("");
    }
    setModalOpen(true);
  };

  const handleSubmitEvent = async (id: string) => {
    if (suspended) {
      toast("This club is suspended — events can't be submitted right now.", true);
      return;
    }
    setSubmittingId(id);
    await new Promise((r) => setTimeout(r, 400));
    const targetEv = club.events.find((ev) => ev.id === id);
    const prevStatus = targetEv ? reviewOf(targetEv).status : "draft";
    const isResubmit = prevStatus === "declined" || prevStatus === "missing";
    const nextEvents = club.events.map((ev) => {
      if (ev.id !== id) return ev;
      const prev = reviewOf(ev).status;
      return {
        ...ev,
        review: {
          status: "pending" as const,
          note: "",
          submittedAt: new Date().toISOString(),
          resubmitted: prev === "declined" || prev === "missing",
        },
      };
    });
    onUpdateClub({ ...club, events: nextEvents });
    setSubmittingId(null);
    toast("Event sent to the registrar for review.");
    if (targetEv) {
      void recordAuditLog({
        actor: club.account.application.adviserEmail,
        actorRole: "club_officer",
        console: "Club Console",
        clubId: club.account.officialClubId || club.account.application.appId,
        clubName: club.account.application.clubName,
        action: isResubmit ? "EVENT_RESUBMITTED" : "EVENT_SUBMITTED",
        targetType: "event",
        targetId: targetEv.id,
        result: "success",
        oldValue: prevStatus,
        newValue: "pending",
        summary: `${isResubmit ? "Resubmitted" : "Submitted"} event "${targetEv.name}" for review.`,
        details: {
          name: targetEv.name,
          date: targetEv.date,
          startTime: targetEv.startTime,
          endTime: targetEv.endTime,
          venue: targetEv.venue,
          targetParticipants: targetEv.targetParticipants,
          collaborators: targetEv.collaborators.map((c) => c.clubName),
        },
      });
    }
  };

  const handlePhotoUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(ev.target.files || []);
    ev.target.value = "";
    const next = ePhotos.slice();
    for (const file of files) {
      if (next.length >= MAX_EVENT_PHOTOS) {
        toast(`Up to ${MAX_EVENT_PHOTOS} photos per event.`, true);
        break;
      }
      try {
        next.push(await compressImage(file));
      } catch {
        toast(`Couldn't read ${file.name}.`, true);
      }
    }
    setEPhotos(next);
  };

  const handleToggleCollab = (clubId: string, clubName: string, checked: boolean) => {
    if (checked) {
      if (!eCollabs.some((c) => c.clubId === clubId)) {
        setECollabs([...eCollabs, { clubId, clubName }]);
      }
    } else {
      setECollabs(eCollabs.filter((c) => c.clubId !== clubId));
    }
  };

  const handleSaveEvent = (submitToAdmin = false) => {
    const name = eName.trim();
    const date = eDate.trim();
    if (!name || !date) {
      toast("Event name and date are required.", true);
      return;
    }
    if (eStart && eEnd && eEnd <= eStart) {
      toast("End time must be after start time.", true);
      return;
    }
    if (submitToAdmin && suspended) {
      toast("This club is suspended — events can't be submitted right now.", true);
      return;
    }
    let targetParticipants: number | null;
    try { targetParticipants = parseEventParticipants(eTarget); }
    catch (error) { toast((error as Error).message, true); return; }
    const data: Omit<ClubEvent, "id" | "review"> = {
      name,
      category: eCategory || CATEGORIES[0],
      description: eDesc.trim(),
      date,
      startTime: eStart,
      endTime: eEnd,
      venue: eVenue.trim(),
      targetParticipants,
      status: (eStatus === "cancelled" ? "cancelled" : "auto") as EventStatusOverride,
      photos: ePhotos.slice(),
      collaborators: eCollabs.slice(),
      externalPartners: eExternal
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };

    const previousEvent = editingId ? club.events.find(event => event.id === editingId) : undefined;
    if (editingId && !previousEvent) { toast("This event no longer exists. Refresh data and try again.", true); return; }
    const nextReview = eventReviewAfterSave(previousEvent, data, submitToAdmin);

    let nextEvents: ClubEvent[];
    const actor = club.account.application.adviserEmail;
    const clubId = club.account.officialClubId || club.account.application.appId;
    const clubTitle = club.account.application.clubName;

    if (editingId) {
      const prevEv = club.events.find((ev) => ev.id === editingId);
      const prevReviewStatus = prevEv ? reviewOf(prevEv).status : "draft";
      nextEvents = club.events.map((ev) => {
        if (ev.id !== editingId) return ev;
        return { ...ev, ...data, review: nextReview };
      });
      toast(
        submitToAdmin
          ? "Event updated and sent to the registrar for review."
          : nextReview.status === "draft" && prevReviewStatus !== "draft"
          ? "Event saved as draft. Submit it again for registrar review."
          : "Event updated."
      );
      if (eStatus === "cancelled" && prevEv?.status !== "cancelled") {
        void recordAuditLog({
          actor,
          actorRole: "club_officer",
          console: "Club Console",
          clubId,
          clubName: clubTitle,
          action: "EVENT_CANCELLED",
          targetType: "event",
          targetId: editingId,
          result: "success",
          oldValue: prevEv?.status || "auto",
          newValue: "cancelled",
          summary: `Cancelled event "${name}".`,
          details: { date, venue: data.venue },
        });
      }
      if (data.photos.length > (prevEv?.photos?.length || 0)) {
        void recordAuditLog({
          actor,
          actorRole: "club_officer",
          console: "Club Console",
          clubId,
          clubName: clubTitle,
          action: "EVENT_PHOTOS_UPLOADED",
          targetType: "event",
          targetId: editingId,
          result: "success",
          summary: `Uploaded photos to event "${name}" (${data.photos.length} total).`,
          details: { photoCount: data.photos.length },
        });
      }
      if (
        JSON.stringify(data.collaborators) !==
        JSON.stringify(prevEv?.collaborators || [])
      ) {
        void recordAuditLog({
          actor,
          actorRole: "club_officer",
          console: "Club Console",
          clubId,
          clubName: clubTitle,
          action: "EVENT_COLLABORATORS_UPDATED",
          targetType: "event",
          targetId: editingId,
          result: "success",
          summary: `Updated collaborating clubs for "${name}".`,
          details: {
            collaborators: data.collaborators.map((c) => c.clubName),
          },
        });
      }
      void recordAuditLog({
        actor,
        actorRole: "club_officer",
        console: "Club Console",
        clubId,
        clubName: clubTitle,
        action: submitToAdmin
          ? prevReviewStatus === "declined" || prevReviewStatus === "missing"
            ? "EVENT_RESUBMITTED"
            : "EVENT_SUBMITTED"
          : "EVENT_EDITED",
        targetType: "event",
        targetId: editingId,
        result: "success",
        oldValue: prevReviewStatus,
        newValue: nextReview.status,
        summary: `${submitToAdmin ? "Submitted" : "Edited"} event "${name}".`,
        details: {
          name,
          date,
          startTime: data.startTime,
          endTime: data.endTime,
          venue: data.venue,
          targetParticipants: data.targetParticipants,
          collaborators: data.collaborators.map((c) => c.clubName),
          photoCount: data.photos.length,
        },
      });
    } else {
      const newEvId = uid("EVT");
      nextEvents = [
        ...club.events,
        { id: newEvId, review: nextReview, ...data },
      ];
      toast(
        submitToAdmin
          ? "Event sent to the registrar for review."
          : "Event saved as draft."
      );
      if (data.photos.length > 0) {
        void recordAuditLog({
          actor,
          actorRole: "club_officer",
          console: "Club Console",
          clubId,
          clubName: clubTitle,
          action: "EVENT_PHOTOS_UPLOADED",
          targetType: "event",
          targetId: newEvId,
          result: "success",
          summary: `Uploaded ${data.photos.length} photo(s) to event "${name}".`,
          details: { photoCount: data.photos.length },
        });
      }
      void recordAuditLog({
        actor,
        actorRole: "club_officer",
        console: "Club Console",
        clubId,
        clubName: clubTitle,
        action: submitToAdmin ? "EVENT_SUBMITTED" : "EVENT_DRAFT_CREATED",
        targetType: "event",
        targetId: newEvId,
        result: "success",
        newValue: submitToAdmin ? "pending" : "draft",
        summary: `${submitToAdmin ? "Created and submitted" : "Created draft"} event "${name}".`,
        details: {
          name,
          date,
          startTime: data.startTime,
          endTime: data.endTime,
          venue: data.venue,
          targetParticipants: data.targetParticipants,
          collaborators: data.collaborators.map((c) => c.clubName),
          photoCount: data.photos.length,
        },
      });
    }
    onUpdateClub({ ...club, events: nextEvents });
    setModalOpen(false);
  };

  const requestSubmitFromModal = () => {
    const name = eName.trim();
    const date = eDate.trim();
    if (!name || !date) {
      toast("Event name and date are required.", true);
      return;
    }
    if (eStart && eEnd && eEnd <= eStart) {
      toast("End time must be after start time.", true);
      return;
    }
    if (suspended) {
      toast("This club is suspended — events can't be submitted right now.", true);
      return;
    }
    try { parseEventParticipants(eTarget); }
    catch (error) { toast((error as Error).message, true); return; }
    setConfirmSaveAndSubmit(true);
  };

  const handleDeleteEvent = () => {
    if (!editingId) return;
    const deleted = club.events.find((x) => x.id === editingId);
    onUpdateClub({
      ...club,
      events: club.events.filter((x) => x.id !== editingId),
    });
    void recordAuditLog({
      actor: club.account.application.adviserEmail,
      actorRole: "club_officer",
      console: "Club Console",
      clubId: club.account.officialClubId || club.account.application.appId,
      clubName: club.account.application.clubName,
      action: "EVENT_DELETED",
      targetType: "event",
      targetId: editingId,
      result: "success",
      oldValue: deleted ? reviewOf(deleted).status : null,
      summary: `Deleted event "${deleted?.name || editingId}".`,
      details: { name: deleted?.name || null, date: deleted?.date || null },
    });
    toast("Event deleted.");
    setModalOpen(false);
  };

  const [runSaveEvent, savingEvent] = useAsyncAction(
    () => handleSaveEvent(false),
    450
  );
  const [runDeleteEvent, deletingEvent] = useAsyncAction(handleDeleteEvent, 350);

  const { results: searchedEvents, isSearching } = useFastSearch(
    club.events,
    EVENT_SEARCH_FIELDS,
    search
  );
  const filteredRows = useMemo(
    () =>
      searchedEvents
        .filter((ev) => (reviewFilter === "all" || reviewOf(ev).status === reviewFilter) && (categoryFilter === "all" || ev.category === categoryFilter))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    [searchedEvents, reviewFilter, categoryFilter]
  );

  const needsActionCount = club.events.filter((ev) => {
    const st = reviewOf(ev).status;
    return st === "draft" || st === "declined" || st === "missing";
  }).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Events &amp; Announcements</h1>
          <p>
            Share announcements and photos on the campus board, filter events by
            club, date, or time, and manage your registrar event submissions.
          </p>
        </div>
        <div className="head-actions" style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => openEventModal(null)}
            disabled={suspended}
          >
            + New event
          </button>
        </div>
      </div>

      {/* View Switcher */}
      <div className="eb-view-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subView === "board"}
          className={`eb-view-tab${subView === "board" ? " active" : ""}`}
          onClick={() => setSubView("board")}
        >
          <span>Campus Board &amp; Feed</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === "submissions"}
          className={`eb-view-tab${subView === "submissions" ? " active" : ""}`}
          onClick={() => setSubView("submissions")}
        >
          <span>My Event Submissions</span>
          <span className="tab-cnt">{club.events.length}</span>
          {needsActionCount > 0 && (
            <span className="nav-badge" style={{ marginLeft: 2 }}>
              {needsActionCount}
            </span>
          )}
        </button>
      </div>

      {subView === "board" ? (
        <CampusEventsBoard
          clubs={allClubs}
          announcements={announcements}
          viewerRole="club"
          activeClub={club}
          suspended={suspended}
          onAnnouncementsChange={onAnnouncementsChange}
          onOpenNewEvent={() => openEventModal(null)}
          onEditOwnEvent={(id) => openEventModal(id)}
          onSubmitOwnEvent={(id) => setConfirmSubmitId(id)}
          submittingEventId={submittingId}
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
              {(
                [
                  ["all", "All"],
                  ["draft", "Drafts"],
                  ["pending", "Pending"],
                  ["missing", "Missing Info"],
                  ["declined", "Declined"],
                  ["approved", "Approved"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={`eb-seg${reviewFilter === val ? " active" : ""}`}
                  onClick={() => setReviewFilter(val)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <SearchInput
              id="eventSearch"
              value={search}
              onChange={setSearch}
              placeholder="Search your club's events…"
              isSearching={isSearching}
              count={filteredRows.length}
            />
            <div className="compact-filters">
              <span role="status">{filteredRows.length} of {club.events.length} events</span>
              <label>Category<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                <option value="all">All categories</option>
                {Array.from(new Set(club.events.map(e => e.category))).sort().map(c => <option key={c} value={c}>{c}</option>)}
              </select></label>
              <button type="button" className="btn small" onClick={() => { setSearch(""); setReviewFilter("all"); setCategoryFilter("all"); }}>Reset</button>
            </div>
          </div>

          <div className="card">
            <div className={`table-wrap${isSearching ? " is-stale" : ""}`}>
              <EventsTable
                rows={filteredRows}
                submittingId={submittingId}
                onEdit={(id) => openEventModal(id)}
                onSubmit={(id) => setConfirmSubmitId(id)}
              />
            </div>
          </div>

          {incomingCollabs.length > 0 && (
            <div className="card" style={{ marginTop: "16px" }}>
              <h3 className="card-title">Collaborations with other clubs</h3>
              <p className="card-sub">
                Events hosted by another club that you are co-hosting. Managed by
                the host club.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Host club</th>
                      <th>Date</th>
                      <th>Venue</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incomingCollabs.map((x) => {
                      const st = eventStatusAuto(x.event);
                      return (
                        <tr key={`${x.host}-${x.event.id}`}>
                          <td>{x.event.name}</td>
                          <td>{x.host}</td>
                          <td>{fmtDate(x.event.date)}</td>
                          <td>{x.event.venue}</td>
                          <td>
                            <span className={`badge ${st}`}>{st}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Event Create / Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)}>
        <h2>{editingId ? "Edit event" : "New event"}</h2>
        {editingId && club.events.some(event => event.id === editingId && ["approved", "pending"].includes(reviewOf(event).status)) && <p className="hint">Changing reviewed details saves the event as a draft. Submit it again for registrar approval.</p>}
        {draft && <p role="status">Basic fields recovered. Unsaved descriptions, partner details and new uploads must be entered again. Review before saving.</p>}
        <div
          style={{
            background: "#f1f5f9",
            border: "1px solid var(--line)",
            borderRadius: "10px",
            padding: "10px 12px",
            marginBottom: "14px",
            fontSize: "12.5px",
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: "6px", color: "#825800" }}>
            Event Checklist
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 12px", marginBottom: "8px" }}>
            <span style={{ color: eName.trim() ? "#176343" : "#24354d" }}>
              {eName.trim() ? "✓" : "○"} <b>Event name</b> (Required)
            </span>
            <span style={{ color: eDate ? "#176343" : "#24354d" }}>
              {eDate ? "✓" : "○"} <b>Date</b> (Required)
            </span>
          </div>
          <div style={{ color: "#52647a", fontSize: "11.5px", lineHeight: 1.5, display: "flex", flexWrap: "wrap", gap: "6px 10px" }}>
            <span style={{ fontWeight: 700, color: "#52647a" }}>Optional:</span>
            <span style={{ color: eCategory ? "#176343" : "#52647a" }}>
              {eCategory ? "✓" : "○"} Category
            </span>
            <span style={{ color: eDesc.trim() ? "#176343" : "#52647a" }}>
              {eDesc.trim() ? "✓" : "○"} Description
            </span>
            <span style={{ color: eStart || eEnd ? "#176343" : "#52647a" }}>
              {eStart || eEnd ? "✓" : "○"} Start &amp; End time
            </span>
            <span style={{ color: eTarget.trim() ? "#176343" : "#52647a" }}>
              {eTarget.trim() ? "✓" : "○"} Target participants
            </span>
            <span style={{ color: eVenue.trim() ? "#176343" : "#52647a" }}>
              {eVenue.trim() ? "✓" : "○"} Venue
            </span>
            <span style={{ color: eCollabs.length > 0 ? "#176343" : "#52647a" }}>
              {eCollabs.length > 0 ? "✓" : "○"} Collaborating clubs
            </span>
            <span style={{ color: ePhotos.length > 0 ? "#176343" : "#52647a" }}>
              {ePhotos.length > 0 ? "✓" : "○"} Photos
            </span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="eName">Event name *</label>
          <input
            id="eName"
            type="text"
            value={eName}
            onChange={(e) => setEName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="eCategory">Category</label>
          <select
            id="eCategory"
            value={eCategory}
            onChange={(e) => setECategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="eDesc">Description</label>
          <textarea
            id="eDesc"
            value={eDesc}
            onChange={(e) => setEDesc(e.target.value)}
          />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="eDate">Date *</label>
            <input
              id="eDate"
              type="date"
              value={eDate}
              onChange={(e) => setEDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="eTarget">Target participants</label>
            <input
              id="eTarget"
              type="number"
              min="0"
              max="2147483647"
              step="1"
              value={eTarget}
              onChange={(e) => setETarget(e.target.value)}
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="eStart">Start time</label>
            <input
              id="eStart"
              type="time"
              value={eStart}
              onChange={(e) => setEStart(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="eEnd">End time</label>
            <input
              id="eEnd"
              type="time"
              value={eEnd}
              onChange={(e) => setEEnd(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="eVenue">Venue</label>
          <input
            id="eVenue"
            type="text"
            value={eVenue}
            onChange={(e) => setEVenue(e.target.value)}
          />
        </div>
        <div className="field">
          <label>
            Collaborating clubs{" "}
            <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>
              (optional — co-hosted with other clubs)
            </span>
          </label>
          {otherApproved.length > 0 ? (
            <div className="eb-collab-picker">
              {otherApproved.map((c) => {
                const cid = c.account.officialClubId!;
                const nm = c.account.application.clubName;
                const checked = eCollabs.some((x) => x.clubId === cid);
                return (
                  <label key={cid} className="eb-collab-option">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(ev) =>
                        handleToggleCollab(cid, nm, ev.target.checked)
                      }
                    />
                    <span>{nm}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="hint" style={{ margin: 0 }}>
              No other approved clubs registered yet.
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="eExternal">
            External partners{" "}
            <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>
              (comma-separated, optional)
            </span>
          </label>
          <input
            id="eExternal"
            type="text"
            placeholder="e.g. Red Cross, City Youth Council"
            value={eExternal}
            onChange={(e) => setEExternal(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="ePhotoInput">
            Event photos{" "}
            <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>
              (optional — up to {MAX_EVENT_PHOTOS} images)
            </span>
          </label>
          {ePhotos.length > 0 && (
            <div className="photo-grid" style={{ marginBottom: 8 }}>
              {ePhotos.map((src, i) => (
                <div key={i} className="photo-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Event photo ${i + 1}`} />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() =>
                      setEPhotos(ePhotos.filter((_, idx) => idx !== i))
                    }
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}
          <label htmlFor="ePhotoInput" className="eb-upload-drop">
            <span>&#128247; Click to upload event photos</span>
            <input
              id="ePhotoInput"
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoUpload}
              style={{ display: "none" }}
            />
          </label>
        </div>
        <div className="field">
          <label htmlFor="eStatus">Status override</label>
          <select
            id="eStatus"
            value={eStatus}
            onChange={(e) =>
              setEStatus(e.target.value === "cancelled" ? "cancelled" : "")
            }
          >
            <option value="">Auto (by date)</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="modal-actions">
          {editingId && (
            <LoadingButton
              className="btn danger"
              style={{ marginRight: "auto" }}
              onClick={() => setConfirmDeleteOpen(true)}
              loading={deletingEvent}
              loadingText="Deleting…"
            >
              Delete
            </LoadingButton>
          )}
          <button
            type="button"
            className="btn ghost"
            onClick={() => setModalOpen(false)}
          >
            Cancel
          </button>
          <LoadingButton
            className="btn ghost"
            onClick={() => runSaveEvent()}
            loading={savingEvent}
            loadingText="Saving…"
          >
            Save as draft
          </LoadingButton>
          <button
            type="button"
            className="btn primary"
            onClick={requestSubmitFromModal}
          >
            Submit to admin
          </button>
        </div>
      </Modal>
      <ConfirmModal
        open={Boolean(confirmSubmitId)}
        title="Submit event to admin?"
        message="Send this event to the Office of the Registrar for review and approval?"
        confirmLabel="Submit to admin"
        onConfirm={() => {
          const id = confirmSubmitId;
          setConfirmSubmitId(null);
          if (id) void handleSubmitEvent(id);
        }}
        onCancel={() => setConfirmSubmitId(null)}
      />
      <ConfirmModal
        open={confirmSaveAndSubmit}
        title="Submit event to admin?"
        message={`Send "${eName.trim() || "this event"}" directly to the Office of the Registrar for review?`}
        confirmLabel="Submit to admin"
        onConfirm={() => {
          setConfirmSaveAndSubmit(false);
          handleSaveEvent(true);
        }}
        onCancel={() => setConfirmSaveAndSubmit(false)}
      />
      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete event?"
        message={`Permanently delete "${eName.trim() || "this event"}"? This action cannot be undone.`}
        confirmLabel="Delete event"
        danger
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          void runDeleteEvent();
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
