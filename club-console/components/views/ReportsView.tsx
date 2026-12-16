"use client";

import { AnalyticsDataView } from "@/components/AnalyticsDataView";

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

function fmtMonthShort(ym: string): string {
  const m = parseInt(ym.split("-")[1] || "", 10) - 1;
  return SHORT_MONTHS[m] || ym;
}

function fmtYmFull(ym: string): string {
  const [y, m] = ym.split("-");
  const mi = parseInt(m || "", 10) - 1;
  return y && SHORT_MONTHS[mi] ? `${SHORT_MONTHS[mi]} ${y}` : ym;
}

export function ReportsView({ club }: { club: Club }) {
  const [period, setPeriod] = useState<"6" | "12" | "all">("6");
  const [metric, setMetric] = useState<"events" | "attendance" | "members">(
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
    } else if (period !== "all") {
      const len = period === "12" ? 12 : 6;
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
    return activeYms.map((ym) => {
      const evs = periodEvents.filter((e) => (e.date || "").slice(0, 7) === ym);
      return {
        label: fmtMonthShort(ym),
        value:
          metric === "attendance"
            ? evs.reduce((s, e) => s + (e.targetParticipants || 0), 0)
            : evs.length,
      };
    });
  }, [metric, activeYms, periodEvents, periodMembers]);

  const metricTotalNote =
    metric === "events"
      ? `${periodEvents.length} events in this period`
      : metric === "attendance"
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
    <AnalyticsDataView report>
    <>
      <ExecutiveBanner
        title="Club operations overview"
        subtitle={`JDJS University · ${club.account.application.clubName} · ${rangeLabel}`}
        period={period}
        onPeriodChange={setPeriod}
        onReset={() => setPeriod("6")}
      />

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

      <div className="exec-split">
        <div className="card exec-panel">
          <h3 className="exec-panel-title">Monthly activity</h3>
          <p className="exec-panel-sub">
            Compare events, target attendance, and roster mix by period.
          </p>

          <div className="exec-tabs" role="tablist">
            {(
              [
                ["events", "Events"],
                ["attendance", "Attendance"],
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
              metric === "attendance"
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
    </AnalyticsDataView>
  );
}
