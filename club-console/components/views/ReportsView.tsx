"use client";

import { GeneratedHistorySummary } from "@/components/GeneratedHistorySummary";
import React, { useMemo, useState } from "react";
import { reviewOf } from "@/lib/utils";
import { Club } from "@/types/club";
import {
  BarChart,
  ChartDatum,
  ExecDonutBreakdown,
  ExecKpiCard,
  ExecutiveBanner,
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

export function ReportsView({ club }: { club: Club }) {
  const [period, setPeriod] = useState<"6" | "12" | "all">("all");
  const [metric, setMetric] = useState<"events" | "attendance" | "targets" | "members">(
    "events"
  );

  // Collect sorted YYYY-MM buckets across events & members
  const { activeYms, periodEvents, periodMembers, rangeLabel } = useMemo(() => {
    const ymSet = new Set<string>();
    club.events.forEach((e) => {
      const ym = (e.date || "").slice(0, 7);
      if (ym.length === 7) ymSet.add(ym);
    });
    let yms = Array.from(ymSet).sort();
    if (yms.length === 0) {
      const now = new Date();
      const length = period === "12" ? 12 : 6;
      yms = Array.from({ length }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (length - 1 - i), 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      });
    } else {
      const [firstYear, firstMonth] = yms[0].split("-").map(Number);
      const [lastYear, lastMonth] = yms[yms.length - 1].split("-").map(Number);
      const len = period === "all" ? (lastYear - firstYear) * 12 + lastMonth - firstMonth + 1 : period === "12" ? 12 : 6;
      const [ly, lm] = yms[yms.length - 1].split("-").map(Number);
      yms = Array.from({ length: len }, (_, i) => {
        const d = new Date(ly, lm - 1 - (len - 1 - i), 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      });
    }
    const ymLookup = new Set(yms);
    const evs =
      period === "all"
        ? club.events
        : club.events.filter((e) => ymLookup.has((e.date || "").slice(0, 7)));

    const label =
      yms.length > 1
        ? `${fmtYmFull(yms[0])} – ${fmtYmFull(yms[yms.length - 1])}`
        : fmtYmFull(yms[0] || "");

    return {
      activeYms: yms,
      periodEvents: evs,
      periodMembers: club.members,
      rangeLabel: label,
    };
  }, [club.events, club.members, period]);

  // KPI metrics
  const approvedCount = periodEvents.filter(
    (e) => reviewOf(e).status === "approved"
  ).length;
  const approvedPct =
    periodEvents.length > 0
      ? Math.round((approvedCount / periodEvents.length) * 100)
      : 0;

  const totalAttendance = periodEvents.reduce(
    (s, e) => s + (e.targetParticipants || 0),
    0
  );
  const actualRecorded = periodEvents.filter(e => e.actualAttendance != null);
  const actualAttendance = actualRecorded.reduce((sum, e) => sum + (e.actualAttendance || 0), 0);
  const issueCount = periodEvents.reduce((sum, e) => sum + (e.historyIssues?.length || 0), 0);
  const transactionCount = periodEvents.reduce((sum, e) => sum + (e.historyTransactions?.length || 0), 0);
  const yearly = activeYms.length > 24;
  const avgAttendance =
    periodEvents.length > 0
      ? Math.round(totalAttendance / periodEvents.length)
      : 0;

  const officerCount = periodMembers.filter(
    (m) => m.role && m.role !== "Member"
  ).length;
  const needsAttention = periodEvents.filter((e) => {
    const st = reviewOf(e).status;
    return st === "pending" || st === "missing" || st === "declined";
  }).length;

  // Left chart: Monthly activity bars
  const monthlyData: ChartDatum[] = useMemo(() => {
    if (metric === "members") {
      const byYear: Record<string, number> = {};
      periodMembers.forEach((m) => {
        const y = m.year || "Other";
        byYear[y] = (byYear[y] || 0) + 1;
      });
      return Object.keys(byYear)
        .sort()
        .map((k) => ({ label: k, value: byYear[k] }));
    }
    const months = activeYms.map((ym) => {
      const evs = periodEvents.filter((e) => (e.date || "").slice(0, 7) === ym);
      return {
        label: fmtYmFull(ym),
        value:
          metric === "attendance"
            ? evs.reduce((s, e) => s + (e.actualAttendance || 0), 0)
            : metric === "targets"
            ? evs.reduce((s, e) => s + (e.targetParticipants || 0), 0)
            : evs.length,
      };
    });
    if (!yearly) return months;
    const years = new Map<string, number>();
    months.forEach((month, i) => { const year = activeYms[i].slice(0, 4); years.set(year, (years.get(year) || 0) + month.value); });
    return Array.from(years, ([label, value]) => ({ label, value }));
  }, [metric, activeYms, periodEvents, periodMembers, yearly]);

  const metricTotalNote =
    metric === "events"
      ? `${periodEvents.length} events in this period`
      : metric === "attendance"
      ? `${actualAttendance.toLocaleString()} recorded attendees across ${actualRecorded.length} events; ${periodEvents.length - actualRecorded.length} without attendance records`
      : metric === "targets"
      ? `${totalAttendance.toLocaleString()} target guests in this period`
      : `${periodMembers.length} active members on roster`;

  // Right chart: Event status breakdown donut
  const statusData: ChartDatum[] = useMemo(() => {
    const approved = periodEvents.filter(
      (e) => reviewOf(e).status === "approved"
    ).length;
    const inReview = periodEvents.filter((e) => {
      const st = reviewOf(e).status;
      return st === "pending" || st === "missing";
    }).length;
    const draftOrDeclined = periodEvents.length - approved - inReview;
    return [
      { label: "Approved", value: approved, color: "#1C6E58" },
      { label: "In review", value: inReview, color: "#D4AF47" },
      { label: "Draft / Returned", value: draftOrDeclined, color: "#7B8EA3" },
    ];
  }, [periodEvents]);

  return (
    <>
      <ExecutiveBanner
        title="Club operations overview"
        subtitle={`JDJS University · ${club.account.application.clubName} · ${rangeLabel}`}
        period={period}
        onPeriodChange={setPeriod}
        onReset={() => setPeriod("all")}
      />

      <GeneratedHistorySummary events={periodEvents} />

      <div className="exec-kpi-grid">
        <ExecKpiCard
          label="Club events"
          value={periodEvents.length}
          sub={`${approvedPct}% approved`}
        />
        <ExecKpiCard
          label="Target attendance"
          value={totalAttendance.toLocaleString()}
          sub={`Avg ${avgAttendance} guests per event`}
        />
        <ExecKpiCard
          label="Club members"
          value={periodMembers.length}
          sub={`${officerCount} officers · ${periodMembers.length - officerCount} members`}
        />
        <ExecKpiCard
          label="Pending & revisions"
          value={needsAttention}
          sub={needsAttention === 0 ? "All caught up" : "Awaiting review or edits"}
        />
      </div>

      <div className="exec-kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <ExecKpiCard label="Recorded attendance" value={actualRecorded.length ? actualAttendance.toLocaleString() : "Not recorded"} sub={`${actualRecorded.length} events with attendance records`} />
        <ExecKpiCard label="Recorded issues" value={issueCount} sub="Issues linked to events in this period" />
        <ExecKpiCard label="Workflow transactions" value={transactionCount} sub="Recorded event workflow actions in this period" />
      </div>

      <div className="exec-split">
        <div className="card exec-panel">
          <h3 className="exec-panel-title">{yearly && metric !== "members" ? "Yearly activity" : "Monthly activity"}</h3>
          <p className="exec-panel-sub">
            Compare events, recorded attendance, targets, and roster mix. Longer periods are grouped by year.
          </p>

          <div className="exec-tabs" role="tablist">
            {(
              [
                ["events", "Events"],
                ["attendance", "Actual attendance"],
                ["targets", "Targets"],
                ["members", "Roster"],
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
                : metric === "members"
                ? "members"
                : "events"
            }
          />
        </div>

        <div className="card exec-panel">
          <h3 className="exec-panel-title">Event status</h3>
          <p className="exec-panel-sub">
            Breakdown of club events in the selected period
          </p>
          <ExecDonutBreakdown data={statusData} centerLabel="Approved" />
        </div>
      </div>
    </>
  );
}
