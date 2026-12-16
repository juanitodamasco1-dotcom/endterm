"use client";

import { GeneratedHistorySummary } from "@/components/GeneratedHistorySummary";
import React, { useMemo, useState } from "react";
import { RegistrarState } from "@/types/registrar";
import {
  BarChart,
  ChartDatum,
  ExecDonutBreakdown,
  ExecKpiCard,
} from "@/components/Charts";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function fmtYmFull(ym: string): string {
  const [y, m] = ym.split("-");
  const mi = parseInt(m || "", 10) - 1;
  return y && SHORT_MONTHS[mi] ? `${SHORT_MONTHS[mi]} ${y}` : ym;
}

export function RegistrarReportsView({ state }: { state: RegistrarState }) {
  const [period, setPeriod] = useState<"6" | "12" | "all">("all");
  const [metric, setMetric] = useState<"events" | "attendance" | "targets" | "clubs">(
    "events"
  );

  const [clubId, setClubId] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [currentMonth] = useState(() => new Date().toLocaleDateString("en-CA").slice(0, 7));
  const [endMonth, setEndMonth] = useState(currentMonth);
  const [startMonth, setStartMonth] = useState("");
  const categories = Array.from(new Set([...state.clubs, ...state.eventApps].map(c => c.category))).sort();
  const filteredClubs = useMemo(() => state.clubs.filter(c => (!clubId || c.id === clubId) && (!category || c.category === category)), [state.clubs, clubId, category]);
  const filteredApps = useMemo(() => state.eventApps.filter(e => (!clubId || e.clubId === clubId) &&
    (!category || e.category === category) && (!status || e.status === status)), [state.eventApps, clubId, category, status]);
  const { activeYms, periodEventApps, rangeLabel, rangeStart } = useMemo(() => {
    const available = [...state.eventApps.map(e => e.date.slice(0, 7)),
      ...state.clubs.map(c => (c.approvedAt || "").slice(0, 7))].filter(ym => /^\d{4}-\d{2}$/.test(ym)).sort();
    const last = endMonth || available.at(-1) || "2026-12";
    const [year, month] = last.split("-").map(Number);
    const from = startMonth || (period === "all" ? available[0] || last :
      new Date(year, month - Number(period), 1).toLocaleDateString("en-CA").slice(0, 7));
    const [fy, fm] = from.split("-").map(Number);
    const count = Math.max(0, (year - fy) * 12 + month - fm + 1);
    const yms = Array.from({ length: count }, (_, i) => {
      const date = new Date(fy, fm - 1 + i, 1);
      return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
    });
    const ymLookup = new Set(yms);
    const apps = filteredApps.filter(e => ymLookup.has(e.date.slice(0, 7)));
    return { activeYms: yms, periodEventApps: apps,
      rangeStart: from, rangeLabel: count ? fmtYmFull(from) + " to " + fmtYmFull(last) : "Choose a valid date range" };
  }, [state.eventApps, state.clubs, filteredApps, endMonth, startMonth, period]);

  const periodClubs = useMemo(() => filteredClubs.filter(c => period === "all" && !startMonth && !c.approvedAt ||
    activeYms.includes((c.approvedAt || "").slice(0, 7))), [filteredClubs, period, startMonth, activeYms]);

  // 4 Executive KPI Cards
  const approvedEventsCount = periodEventApps.filter(
    (a) => a.status === "approved"
  ).length;
  const approvedPct =
    periodEventApps.length > 0
      ? Math.round((approvedEventsCount / periodEventApps.length) * 100)
      : 0;

  const activeClubs = periodClubs.filter((c) => c.status === "active").length;
  const activeClubPct =
    periodClubs.length > 0
      ? Math.round((activeClubs / periodClubs.length) * 100)
      : 0;

  const totalAttendance = periodEventApps.reduce(
    (s, e) => s + (e.target || 0),
    0
  );
  const actualRecorded = periodEventApps.filter(e => e.actualAttendance != null);
  const actualAttendance = actualRecorded.reduce((sum, e) => sum + (e.actualAttendance || 0), 0);
  const issueCount = periodEventApps.reduce((sum, e) => sum + (e.historyIssues?.length || 0), 0);
  const transactionCount = periodEventApps.reduce((sum, e) => sum + (e.historyTransactions?.length || 0), 0);
  const yearly = activeYms.length > 24;
  const totalMembers = periodClubs.reduce((s, c) => s + (c.members || 0), 0);

  // Left card: Monthly activity bars
  const monthlyData: ChartDatum[] = useMemo(() => {
    const months = activeYms.map((ym) => {
      const list = periodEventApps.filter(
        (e) => (e.date || "").slice(0, 7) === ym
      );
      return {
        label: fmtYmFull(ym),
        value:
          metric === "clubs"
            ? periodClubs.filter(c => (c.approvedAt || "").slice(0, 7) === ym).length
            : metric === "attendance"
            ? list.reduce((s, e) => s + (e.actualAttendance || 0), 0)
            : metric === "targets"
            ? list.reduce((s, e) => s + (e.target || 0), 0)
            : list.length,
      };
    });
    if (!yearly) return months;
    const years = new Map<string, number>();
    months.forEach((month, i) => { const year = activeYms[i].slice(0, 4); years.set(year, (years.get(year) || 0) + month.value); });
    return Array.from(years, ([label, value]) => ({ label, value }));
  }, [metric, activeYms, periodEventApps, periodClubs, yearly]);

  const metricTotalNote =
    metric === "events"
      ? `${periodEventApps.length} event proposals in this period`
      : metric === "attendance"
      ? `${actualAttendance.toLocaleString()} recorded attendees across ${actualRecorded.length} events; ${periodEventApps.length - actualRecorded.length} without attendance records`
      : metric === "targets"
      ? `${totalAttendance.toLocaleString()} target attendees in this period`
      : `${periodClubs.length} clubs approved in this period`;

  // Right card: Review status breakdown donut
  const reviewStatusData: ChartDatum[] = useMemo(() => {
    const approved = periodEventApps.filter(
      (a) => a.status === "approved"
    ).length;
    const inProgress = periodEventApps.filter(
      (a) => a.status === "missing"
    ).length;
    const open = periodEventApps.filter((a) => a.status === "pending").length;
    const declined = periodEventApps.filter(
      (a) => a.status === "declined"
    ).length;

    const list: ChartDatum[] = [
      { label: "Approved", value: approved, color: "#1C6E58" },
      { label: "Missing info", value: inProgress, color: "#D4AF47" },
      { label: "Pending review", value: open, color: "#7B8EA3" },
    ];
    if (declined > 0) {
      list.push({ label: "Declined", value: declined, color: "#B92B27" });
    }
    return list;
  }, [periodEventApps]);

  return (
    <>
      <div className="page-head"><div><h1>Reports</h1><p>{rangeLabel}</p></div></div>
      <div className="card report-filters">
        <label>Period<select value={startMonth ? "custom" : period} onChange={e => { setPeriod(e.target.value as "6" | "12" | "all"); setStartMonth(""); }}>
          <option value="custom" disabled>Custom range</option><option value="6">6 months</option><option value="12">12 months</option><option value="all">All time</option>
        </select></label>
        <label>From month<input type="month" value={startMonth || rangeStart} max={endMonth} onChange={e => setStartMonth(e.target.value)} /></label>
        <label>Through month<input type="month" value={endMonth} min={startMonth} onChange={e => setEndMonth(e.target.value)} /></label>
        <label>Club<select value={clubId} onChange={e => setClubId(e.target.value)}><option value="">All clubs</option>
          {state.clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Category<select value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>
          {categories.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Review status<select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>
          <option value="approved">Approved</option><option value="pending">Pending review</option>
          <option value="missing">Missing info</option><option value="declined">Declined</option></select></label>
        <button className="btn" onClick={() => { setPeriod("all"); setEndMonth(currentMonth); setStartMonth(""); setClubId(""); setCategory(""); setStatus(""); }}>Reset filters</button>
      </div>

      <GeneratedHistorySummary events={periodEventApps} />

      <div className="exec-kpi-grid">
        <ExecKpiCard
          label="Event proposals"
          value={periodEventApps.length}
          sub={`${approvedPct}% approved`}
        />
        <ExecKpiCard
          label="Clubs approved in period"
          value={periodClubs.length}
          sub={`${activeClubPct}% active standing`}
        />
        <ExecKpiCard
          label="Target participants"
          value={totalAttendance.toLocaleString()}
          sub="Target participants in period"
        />
        <ExecKpiCard
          label="Student org members"
          value={totalMembers.toLocaleString()}
          sub={`${state.applications.filter((a) => a.status === "pending").length} pending club apps`}
        />
      </div>

      <div className="exec-kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <ExecKpiCard label="Recorded attendance" value={actualRecorded.length ? actualAttendance.toLocaleString() : "Not recorded"} sub={`${actualRecorded.length} events with attendance records`} />
        <ExecKpiCard label="Recorded issues" value={issueCount} sub="Issues linked to filtered events" />
        <ExecKpiCard label="Workflow transactions" value={transactionCount} sub="Recorded event workflow actions in this period" />
      </div>

      <div className="exec-split">
        <div className="card exec-panel">
          <h3 className="exec-panel-title">{yearly ? "Yearly activity" : "Monthly activity"}</h3>
          <p className="exec-panel-sub">
            Event counts, recorded attendance, targets, and club approvals. Longer periods are grouped by year.
          </p>

          <div className="exec-tabs" role="tablist">
            {(
              [
                ["events", "Events"],
                ["attendance", "Actual attendance"],
                ["targets", "Targets"],
                ["clubs", "Clubs"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={metric === k}
                className={`exec-tab${metric === k ? " active" : ""}`}
                onClick={() => setMetric(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="exec-period-note">{metricTotalNote}</div>

          <BarChart
            data={monthlyData}
            barColor="#26476E"
            unit={
              metric === "attendance" || metric === "targets"
                ? "guests"
                : metric === "clubs"
                ? "clubs"
                : "events"
            }
          />
        </div>

        <div className="card exec-panel">
          <h3 className="exec-panel-title">Review status</h3>
          <p className="exec-panel-sub">
            Breakdown of event proposals in the selected period
          </p>
          <ExecDonutBreakdown data={reviewStatusData} centerLabel="Total events" />
        </div>
      </div>
    </>
  );
}
