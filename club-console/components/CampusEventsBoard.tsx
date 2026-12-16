"use client";

import { HistoricalEventDetails } from "@/components/HistoricalEventDetails";

import { ZoomableImage } from "@/components/ZoomableImage";
import { RefreshDataButton } from "@/components/RefreshDataButton";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CATEGORIES, LOGO_SRC, MAX_EVENT_PHOTOS, REVIEW_LABELS } from "@/lib/constants";
import { useFastSearch } from "@/lib/search";
import {
  removeAnnouncement,
  saveAnnouncement,
  toggleAnnouncementPin,
} from "@/lib/store";
import {
  compressImage,
  eventStatusAuto,
  fmtDate,
  fmtDateTime,
  reviewOf,
  todayStr,
  uid,
} from "@/lib/utils";
import { Announcement, Club, ClubEvent, Collaborator } from "@/types/club";
import { LoadingButton, SearchInput, useAsyncAction } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ConfirmModal } from "@/components/ConfirmModal";
import { useToast } from "@/components/ToastProvider";
import { recordAuditLog } from "@/lib/auditLog";

export type ViewerRole = "club" | "admin" | "guest";
type ScopeFilter = "all" | "mine" | "collab";
type KindFilter = "all" | "event" | "announcement";
type DateMode = "all" | "month" | "week" | "day";
type TimeSlot = "any" | "morning" | "afternoon" | "evening" | "custom";

export interface FeedEntry {
  key: string;
  kind: "event" | "announcement";
  id: string;
  title: string;
  body: string;
  category: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  authorType: "club" | "admin";
  clubId: string | null;
  authorName: string;
  collaborators: Collaborator[];
  externalPartners: string[];
  photos: string[];
  pinned: boolean;
  targetParticipants: number | null;
  createdAt: string;
  eventRef?: ClubEvent;
  annRef?: Announcement;
  isOwnClubEvent?: boolean;
}

const TINY_PLACEHOLDER_PREFIX =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";

const CAT_GRADIENTS: Record<string, [string, string]> = {
  Academic: ["#163A5F", "#2563EB"],
  "Arts & Culture": ["#4B1D3F", "#9E3B68"],
  "Community Service": ["#1B4332", "#2D6A4F"],
  Environmental: ["#1E3F20", "#3E7B42"],
  Religious: ["#3B2F63", "#6952A3"],
  "Sports & Recreation": ["#5C2415", "#C05621"],
  "Special Interest": ["#1F3A4D", "#2E7D9B"],
  "Student Governance": ["#1B2B44", "#3E5B7C"],
};

