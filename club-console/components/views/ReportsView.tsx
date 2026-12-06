"use client";

import React, { useMemo, useState } from "react";
import { eventStatusAuto, reviewOf } from "@/lib/utils";
import { Club } from "@/types/club";
import {
  BarChart,
  ChartDatum,
  GroupedBarChart,
  MultiLineChart,
  REPORT_PALETTE,
  ReportPanel,
  ReportStatCard,
  SeriesItem,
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

function fmtYm(ym: string): string {
  const [y, m] = ym.split("-");
  const mi = parseInt(m, 10) - 1;
  if (!y || isNaN(mi) || mi < 0 || mi > 11) return ym;
  return `${SHORT_MONTHS[mi]} ${y}`;
}

export function ReportsView({ club }: { club: Club }) {
  const [trendSpan, setTrendSpan] = useState<"6" | "12" | "all">("6");
  const [trendMetric, setTrendMetric] = useState<"events" | "target">("events");
  const [eventCatFilter, setEventCatFilter] = useState<string>("all");
  const [memberRoleFilter, setMemberRoleFilter] = useState<string>("all");
  const [rosterView, setRosterView] = useState<"year" | "role">("year");

  // --- Top KPIs ---
  const upcomingEvents = club.events.filter(
    (e) => eventStatusAuto(e) === "upcoming"
  ).length;
  const approvedEvents = club.events.filter(
    (e) => reviewOf(e).status === "approved"
  ).length;
  const avgTarget =
    club.events.length > 0
      ? (
          club.events.reduce((a, e) => a + (e.targetParticipants || 0), 0) /
          club.events.length
        ).toFixed(1)
      : "0.0";
  const actionNeeded = club.events.filter((e) => {
    const st = reviewOf(e).status;
    return st === "declined" || st === "missing";
  }).length;

  // --- Unique filter options ---
  const categories = useMemo(
    () => Array.from(new Set(club.events.map((e) => e.category).filter(Boolean))),
    [club.events]
  );
  const roles = useMemo(
    () => Array.from(new Set(club.members.map((m) => m.role).filter(Boolean))),
    [club.members]
  );

  // --- Row 2: Multi-series spline trend by category across months ---
  const { monthLabels, trendSeries } = useMemo(() => {
    const ymSet = new Set<string>();
    club.events.forEach((e) => {
      const ym = (e.date || "").slice(0, 7);
      if (ym.length === 7) ymSet.add(ym);
    });
    let sortedYms = Array.from(ymSet).sort();
    const targetLen = trendSpan === "12" ? 12 : 6;
    if (sortedYms.length === 0) {
      const now = new Date();
      sortedYms = Array.from({ length: targetLen }, (_, idx) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (targetLen - 1 - idx), 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      });
    } else if (trendSpan !== "all") {
      const [lastY, lastM] = sortedYms[sortedYms.length - 1].split("-").map(Number);
      sortedYms = Array.from({ length: targetLen }, (_, idx) => {
        const d = new Date(lastY, lastM - 1 - (targetLen - 1 - idx), 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      });
    }

    const cats = categories.length > 0 ? categories.slice(0, 5) : ["Events"];
    const seriesColors = ["#E84A7F", "#73C04D", "#8A5CF5", "#1890FF", "#F5A623"];
    const built: SeriesItem[] = cats.map((cat, idx) => ({
      name: cat,
      color: seriesColors[idx % seriesColors.length],
      values: sortedYms.map((ym) =>
        club.events
          .filter(
            (e) =>
              (e.date || "").slice(0, 7) === ym &&
              (categories.length === 0 || e.category === cat)
          )
          .reduce(
            (sum, e) =>
              sum + (trendMetric === "target" ? e.targetParticipants || 0 : 1),
            0
          )
      ),
    }));

    return {
      monthLabels: sortedYms.map(fmtYm),
      trendSeries: built,
    };
  }, [club.events, categories, trendSpan, trendMetric]);

  // --- Row 3 Left: Target participants per event (coral bars) ---
  const filteredEvents = useMemo(
    () =>
      club.events
        .filter((e) => eventCatFilter === "all" || e.category === eventCatFilter)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date)),
    [club.events, eventCatFilter]
  );
  const eventTargetData: ChartDatum[] = filteredEvents.map((e) => ({
    label: e.name,
    value: e.targetParticipants || 0,
  }));
  const totalFilteredTarget = eventTargetData.reduce((a, d) => a + d.value, 0);

  // --- Row 3 Right: Members by year level (vivid blue bars) ---
  const filteredMembers = useMemo(
    () =>
      club.members.filter(
        (m) => memberRoleFilter === "all" || m.role === memberRoleFilter
      ),
    [club.members, memberRoleFilter]
  );
  const yearData: ChartDatum[] = useMemo(() => {
    const byYear: Record<string, number> = {};
    filteredMembers.forEach((m) => {
      const y = m.year || "Unspecified";
      byYear[y] = (byYear[y] || 0) + 1;
    });
    return Object.keys(byYear)
      .sort()
      .map((k) => ({ label: k, value: byYear[k] }));
  }, [filteredMembers]);

  // --- Row 4: Clustered multi-series volume (Members by Program × Year/Role) ---
  const { programLabels, programSeries } = useMemo(() => {
    const progs = Array.from(
      new Set(club.members.map((m) => m.program || "Unspecified"))
    ).slice(0, 6);
    const groupKeys = Array.from(
      new Set(
        club.members.map((m) =>
          rosterView === "year" ? m.year || "Other" : m.role || "Member"
        )
      )
    )
      .sort()
      .slice(0, 6);

    const series: SeriesItem[] = groupKeys.map((gk, idx) => ({
      name: gk,
      color: REPORT_PALETTE[idx % REPORT_PALETTE.length],
      values: progs.map(
        (p) =>
          club.members.filter(
            (m) =>
              (m.program || "Unspecified") === p &&
              (rosterView === "year"
                ? (m.year || "Other") === gk
                : (m.role || "Member") === gk)
          ).length
      ),
    }));

    return { programLabels: progs, programSeries: series };
  }, [club.members, rosterView]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Club Analytics</h1>
          <p>
            Live member and event insights for {club.account.application.clubName}.
          </p>
        </div>
        <div className="head-actions" />
      </div>

      {/* Row 1: 4 Clean KPI Cards */}
      <div className="report-kpi-grid">
        <ReportStatCard
          label="Upcoming Events"
          value={upcomingEvents}
          icon="+"
          tone="blue"
        />
        <ReportStatCard
          label="Approved Events"
          value={approvedEvents}
          icon="✓"
          tone="green"
        />
        <ReportStatCard
          label="Average Target Attendance"
          value={avgTarget}
          unit="guests"
          icon="◷"
          tone="purple"
        />
        <ReportStatCard
          label="Needs Revision"
          value={actionNeeded}
          tone="red"
          muted={actionNeeded === 0}
        />
      </div>

      {/* Row 2: Full-width Smooth Multi-Series Trend */}
      <ReportPanel
        title="Activity by Category"
        controls={
          <>
            <select
              className="report-select"
              aria-label="Trend metric"
              value={trendMetric}
              onChange={(e) =>
                setTrendMetric(e.target.value as "events" | "target")
              }
            >
              <option value="events">Event Count</option>
              <option value="target">Target Guests</option>
            </select>
            <select
              className="report-select"
              aria-label="Time span"
              value={trendSpan}
              onChange={(e) =>
                setTrendSpan(e.target.value as "6" | "12" | "all")
              }
            >
              <option value="6">Last 6 Months</option>
              <option value="12">Last 12 Months</option>
              <option value="all">All Time</option>
            </select>
          </>
        }
      >
        <MultiLineChart
          labels={monthLabels}
          series={trendSeries}
          unit={trendMetric === "target" ? "Guests" : "Events"}
        />
      </ReportPanel>

      {/* Row 3: Two Side-by-Side Single-Color Bar Charts */}
      <div className="report-split">
        <ReportPanel
          title="Target Attendance"
          subtitle={`${totalFilteredTarget} Guests`}
          controls={
            <select
              className="report-select"
              aria-label="Filter category"
              value={eventCatFilter}
              onChange={(e) => setEventCatFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          }
        >
          {eventTargetData.length > 0 ? (
            <BarChart
              data={eventTargetData}
              barColor="#E5484D"
              unit="Guests"
            />
          ) : (
            <div className="empty">
              <div className="big">No events match</div>
              <div>Create an event to track target attendance.</div>
            </div>
          )}
        </ReportPanel>

        <ReportPanel
          title="Roster by Year"
          subtitle={`${filteredMembers.length} Members`}
          controls={
            <select
              className="report-select"
              aria-label="Filter role"
              value={memberRoleFilter}
              onChange={(e) => setMemberRoleFilter(e.target.value)}
            >
              <option value="all">All Roles</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          }
        >
          {yearData.length > 0 ? (
            <BarChart data={yearData} barColor="#1890FF" unit="Members" />
          ) : (
            <div className="empty">
              <div className="big">No members yet</div>
              <div>Add members under Settings to populate this chart.</div>
            </div>
          )}
        </ReportPanel>
      </div>

      {/* Row 4: Full-Width Clustered Volume Breakdown */}
      <ReportPanel
        title="Membership Volume by Program"
        controls={
          <select
            className="report-select"
            aria-label="Breakdown dimension"
            value={rosterView}
            onChange={(e) => setRosterView(e.target.value as "year" | "role")}
          >
            <option value="year">By Year Level</option>
            <option value="role">By Club Role</option>
          </select>
        }
      >
        {programLabels.length > 0 ? (
          <GroupedBarChart
            labels={programLabels}
            series={programSeries}
            unit="Members"
          />
        ) : (
          <div className="empty">
            <div className="big">No roster data yet</div>
            <div>Add club members to see program breakdown.</div>
          </div>
        )}
      </ReportPanel>
    </>
  );
}