function escXml(s: string): string {
  return s
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clampStr(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function generatedCover(title: string, category: string, sub: string): string {
  const [c1, c2] = CAT_GRADIENTS[category] || ["#1D2837", "#3E5B7C"];
  const safeTitle = escXml(clampStr(title, 36));
  const safeSub = escXml(clampStr(sub, 54));
  const safeCat = escXml((category || "Campus").toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="380" viewBox="0 0 800 380">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="380" fill="url(#g)"/>
    <circle cx="700" cy="70" r="145" fill="rgba(255,255,255,0.08)"/>
    <circle cx="90" cy="330" r="155" fill="rgba(255,255,255,0.05)"/>
    <rect x="44" y="42" width="196" height="28" rx="14" fill="rgba(255,255,255,0.18)"/>
    <text x="142" y="61" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="11" font-weight="700" letter-spacing="1">${safeCat}</text>
    <text x="44" y="206" fill="#FFFFFF" font-family="Georgia,serif" font-size="28" font-weight="700">${safeTitle}</text>
    <text x="44" y="244" fill="rgba(255,255,255,0.84)" font-family="system-ui,sans-serif" font-size="15.5">${safeSub}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function cleanPhotos(
  raw: string[] | undefined,
  fallbackTitle: string,
  category: string,
  authorName: string
): string[] {
  if (!raw || raw.length === 0) return [];
  return raw.map((src) => {
    if (src.startsWith(TINY_PLACEHOLDER_PREFIX)) {
      return generatedCover(fallbackTitle, category, authorName);
    }
    if (src.startsWith("data:image/svg+xml;utf8,")) {
      try {
        const decoded = decodeURIComponent(
          src.slice("data:image/svg+xml;utf8,".length)
        );
        const fixed = decoded.replace(
          /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g,
          "&amp;"
        );
        return `data:image/svg+xml;utf8,${encodeURIComponent(fixed)}`;
      } catch {
        return src;
      }
    }
    return src;
  });
}

function toMins(hhmm: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function fmt12h(hhmm: string): string {
  const mins = toMins(hhmm);
  if (mins === null) return "";
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function formatTimeRange(start: string, end: string): string {
  if (!start) return "All day";
  const s = fmt12h(start);
  const e = end ? fmt12h(end) : "";
  return e ? `${s} – ${e}` : s;
}

function shiftDate(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}

function shiftMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function weekBounds(anchorYmd: string): { start: string; end: string; label: string } {
  const [y, m, d] = anchorYmd.split("-").map(Number);
  const base = new Date(y || 2026, (m || 1) - 1, d || 1);
  const dow = base.getDay(); // 0 = Sun
  const startDt = new Date(base.getFullYear(), base.getMonth(), base.getDate() - dow);
  const endDt = new Date(
    startDt.getFullYear(),
    startDt.getMonth(),
    startDt.getDate() + 6
  );
  const pad = (n: number) => String(n).padStart(2, "0");
  const start = `${startDt.getFullYear()}-${pad(startDt.getMonth() + 1)}-${pad(
    startDt.getDate()
  )}`;
  const end = `${endDt.getFullYear()}-${pad(endDt.getMonth() + 1)}-${pad(
    endDt.getDate()
  )}`;
  const shortFmt = (dt: Date) =>
    dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const label = `${shortFmt(startDt)} – ${shortFmt(endDt)}, ${endDt.getFullYear()}`;
  return { start, end, label };
}

const FEED_SEARCH_FIELDS = (item: FeedEntry): unknown[] => [
  item.title,
  item.body,
  item.authorName,
  item.category,
  item.venue,
  item.date,
  ...item.collaborators.map((c) => c.clubName),
  ...item.externalPartners,
];

export interface CampusEventsBoardProps {
  clubs: Club[];
  announcements: Announcement[];
  viewerRole: ViewerRole;
  activeClub?: Club | null;
  suspended?: boolean;
  standalone?: boolean;
  backHref?: string;
  backLabel?: string;
  onBackClick?: () => void;
  onAnnouncementsChange: (next: Announcement[]) => void;
  onOpenNewEvent?: () => void;
  onEditOwnEvent?: (eventId: string) => void;
  onSubmitOwnEvent?: (eventId: string) => void;
  submittingEventId?: string | null;
}

export function CampusEventsBoard({
  clubs,
  announcements,
  viewerRole,
  activeClub = null,
  suspended = false,
  standalone = false,
  backHref = "/",
  backLabel = "Back to Console",
  onBackClick,
  onAnnouncementsChange,
  onOpenNewEvent,
  onEditOwnEvent,
  onSubmitOwnEvent,
  submittingEventId = null,
}: CampusEventsBoardProps) {
  const { toast } = useToast();

  const myClubId = activeClub?.account.officialClubId || null;
  const myClubName = activeClub?.account.application.clubName || "";

  // --- Filters ---
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");
  const [selectedClubId, setSelectedClubId] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Date filters: All / Month / Week / Day
  const [dateMode, setDateMode] = useState<DateMode>("all");
  const [monthVal, setMonthVal] = useState<string>(() => todayStr().slice(0, 7));
  const [weekAnchor, setWeekAnchor] = useState<string>(() => todayStr());
  const [dayVal, setDayVal] = useState<string>(() => todayStr());

  // Time filters: Any / Morning / Afternoon / Evening / Custom
  const [timeSlot, setTimeSlot] = useState<TimeSlot>("any");
  const [customFrom, setCustomFrom] = useState("09:00");
  const [customTo, setCustomTo] = useState("17:00");

  // --- Announcement Composer Modal ---
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [aTitle, setATitle] = useState("");
  const [aCategory, setACategory] = useState(
    activeClub?.account.application.category || CATEGORIES[0]
  );
  const [aBody, setABody] = useState("");
  const [aDate, setADate] = useState(() => todayStr());
  const [aStart, setAStart] = useState("");
  const [aEnd, setAEnd] = useState("");
  const [aVenue, setAVenue] = useState("");
  const [aPinned, setAPinned] = useState(false);
  const [aPhotos, setAPhotos] = useState<string[]>([]);
  const [aCollabs, setACollabs] = useState<Collaborator[]>([]);

  // --- Detail modal & Lightbox state ---
  const [detailItem, setDetailItem] = useState<FeedEntry | null>(null);
  const [lightbox, setLightbox] = useState<{
    photos: string[];
    index: number;
    title: string;
  } | null>(null);

  const lightboxRef=useRef<HTMLDivElement>(null);
  const lightboxOpen=lightbox!==null;
  useEffect(()=>{
    if(!lightboxOpen)return;
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const focus=requestAnimationFrame(()=>lightboxRef.current?.focus());
    const keydown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();setLightbox(null);}
      if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
        event.preventDefault();const step=event.key==="ArrowLeft"?-1:1;
        setLightbox(value=>value?{...value,index:(value.index+step+value.photos.length)%value.photos.length}:null);
      }
      if(event.key==="Tab"){
        const buttons=lightboxRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        if(!buttons?.length)return;
        if(event.shiftKey&&(document.activeElement===buttons[0]||document.activeElement===lightboxRef.current)){event.preventDefault();buttons[buttons.length-1].focus();}
        else if(!event.shiftKey&&document.activeElement===buttons[buttons.length-1]){event.preventDefault();buttons[0].focus();}
      }
    };
    document.addEventListener("keydown",keydown);
    return()=>{cancelAnimationFrame(focus);document.removeEventListener("keydown",keydown);document.body.style.overflow=previousOverflow;if(previousFocus?.isConnected)previousFocus.focus();};
  },[lightboxOpen]);

  const approvedClubs = useMemo(() => {
    const seen = new Set<string>();
    return clubs.filter((c) => {
      const id = c.account.officialClubId;
      if (c.account.status !== "approved" || !id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [clubs]);

  const otherApprovedClubs = useMemo(
    () =>
      approvedClubs.filter((c) => c.account.officialClubId !== myClubId),
    [approvedClubs, myClubId]
  );

  const canPostAnnouncement =
    viewerRole === "admin" || (viewerRole === "club" && !!myClubId && !suspended);

  // --- Build unified feed entries ---
  const allEntries = useMemo<FeedEntry[]>(() => {
    const list: FeedEntry[] = [];

    // 1. Announcements (published immediately)
    announcements.forEach((a) => {
      list.push({
        key: `ann-${a.id}`,
        kind: "announcement",
        id: a.id,
        title: a.title,
        body: a.body,
        category: a.category || CATEGORIES[0],
        date: a.date || a.createdAt.slice(0, 10),
        startTime: a.startTime || "",
        endTime: a.endTime || "",
        venue: a.venue || "",
        authorType: a.authorType,
        clubId: a.clubId,
        authorName: a.authorType === "admin" ? "Office of Student Affairs (OSA)" : a.authorName,
        collaborators: a.collaborators || [],
        externalPartners: [],
        photos: cleanPhotos(a.photos, a.title, a.category, a.authorName),
        pinned: !!a.pinned,
        targetParticipants: null,
        createdAt: a.createdAt,
        annRef: a,
      });
    });

    // 2. Approved club events (plus active club's own non-approved events when viewing in Club Console)
    approvedClubs.forEach((c) => {
      const cid = c.account.officialClubId!;
      const cname = c.account.application.clubName;
      const isMine = viewerRole === "club" && cid === myClubId;

      (c.events || []).forEach((ev) => {
        const rv = reviewOf(ev);
        if (rv.status !== "approved" && !isMine) return;
        if (ev.status === "cancelled" && !isMine) return;
        list.push({
          key: `ev-${cid}-${ev.id}`,
          kind: "event",
          id: ev.id,
          title: ev.name,
          body: ev.description || "",
          category: ev.category || c.account.application.category,
          date: ev.date,
          startTime: ev.startTime || "",
          endTime: ev.endTime || "",
          venue: ev.venue || "",
          authorType: "club",
          clubId: cid,
          authorName: cname,
          collaborators: ev.collaborators || [],
          externalPartners: ev.externalPartners || [],
          photos: cleanPhotos(ev.photos, ev.name, ev.category, cname),
          pinned: false,
          targetParticipants: ev.targetParticipants || null,
          createdAt: rv.submittedAt || `${ev.date}T00:00:00.000Z`,
          eventRef: ev,
          isOwnClubEvent: isMine,
        });
      });
    });

    return list;
  }, [announcements, approvedClubs, viewerRole, myClubId]);

  // --- Fast indexed text search ---
  const { results: searchedEntries, isSearching } = useFastSearch(
    allEntries,
    FEED_SEARCH_FIELDS,
    search
  );

  const currentWeek = useMemo(() => weekBounds(weekAnchor), [weekAnchor]);

  // --- Apply Scope, Kind, Club, Category, Date (All/Month/Week/Day) & Time filters ---
  const filteredEntries = useMemo(() => {
    return searchedEntries
      .filter((item) => {
        // Content type
        if (kindFilter !== "all" && item.kind !== kindFilter) return false;

        // Scope filter
        if (scopeFilter === "mine") {
          if (viewerRole === "club" && myClubId) {
            if (item.clubId !== myClubId) return false;
          } else if (viewerRole === "admin") {
            if (item.authorType !== "admin") return false;
          }
        } else if (scopeFilter === "collab") {
          const hasPartners =
            item.collaborators.length > 0 || item.externalPartners.length > 0;
          if (!hasPartners) return false;
          if (viewerRole === "club" && myClubId) {
            const involvesMe =
              item.clubId === myClubId ||
              item.collaborators.some((c) => c.clubId === myClubId);
            if (!involvesMe) return false;
          }
        }

        // Specific club dropdown (when available)
        if (selectedClubId !== "all") {
          if (selectedClubId === "__admin__") {
            if (item.authorType !== "admin") return false;
          } else {
            const matchesClub =
              item.clubId === selectedClubId ||
              item.collaborators.some((c) => c.clubId === selectedClubId);
            if (!matchesClub) return false;
          }
        }

        // Category
        if (categoryFilter !== "all" && item.category !== categoryFilter) {
          return false;
        }

        // Date granularity (All / Month / Week / Day)
        if (dateMode === "month" && monthVal) {
          if ((item.date || "").slice(0, 7) !== monthVal) return false;
        } else if (dateMode === "week") {
          if (item.date < currentWeek.start || item.date > currentWeek.end) {
            return false;
          }
        } else if (dateMode === "day" && dayVal) {
          if (item.date !== dayVal) return false;
        }

        // Time-of-day / Custom window filter
        if (timeSlot !== "any") {
          const sMin = toMins(item.startTime);
          if (sMin === null) return false;
          const eMinRaw = toMins(item.endTime);
          const eMin = eMinRaw !== null && eMinRaw >= sMin ? eMinRaw : sMin;

          let winStart = 0;
          let winEnd = 24 * 60 - 1;
          if (timeSlot === "morning") {
            winStart = 6 * 60;
            winEnd = 11 * 60 + 59;
          } else if (timeSlot === "afternoon") {
            winStart = 12 * 60;
            winEnd = 16 * 60 + 59;
          } else if (timeSlot === "evening") {
            winStart = 17 * 60;
            winEnd = 23 * 60 + 59;
          } else if (timeSlot === "custom") {
            winStart = toMins(customFrom) ?? 0;
            winEnd = toMins(customTo) ?? 23 * 60 + 59;
            if (winEnd < winStart) {
              const tmp = winStart;
              winStart = winEnd;
              winEnd = tmp;
            }
          }
          if (sMin > winEnd || eMin < winStart) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.startTime || "").localeCompare(a.startTime || "");
      });
  }, [
    searchedEntries,
    kindFilter,
    scopeFilter,
    viewerRole,
    myClubId,
    selectedClubId,
    categoryFilter,
    dateMode,
    monthVal,
    currentWeek,
    dayVal,
    timeSlot,
    customFrom,
    customTo,
  ]);

  const [feedPaging, setFeedPaging] = useState({ key: "", page: 0 });
  const feedKey = filteredEntries.map(item => item.key).join("|");
  const feedPage = feedPaging.key === feedKey ? Math.min(feedPaging.page, Math.max(0, Math.ceil(filteredEntries.length / 24)-1)) : 0;
  const feedPages = Math.max(1, Math.ceil(filteredEntries.length / 24));

  const hasActiveFilters =
    !!search ||
    kindFilter !== "all" ||
    scopeFilter !== "all" ||
    selectedClubId !== "all" ||
    categoryFilter !== "all" ||
    dateMode !== "all" ||
    timeSlot !== "any";

  const resetFilters = () => {
    setSearch("");
    setKindFilter("all");
    setScopeFilter("all");
    setSelectedClubId("all");
    setCategoryFilter("all");
    setDateMode("all");
    setTimeSlot("any");
  };

  // --- Composer Actions ---
  const openComposer = (ann?: Announcement) => {
    if (ann) {
      setEditingAnnId(ann.id);
      setATitle(ann.title);
      setACategory(ann.category || CATEGORIES[0]);
      setABody(ann.body);
      setADate(ann.date || todayStr());
      setAStart(ann.startTime || "");
      setAEnd(ann.endTime || "");
      setAVenue(ann.venue || "");
      setAPinned(!!ann.pinned);
      setAPhotos((ann.photos || []).slice());
      setACollabs((ann.collaborators || []).slice());
    } else {
      setEditingAnnId(null);
      setATitle("");
      setACategory(activeClub?.account.application.category || CATEGORIES[0]);
      setABody("");
      setADate(todayStr());
      setAStart("");
      setAEnd("");
      setAVenue("");
      setAPinned(false);
      setAPhotos([]);
      setACollabs([]);
    }
    setComposerOpen(true);
  };

  const handlePhotoUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(ev.target.files || []);
    ev.target.value = "";
    const next = aPhotos.slice();
    for (const file of files) {
      if (next.length >= MAX_EVENT_PHOTOS) {
        toast(`Up to ${MAX_EVENT_PHOTOS} photos per post.`, true);
        break;
      }
      try {
        next.push(await compressImage(file));
      } catch {
        toast(`Couldn't read ${file.name}.`, true);
      }
    }
    setAPhotos(next);
  };

  const toggleCollabClub = (cid: string, cname: string, checked: boolean) => {
    if (checked) {
      if (!aCollabs.some((x) => x.clubId === cid)) {
        setACollabs([...aCollabs, { clubId: cid, clubName: cname }]);
      }
    } else {
      setACollabs(aCollabs.filter((x) => x.clubId !== cid));
    }
  };

  const handleSaveAnnouncement = () => {
    const title = aTitle.trim();
    const body = aBody.trim();
    if (!title || !body) {
      toast("Title and message are required.", true);
      return;
    }
    if (!aDate) {
      toast("Please choose a date.", true);
      return;
    }
    if (aStart && aEnd && aEnd <= aStart) {
      toast("End time must be after start time.", true);
      return;
    }

    const existing = editingAnnId
      ? announcements.find((x) => x.id === editingAnnId)
      : null;

    const record: Announcement = {
      id: existing ? existing.id : uid("ANN"),
      authorType: existing
        ? existing.authorType
        : viewerRole === "admin"
        ? "admin"
        : "club",
      clubId: existing
        ? existing.clubId
        : viewerRole === "admin"
        ? null
        : myClubId,
      authorName: existing
        ? existing.authorName
        : viewerRole === "admin"
        ? "Office of Student Affairs (OSA)"
        : myClubName || "Student Club",
      category: aCategory || CATEGORIES[0],
      title,
      body,
      date: aDate,
      startTime: aStart,
      endTime: aEnd,
      venue: aVenue.trim(),
      pinned: viewerRole === "admin" ? aPinned : existing?.pinned || false,
      photos: aPhotos.slice(),
      collaborators: aCollabs.slice(),
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    const next = saveAnnouncement(record, (m) => toast(m, true));
    onAnnouncementsChange(next);
    setComposerOpen(false);
    toast(existing ? "Announcement updated." : "Announcement published to the campus board.");
    void recordAuditLog({
      actor:
        viewerRole === "admin"
          ? "registrar"
          : activeClub?.account.application.adviserEmail || "club-user",
      actorRole: viewerRole === "admin" ? "registrar" : "club_officer",
      console: viewerRole === "admin" ? "Registrar Console" : "Club Console",
      clubId:
        viewerRole === "admin"
          ? null
          : activeClub?.account.officialClubId ||
            activeClub?.account.application.appId ||
            null,
      clubName:
        viewerRole === "admin"
          ? null
          : activeClub?.account.application.clubName || null,
      action: existing ? "ANNOUNCEMENT_EDITED" : "ANNOUNCEMENT_CREATED",
      targetType: "announcement",
      targetId: record.id,
      result: "success",
      summary: `${existing ? "Updated" : "Published"} announcement "${record.title}".`,
      details: {
        title: record.title,
        category: record.category,
        date: record.date,
        photoCount: record.photos.length,
      },
    });
  };

  const [runSaveAnn, savingAnn] = useAsyncAction(handleSaveAnnouncement, 400);

  const [pendingDeleteAnn, setPendingDeleteAnn] = useState<Announcement | null>(
    null
  );

  const handleDeleteAnn = (ann: Announcement) => {
    setPendingDeleteAnn(ann);
  };

  const confirmDeleteAnn = () => {
    if (!pendingDeleteAnn) return;
    const next = removeAnnouncement(pendingDeleteAnn.id, (m) => toast(m, true));
    onAnnouncementsChange(next);
    void recordAuditLog({
      actor:
        viewerRole === "admin"
          ? "registrar"
          : activeClub?.account.application.adviserEmail || "club-user",
      actorRole: viewerRole === "admin" ? "registrar" : "club_officer",
      console: viewerRole === "admin" ? "Registrar Console" : "Club Console",
      clubId: pendingDeleteAnn.clubId,
      clubName: pendingDeleteAnn.authorName,
      action: "ANNOUNCEMENT_DELETED",
      targetType: "announcement",
      targetId: pendingDeleteAnn.id,
      result: "success",
      summary: `Deleted announcement "${pendingDeleteAnn.title}".`,
      details: { title: pendingDeleteAnn.title },
    });
    setPendingDeleteAnn(null);
    toast("Announcement deleted.");
  };

  const handlePinToggle = (ann: Announcement) => {
    const next = toggleAnnouncementPin(ann.id, (m) => toast(m, true));
    onAnnouncementsChange(next);
    toast(ann.pinned ? "Unpinned announcement." : "Pinned to top of feed.");
    void recordAuditLog({
      actor:
        viewerRole === "admin"
          ? "registrar"
          : activeClub?.account.application.adviserEmail || "club-user",
      actorRole: viewerRole === "admin" ? "registrar" : "club_officer",
      console: viewerRole === "admin" ? "Registrar Console" : "Club Console",
      clubId: ann.clubId,
      clubName: ann.authorName,
      action: ann.pinned ? "ANNOUNCEMENT_UNPINNED" : "ANNOUNCEMENT_PINNED",
      targetType: "announcement",
      targetId: ann.id,
      result: "success",
      oldValue: ann.pinned ? "pinned" : "unpinned",
      newValue: ann.pinned ? "unpinned" : "pinned",
      summary: `${ann.pinned ? "Unpinned" : "Pinned"} announcement "${ann.title}".`,
      details: { title: ann.title },
    });
  };

  const canManageAnn = (ann: Announcement): boolean => {
    if (viewerRole === "admin") return true;
    if (viewerRole === "club" && myClubId && ann.clubId === myClubId) return true;
    return false;
  };

  // Summary counts
  const upcomingCount = useMemo(
    () =>
      allEntries.filter(
        (x) =>
          x.kind === "event" &&
          x.eventRef &&
          eventStatusAuto(x.eventRef) === "upcoming"
      ).length,
    [allEntries]
  );
  const annCount = announcements.length;
  const collabCount = useMemo(
    () =>
      allEntries.filter(
        (x) => x.collaborators.length > 0 || x.externalPartners.length > 0
      ).length,
    [allEntries]
  );

  const content = (
    <>
      {/* Standalone External Topbar */}
      {standalone && (
        <header className="eb-topbar">
          <div className="eb-topbar-inner">
            <div className="eb-brand">
              <div className="brand-mark">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOGO_SRC} alt="Logo" />
              </div>
              <div>
                <div className="eb-brand-title">Campus Events &amp; Announcements</div>
                <div className="eb-brand-sub">
                  JDJS University · Shared Student Organizations &amp; OSA Feed
                </div>
              </div>
            </div>

            <div className="eb-topbar-actions">
              <span className="eb-role-chip">
                {viewerRole === "admin"
                  ? "Signed in · OSA"
                  : viewerRole === "club" && myClubName
                  ? `Signed in · ${myClubName}`
                  : "Public Campus Feed"}
              </span>
              {canPostAnnouncement && (
                <button
                  type="button"
                  className="btn primary small"
                  onClick={() => openComposer()}
                >
                  + Post announcement
                </button>
              )}
              {viewerRole === "club" && onOpenNewEvent && !suspended && (
                <button
                  type="button"
                  className="btn small"
                  onClick={onOpenNewEvent}
                >
                  + New event
                </button>
              )}
              {onBackClick ? (
                <button
                  type="button"
                  className="btn primary small"
                  onClick={onBackClick}
                >
                  {backLabel}
                </button>
              ) : (
                <Link href={backHref} className="btn ghost small">
                  &larr; {backLabel}
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      <div className={standalone ? "eb-standalone-container" : ""}>
        {standalone && (
          <div className="eb-hero-banner">
            <div>
              <h1>Campus Bulletin &amp; Events Hub</h1>
              <p>
                Official OSA notices, student club announcements, photo
                highlights, and upcoming campus events in one place.
              </p>
            </div>
            <RefreshDataButton />
            <div className="eb-hero-stats">
              <div className="eb-mini-stat">
                <span className="num">{upcomingCount}</span>
                <span className="lbl">Upcoming Events</span>
              </div>
              <div className="eb-mini-stat">
                <span className="num">{annCount}</span>
                <span className="lbl">Announcements</span>
              </div>
              <div className="eb-mini-stat">
                <span className="num">{collabCount}</span>
                <span className="lbl">Collaborations</span>
              </div>
              <div className="eb-mini-stat">
                <span className="num">{approvedClubs.length}</span>
                <span className="lbl">Active Clubs</span>
              </div>
            </div>
          </div>
        )}

        {/* Embedded Action Bar (when inside Club or OSA Console) */}
        {!standalone && (
          <div className="eb-inline-toolbar">
            <div className="eb-inline-stats">
              <span>
                <b>{upcomingCount}</b> upcoming
              </span>
              <span>·</span>
              <span>
                <b>{annCount}</b> announcements
              </span>
              <span>·</span>
              <span>
                <b>{collabCount}</b> collaborations
              </span>
            </div>
            <div className="eb-inline-actions">
              {canPostAnnouncement && (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => openComposer()}
                >
                  + Post announcement
                </button>
              )}
              <Link href="/events" className="btn">
                Open External Board &#8599;
              </Link>
            </div>
          </div>
        )}

        {/* Comprehensive Filter Control Panel */}
        <div className="card eb-filter-panel">
          <div className="eb-filter-top">
            {/* Scope Filter: All / Only Ours / With Others */}
            <div className="eb-seg-group" role="group" aria-label="Club scope filter">
              <button
                type="button"
                className={`eb-seg${scopeFilter === "all" ? " active" : ""}`}
                onClick={() => setScopeFilter("all")}
              >
                All Campus
              </button>
              {viewerRole === "club" && myClubId && (
                <button
                  type="button"
                  className={`eb-seg${scopeFilter === "mine" ? " active" : ""}`}
                  onClick={() => setScopeFilter("mine")}
                >
                  Only Ours
                </button>
              )}
              {viewerRole === "admin" && (
                <button
                  type="button"
                  className={`eb-seg${scopeFilter === "mine" ? " active" : ""}`}
                  onClick={() => setScopeFilter("mine")}
                >
                  OSA Only
                </button>
              )}
              <button
                type="button"
                className={`eb-seg${scopeFilter === "collab" ? " active" : ""}`}
                onClick={() => setScopeFilter("collab")}
              >
                With Others
              </button>
            </div>

            {/* Post Type Filter */}
            <div className="eb-seg-group" role="group" aria-label="Post type filter">
              <button
                type="button"
                className={`eb-seg${kindFilter === "all" ? " active" : ""}`}
                onClick={() => setKindFilter("all")}
              >
                All Posts
              </button>
              <button
                type="button"
                className={`eb-seg${kindFilter === "event" ? " active" : ""}`}
                onClick={() => setKindFilter("event")}
              >
                Events
              </button>
              <button
                type="button"
                className={`eb-seg${kindFilter === "announcement" ? " active" : ""}`}
                onClick={() => setKindFilter("announcement")}
              >
                Announcements
              </button>
            </div>

            {/* Search Input */}
            <div className="eb-search-slot">
              <SearchInput
                id="campusBoardSearch"
                value={search}
                onChange={setSearch}
                placeholder="Search title, club, venue, category…"
                isSearching={isSearching}
                count={filteredEntries.length}
              />
            </div>
          </div>

          {/* Second Row: Date Granularity (All / Month / Week / Day) + Time + Category/Club */}
          <div className="eb-filter-bottom">
            <div className="eb-filter-cluster">
              <span className="eb-filter-label">Date</span>
              <div className="eb-seg-group compact" role="group" aria-label="Date range mode">
                {(["all", "month", "week", "day"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`eb-seg${dateMode === m ? " active" : ""}`}
                    onClick={() => setDateMode(m)}
                  >
                    {m === "all"
                      ? "All"
                      : m === "month"
                      ? "Month"
                      : m === "week"
                      ? "Week"
                      : "Day"}
                  </button>
                ))}
              </div>

              {dateMode === "month" && (
                <div className="eb-date-stepper">
                  <button
                    type="button"
                    className="eb-step-btn"
                    aria-label="Previous month"
                    onClick={() => setMonthVal((v) => shiftMonth(v, -1))}
                  >
                    &lsaquo;
                  </button>
                  <input
                    type="month"
                    aria-label="Filter month"
                    value={monthVal}
                    onChange={(e) => setMonthVal(e.target.value)}
                  />
                  <button
                    type="button"
                    className="eb-step-btn"
                    aria-label="Next month"
                    onClick={() => setMonthVal((v) => shiftMonth(v, 1))}
                  >
                    &rsaquo;
                  </button>
                </div>
              )}

              {dateMode === "week" && (
                <div className="eb-date-stepper">
                  <button
                    type="button"
                    className="eb-step-btn"
                    aria-label="Previous week"
                    onClick={() => setWeekAnchor((v) => shiftDate(v, -7))}
                  >
                    &lsaquo;
                  </button>
                  <span className="eb-week-chip">{currentWeek.label}</span>
                  <button
                    type="button"
                    className="eb-step-btn"
                    aria-label="Next week"
                    onClick={() => setWeekAnchor((v) => shiftDate(v, 7))}
                  >
                    &rsaquo;
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setWeekAnchor(todayStr())}
                  >
                    This week
                  </button>
                </div>
              )}

              {dateMode === "day" && (
                <div className="eb-date-stepper">
                  <button
                    type="button"
                    className="eb-step-btn"
                    aria-label="Previous day"
                    onClick={() => setDayVal((v) => shiftDate(v, -1))}
                  >
                    &lsaquo;
                  </button>
                  <input
                    type="date"
                    aria-label="Filter day"
                    value={dayVal}
                    onChange={(e) => setDayVal(e.target.value)}
                  />
                  <button
                    type="button"
                    className="eb-step-btn"
                    aria-label="Next day"
                    onClick={() => setDayVal((v) => shiftDate(v, 1))}
                  >
                    &rsaquo;
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setDayVal(todayStr())}
                  >
                    Today
                  </button>
                </div>
              )}
            </div>

            {/* Time Filter */}
            <div className="eb-filter-cluster">
              <span className="eb-filter-label">Time</span>
              <select
                className="eb-compact-select"
                aria-label="Filter by time of day"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value as TimeSlot)}
              >
                <option value="any">Any Time</option>
                <option value="morning">Morning (6 AM – 12 PM)</option>
                <option value="afternoon">Afternoon (12 PM – 5 PM)</option>
                <option value="evening">Evening (5 PM – 12 AM)</option>
                <option value="custom">Custom Time Range…</option>
              </select>

              {timeSlot === "custom" && (
                <div className="eb-time-range">
                  <span>From</span>
                  <input
                    type="time"
                    aria-label="From time"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                  <span>to</span>
                  <input
                    type="time"
                    aria-label="To time"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Organization & Category Dropdowns */}
            <div className="eb-filter-cluster" style={{ marginLeft: "auto" }}>
              <select
                className="eb-compact-select"
                aria-label="Filter by organization"
                value={selectedClubId}
                onChange={(e) => setSelectedClubId(e.target.value)}
              >
                <option value="all">All Organizations</option>
                <option value="__admin__">Office of Student Affairs (OSA)</option>
                {approvedClubs.map((c) => (
                  <option
                    key={c.account.officialClubId!}
                    value={c.account.officialClubId!}
                  >
                    {c.account.application.clubName}
                  </option>
                ))}
              </select>

              <select
                className="eb-compact-select"
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">All Categories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={resetFilters}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Feed Grid */}
        <div className={isSearching ? "is-stale" : undefined}>
          {filteredEntries.length === 0 ? (
            <div className="card">
              <div className="empty">
                <div className="big">No matching events or announcements</div>
                <div>
                  Try adjusting your scope, date, or time filters—or post a new
                  update to the board.
                </div>
                {hasActiveFilters && (
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn small"
                      onClick={resetFilters}
                    >
                      Clear all filters
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="eb-feed-grid">
              {filteredEntries.slice(feedPage*24,feedPage*24+24).map((item) => {
                const evStatus = item.eventRef
                  ? eventStatusAuto(item.eventRef)
                  : null;
                const rv = item.eventRef ? reviewOf(item.eventRef) : null;
                const collabNames = [
                  ...item.collaborators.map((c) => c.clubName),
                  ...item.externalPartners,
                ];
                const submitLabel =
                  item.isOwnClubEvent && rv
                    ? rv.status === "draft"
                      ? "Submit for review"
                      : rv.status === "declined" || rv.status === "missing"
                      ? "Resubmit"
                      : ""
                    : "";

                return (
                  <article
                    key={item.key}
                    className={`card eb-post-card${item.pinned ? " is-pinned" : ""}`}
                  >
                    {/* Visual Cover / Photo Strip */}
                    {item.photos.length > 0 && (
                      <div
                        className={`eb-card-media count-${Math.min(
                          item.photos.length,
                          3
                        )}`}
                      >
                        {item.photos.slice(0, 3).map((src, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="eb-media-tile"
                            onClick={() =>
                              setLightbox({
                                photos: item.photos,
                                index: idx,
                                title: item.title,
                              })
                            }
                            title="Click to view full photo"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={src}
                              alt={`${item.title} photo ${idx + 1}`}
                            />
                            {idx === 2 && item.photos.length > 3 && (
                              <span className="eb-media-more">
                                +{item.photos.length - 3} more
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="eb-card-body">
                      {/* Top Badges */}
                      <div className="eb-badge-row">
                        {item.pinned && (
                          <span className="eb-pill pinned">Pinned</span>
                        )}
                        <span
                          className={`eb-pill ${
                            item.authorType === "admin"
                              ? "admin"
                              : item.kind === "announcement"
                              ? "announcement"
                              : "event"
                          }`}
                        >
                          {item.authorType === "admin"
                            ? "Official Notice"
                            : item.kind === "announcement"
                            ? "Announcement"
                            : "Campus Event"}
                        </span>
                        <span className="eb-pill subtle">{item.category}</span>
                        {evStatus && (
                          <span className={`badge ${evStatus}`}>{evStatus}</span>
                        )}
                        {item.isOwnClubEvent && rv && rv.status !== "approved" && (
                          <span className={`badge rv-${rv.status}`}>
                            {REVIEW_LABELS[rv.status]}
                          </span>
                        )}
                      </div>

                      {/* Author & Collaborators */}
                      <div className="eb-author-line">
                        <span className="eb-author-avatar">
                          {item.authorName.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="eb-author-meta">
                          <span className="eb-author-name">{item.authorName}</span>
                          {collabNames.length > 0 && (
                            <span className="eb-collab-tag">
                              with {collabNames.join(", ")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Title & Description */}
                      <h3 className="eb-post-title">{item.title}</h3>
                      {item.body && <p className="eb-post-desc">{item.body}</p>}

                      {/* Schedule & Venue Chips */}
                      <div className="eb-meta-chips">
                        <span className="eb-meta-chip">
                          &#128197; {fmtDate(item.date)}
                        </span>
                        <span className="eb-meta-chip">
                          &#128337; {formatTimeRange(item.startTime, item.endTime)}
                        </span>
                        {item.venue && (
                          <span className="eb-meta-chip">
                            &#128205; {item.venue}
                          </span>
                        )}
                        {item.targetParticipants && (
                          <span className="eb-meta-chip">
                            &#128101; {item.targetParticipants} target
                          </span>
                        )}
                      </div>

                      {/* Review note if club's own event needs attention */}
                      {item.isOwnClubEvent &&
                        rv &&
                        (rv.status === "declined" || rv.status === "missing") &&
                        rv.note && (
                          <div className="eb-review-callout">
                            <b>
                              {rv.status === "declined" ? "Declined" : "Missing info"}:
                            </b>{" "}
                            {rv.note}
                          </div>
                        )}

                      {/* Footer Actions */}
                      <div className="eb-card-foot">
                        <span className="eb-posted-at">
                          {item.kind === "announcement"
                            ? `Posted ${fmtDateTime(item.createdAt)}`
                            : item.photos.length > 0
                            ? `${item.photos.length} photo${
                                item.photos.length > 1 ? "s" : ""
                              }`
                            : "Official schedule"}
                        </span>

                        <div className="eb-card-actions">
                          <button
                            type="button"
                            className="btn ghost small"
                            onClick={() => setDetailItem(item)}
                          >
                            Details
                          </button>
                          {item.annRef && viewerRole === "admin" && (
                            <button
                              type="button"
                              className="btn ghost small"
                              onClick={() => handlePinToggle(item.annRef!)}
                            >
                              {item.pinned ? "Unpin" : "Pin"}
                            </button>
                          )}
                          {item.annRef && canManageAnn(item.annRef) && (
                            <>
                              <button
                                type="button"
                                className="btn small"
                                onClick={() => openComposer(item.annRef)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn danger small"
                                onClick={() => handleDeleteAnn(item.annRef!)}
                              >
                                Delete
                              </button>
                            </>
                          )}
                          {item.isOwnClubEvent && onEditOwnEvent && (
                            <button
                              type="button"
                              className="btn small"
                              onClick={() => onEditOwnEvent(item.id)}
                            >
                              Edit
                            </button>
                          )}
                          {submitLabel && onSubmitOwnEvent && (
                            <LoadingButton
                              className="btn primary small"
                              onClick={() => onSubmitOwnEvent(item.id)}
                              loading={submittingEventId === item.id}
                              loadingText="Sending…"
                            >
                              {submitLabel}
                            </LoadingButton>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {filteredEntries.length > 24 && <nav className="feed-pagination" aria-label="Campus feed pages"><button type="button" className="btn small" disabled={feedPage === 0} onClick={() => setFeedPaging({ key: feedKey, page: feedPage-1 })}>Previous page</button><span>Page {feedPage+1} of {feedPages} · {filteredEntries.length} posts</span><button type="button" className="btn small" disabled={feedPage+1 >= feedPages} onClick={() => setFeedPaging({ key: feedKey, page: feedPage+1 })}>Next page</button></nav>}
        </div>
      </div>

      {/* Post / Edit Announcement Modal */}
      <Modal open={composerOpen} onClose={() => setComposerOpen(false)}>
        <h2>
          {editingAnnId
            ? "Edit announcement"
            : viewerRole === "admin"
            ? "Post official announcement"
            : "Post club announcement"}
        </h2>
        <p className="card-sub" style={{ marginTop: "-10px" }}>
          Posting as{" "}
          <b>
            {viewerRole === "admin"
              ? "Office of Student Affairs (OSA)"
              : myClubName || "Your Club"}
          </b>
          . Announcements go live immediately on the campus board.
        </p>

        <div
          style={{
            background: "rgba(15, 23, 42, 0.55)",
            border: "1px solid var(--line)",
            borderRadius: "10px",
            padding: "10px 12px",
            marginBottom: "14px",
            fontSize: "12.5px",
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: "6px", color: "#fbbf24" }}>
            Announcement Checklist
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 12px", marginBottom: "8px" }}>
            <span style={{ color: aTitle.trim() ? "#4ade80" : "#f8fafc" }}>
              {aTitle.trim() ? "✓" : "○"} <b>Headline</b> (Required)
            </span>
            <span style={{ color: aBody.trim() ? "#4ade80" : "#f8fafc" }}>
              {aBody.trim() ? "✓" : "○"} <b>Message</b> (Required)
            </span>
            <span style={{ color: aDate ? "#4ade80" : "#f8fafc" }}>
              {aDate ? "✓" : "○"} <b>Date</b> (Required)
            </span>
          </div>
          <div style={{ color: "var(--muted)", fontSize: "11.5px", lineHeight: 1.5, display: "flex", flexWrap: "wrap", gap: "6px 10px" }}>
            <span style={{ fontWeight: 700, color: "#cbd5e1" }}>Optional:</span>
            <span style={{ color: aCategory ? "#4ade80" : "var(--muted)" }}>
              {aCategory ? "✓" : "○"} Category
            </span>
            <span style={{ color: aStart || aEnd ? "#4ade80" : "var(--muted)" }}>
              {aStart || aEnd ? "✓" : "○"} Time
            </span>
            <span style={{ color: aVenue.trim() ? "#4ade80" : "var(--muted)" }}>
              {aVenue.trim() ? "✓" : "○"} Venue
            </span>
            <span style={{ color: aPhotos.length > 0 ? "#4ade80" : "var(--muted)" }}>
              {aPhotos.length > 0 ? "✓" : "○"} Photos
            </span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="annTitle">Headline *</label>
          <input
            id="annTitle"
            type="text"
            placeholder="e.g. General Assembly & Open Auditions"
            value={aTitle}
            onChange={(e) => setATitle(e.target.value)}
          />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="annCategory">Category</label>
            <select
              id="annCategory"
              value={aCategory}
              onChange={(e) => setACategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="annDate">Date *</label>
            <input
              id="annDate"
              type="date"
              value={aDate}
              onChange={(e) => setADate(e.target.value)}
            />
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="annStart">Start time (optional)</label>
            <input
              id="annStart"
              type="time"
              value={aStart}
              onChange={(e) => setAStart(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="annEnd">End time (optional)</label>
            <input
              id="annEnd"
              type="time"
              value={aEnd}
              onChange={(e) => setAEnd(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="annVenue">Venue / Location (optional)</label>
          <input
            id="annVenue"
            type="text"
            placeholder="e.g. University Auditorium or Online"
            value={aVenue}
            onChange={(e) => setAVenue(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="annBody">Announcement details *</label>
          <textarea
            id="annBody"
            rows={4}
            placeholder="Share details, schedules, registration info, or reminders…"
            value={aBody}
            onChange={(e) => setABody(e.target.value)}
          />
        </div>

        {/* Collaborating clubs selector (for "With Others" announcements) */}
        {(viewerRole === "club" ? otherApprovedClubs : approvedClubs).length > 0 && (
          <div className="field">
            <label>
              Tag collaborating clubs{" "}
              <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>
                (optional — appears under &ldquo;With Others&rdquo;)
              </span>
            </label>
            <div className="eb-collab-picker">
              {(viewerRole === "club" ? otherApprovedClubs : approvedClubs).map(
                (c) => {
                  const cid = c.account.officialClubId!;
                  const cname = c.account.application.clubName;
                  const checked = aCollabs.some((x) => x.clubId === cid);
                  return (
                    <label key={cid} className="eb-collab-option">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(ev) =>
                          toggleCollabClub(cid, cname, ev.target.checked)
                        }
                      />
                      <span>{cname}</span>
                    </label>
                  );
                }
              )}
            </div>
          </div>
        )}

        {/* Photo Upload Dropzone */}
        <div className="field">
          <label htmlFor="annPhotos">
            Photos &amp; posters{" "}
            <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>
              (up to {MAX_EVENT_PHOTOS} images)
            </span>
          </label>
          {aPhotos.length > 0 && (
            <div className="photo-grid" style={{ marginBottom: 8 }}>
              {aPhotos.map((src, i) => (
                <div key={i} className="photo-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Upload ${i + 1}`} />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() =>
                      setAPhotos(aPhotos.filter((_, idx) => idx !== i))
                    }
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}
          <label htmlFor="annPhotos" className="eb-upload-drop">
            <span>&#128247; Click to upload photos or event posters</span>
            <input
              id="annPhotos"
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoUpload}
              style={{ display: "none" }}
            />
          </label>
        </div>

        {viewerRole === "admin" && (
          <label className="eb-pin-check">
            <input
              type="checkbox"
              checked={aPinned}
              onChange={(e) => setAPinned(e.target.checked)}
            />
            <span>Pin this official announcement to the top of the feed</span>
          </label>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => setComposerOpen(false)}
          >
            Cancel
          </button>
          <LoadingButton
            className="btn primary"
            onClick={() => runSaveAnn()}
            loading={savingAnn}
            loadingText="Publishing…"
          >
            {editingAnnId ? "Save changes" : "Publish announcement"}
          </LoadingButton>
        </div>
      </Modal>

      {/* Multi-photo Lightbox Viewer */}
      {lightbox && (
        <div
          ref={lightboxRef}
          tabIndex={-1}
          aria-modal="true"
          className="lightbox"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-label={lightbox.title}
        >
          <div
            className="eb-lightbox-inner zoom-enabled"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="eb-lightbox-bar">
              <span>
                {lightbox.title} ({lightbox.index + 1} / {lightbox.photos.length})
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                {lightbox.photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() =>
                        setLightbox({
                          ...lightbox,
                          index:
                            (lightbox.index - 1 + lightbox.photos.length) %
                            lightbox.photos.length,
                        })
                      }
                    >
                      &lsaquo; Prev
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() =>
                        setLightbox({
                          ...lightbox,
                          index: (lightbox.index + 1) % lightbox.photos.length,
                        })
                      }
                    >
                      Next &rsaquo;
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn primary small"
                  onClick={() => setLightbox(null)}
                >
                  Close
                </button>
              </div>
            </div>
            <ZoomableImage key={lightbox.index+":"+lightbox.photos[lightbox.index]} src={lightbox.photos[lightbox.index]} alt={lightbox.title} />
          </div>
        </div>
      )}
      <ConfirmModal
        open={Boolean(pendingDeleteAnn)}
        title="Delete announcement?"
        message={
          pendingDeleteAnn
            ? `Permanently delete "${pendingDeleteAnn.title}" from the campus board? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete announcement"
        danger
        onConfirm={confirmDeleteAnn}
        onCancel={() => setPendingDeleteAnn(null)}
      />
      <Modal open={Boolean(detailItem) && !lightbox} onClose={() => setDetailItem(null)}>
        {detailItem && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
              <span className="pill approved">
                {detailItem.kind === "announcement" ? "Announcement" : "Campus Event"}
              </span>
              {detailItem.category && (
                <span className="pill">{detailItem.category}</span>
              )}
              {detailItem.eventRef && (
                <span className="pill">{eventStatusAuto(detailItem.eventRef)}</span>
              )}
            </div>
            <h2 style={{ marginBottom: "4px" }}>{detailItem.title}</h2>
            <p className="card-sub" style={{ marginTop: 0 }}>
              {detailItem.authorName}
              {detailItem.collaborators.length > 0 &&
                ` · with ${detailItem.collaborators.map((c) => c.clubName).join(", ")}`}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "14px" }}>
              {detailItem.date && (
                <span className="eb-meta-chip">&#128197; {fmtDate(detailItem.date)}</span>
              )}
              {(detailItem.startTime || detailItem.endTime) && (
                <span className="eb-meta-chip">
                  &#128339;{" "}
                  {detailItem.startTime && detailItem.endTime
                    ? `${detailItem.startTime} – ${detailItem.endTime}`
                    : detailItem.startTime || detailItem.endTime}
                </span>
              )}
              {detailItem.venue && (
                <span className="eb-meta-chip">&#128205; {detailItem.venue}</span>
              )}
              {detailItem.targetParticipants && (
                <span className="eb-meta-chip">&#128101; {detailItem.targetParticipants} target</span>
              )}
            </div>
            <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, marginBottom: "16px" }}>
              {detailItem.body || "No additional details provided."}
            </p>
            <HistoricalEventDetails event={detailItem.eventRef} />
            {detailItem.photos.length > 0 && (
              <div style={{ marginBottom: "16px" }}>
                <div style={{ fontSize: "11.5px", color: "var(--muted)", marginBottom: "6px" }}>
                  Attached photos ({detailItem.photos.length}) — click any photo to enlarge
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                    gap: "10px",
                  }}
                >
                  {detailItem.photos.map((src, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setLightbox({
                          photos: detailItem.photos,
                          index: idx,
                          title: detailItem.title,
                        })
                      }
                      style={{
                        padding: 0,
                        border: "1px solid var(--line)",
                        borderRadius: "8px",
                        overflow: "hidden",
                        cursor: "zoom-in",
                        background: "transparent",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={src}
                        alt={`${detailItem.title} photo ${idx + 1}`}
                        style={{
                          width: "100%",
                          height: "120px",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => setDetailItem(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );

  return content;
}
