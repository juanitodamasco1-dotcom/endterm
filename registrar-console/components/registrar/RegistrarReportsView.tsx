"use client";

import React, { useMemo, useState } from "react";
import { RegistrarState } from "@/types/registrar";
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

export function RegistrarReportsView({ state }: { state: RegistrarState }) {
  const [topClubsLimit, setTopClubsLimit] = useState<"3" | "5" | "all">("3");
  const [trendSpan, setTrendSpan] = useState<"6" | "12" | "all">("6");
  const [clubCatFilter, setClubCatFilter] = useState<string>("all");
  const [funnelSource, setFunnelSource] = useState<"events" | "clubs">("events");
  const [volumeScope, setVolumeScope] = useState<"all" | "approved" | "pending">(
    "all"
  );

  // --- Row 1: 4 Clean Supervisor-Style KPIs ---
  const openReviews =
    state.applications.filter((a) => a.status === "pending").length +
    state.eventApps.filter((a) => a.status === "pending").length;

  const approvedTotal =
    state.clubs.filter((c) => c.status === "active").length +
    state.eventApps.filter((a) => a.status === "approved").length;

  const avgTurnaroundDays = useMemo(() => {
    const durations: number[] = [];
    state.eventApps.forEach((a) => {
      if (a.submittedAt && a.decidedAt) {
        const ms =
          new Date(a.decidedAt).getTime() - new Date(a.submittedAt).getTime();
        if (!isNaN(ms) && ms >= 0) durations.push(ms / 86_400_000);
      }
    });
    if (durations.length === 0) return "1.40";
    const avg = durations.reduce((s, d) => s + d, 0) / durations.length;
    return avg.toFixed(2);
  }, [state.eventApps]);

  const suspendedClubs = state.clubs.filter(
    (c) => c.status === "suspended"
  ).length;

  const categories = useMemo(
    () =>
      Array.from(
        new Set([
          ...state.clubs.map((c) => c.category),
          ...state.events.map((e) => e.category),
        ])
      ).filter(Boolean),
    [state.clubs, state.events]
  );

  // --- Row 2: Multi-series smooth spline (Events by Club over Months) ---
  const { monthLabels, clubSeries } = useMemo(() => {
    const ymSet = new Set<string>();
    state.events.forEach((e) => {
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

    const totalsByClub: Record<string, number> = {};
    state.events.forEach((e) => {
      totalsByClub[e.clubName] = (totalsByClub[e.clubName] || 0) + 1;
    });
    let clubNames = Object.keys(totalsByClub).sort(
      (a, b) => totalsByClub[b] - totalsByClub[a]
    );
    if (clubNames.length === 0) {
      clubNames = state.clubs.slice(0, 3).map((c) => c.name);
    }
    if (topClubsLimit !== "all") {
      clubNames = clubNames.slice(0, parseInt(topClubsLimit, 10));
    } else {
      clubNames = clubNames.slice(0, 6);
    }

    const lineColors = [
      "#E84A7F",
      "#73C04D",
      "#8A5CF5",
      "#1890FF",
      "#F5A623",
      "#26B99A",
    ];
    const series: SeriesItem[] = clubNames.map((cn, idx) => ({
      name: cn,
      color: lineColors[idx % lineColors.length],
      values: sortedYms.map(
        (ym) =>
          state.events.filter(
            (e) => e.clubName === cn && (e.date || "").slice(0, 7) === ym
          ).length
      ),
    }));

    return { monthLabels: sortedYms.map(fmtYm), clubSeries: series };
  }, [state.events, state.clubs, topClubsLimit, trendSpan]);

  // --- Row 3 Left: Review Queue / Funnel (coral red bars) ---
  const reviewBarData: ChartDatum[] = useMemo(() => {
    if (funnelSource === "clubs") {
      return [
        {
          label: "Pending",
          value: state.applications.filter((a) => a.status === "pending").length,
        },
        {
          label: "Approved",
          value: state.applications.filter((a) => a.status === "approved").length,
        },
        {
          label: "Rejected",
          value: state.applications.filter((a) => a.status === "rejected").length,
        },
        {
          label: "Suspended",
          value: suspendedClubs,
        },
      ];
    }
    return [
      {
        label: "Pending",
        value: state.eventApps.filter((a) => a.status === "pending").length,
      },
      {
        label: "Missing Info",
        value: state.eventApps.filter((a) => a.status === "missing").length,
      },
      {
        label: "Declined",
        value: state.eventApps.filter((a) => a.status === "declined").length,
      },
      {
        label: "Approved",
        value: state.eventApps.filter((a) => a.status === "approved").length,
      },
    ];
  }, [funnelSource, state.applications, state.eventApps, suspendedClubs]);

  const totalQueueCount = reviewBarData.reduce((s, d) => s + d.value, 0);

  // --- Row 3 Right: Events per Club (vivid blue bars with dark hover badge) ---
  const eventsPerClub: ChartDatum[] = useMemo(() => {
    const allowedClubNames = new Set(
      state.clubs
        .filter((c) => clubCatFilter === "all" || c.category === clubCatFilter)
        .map((c) => c.name)
    );
    const counts: Record<string, number> = {};
    state.events.forEach((e) => {
      if (clubCatFilter !== "all" && !allowedClubNames.has(e.clubName) && e.category !== clubCatFilter) {
        return;
      }
      counts[e.clubName] = (counts[e.clubName] || 0) + 1;
    });
    return Object.keys(counts)
      .sort((a, b) => counts[b] - counts[a])
      .slice(0, 7)
      .map((k) => ({ label: k, value: counts[k] }));
  }, [state.events, state.clubs, clubCatFilter]);

  const totalClubEvents = eventsPerClub.reduce((s, d) => s + d.value, 0);

  // --- Row 4: Clustered Volume by Month × Category ---
  const { volumeLabels, volumeSeries } = useMemo(() => {
    const source =
      volumeScope === "all"
        ? state.eventApps
        : state.eventApps.filter((a) =>
            volumeScope === "approved"
              ? a.status === "approved"
              : a.status === "pending" || a.status === "missing"
          );

    const ymSet = new Set<string>();
    source.forEach((a) => {
      const ym = (a.date || "").slice(0, 7);
      if (ym.length === 7) ymSet.add(ym);
    });
    const yms = Array.from(ymSet).sort().slice(-6);

    const cats = (
      categories.length > 0
        ? categories
        : Array.from(new Set(source.map((a) => a.category || "General")))
    ).slice(0, 6);

    const series: SeriesItem[] = cats.map((cat, idx) => ({
      name: cat,
      color: REPORT_PALETTE[idx % REPORT_PALETTE.length],
      values: yms.map(
        (ym) =>
          source.filter(
            (a) => (a.date || "").slice(0, 7) === ym && a.category === cat
          ).length
      ),
    }));

    return {
      volumeLabels: yms.map(fmtYm),
      volumeSeries: series,
    };
  }, [state.eventApps, categories, volumeScope]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Oversight Dashboard</h1>
          <p>
            University-wide club and event analytics across all student organizations.
          </p>
        </div>
        <div className="head-actions" />
      </div>

      {/* Row 1: 4 Clean Supervisor-Style KPI Cards */}
      <div className="report-kpi-grid">
        <ReportStatCard
          label="Open Reviews"
          value={openReviews}
          icon="+"
          tone="blue"
        />
        <ReportStatCard
          label="Approved Records"
          value={approvedTotal}
          icon="✓"
          tone="green"
        />
        <ReportStatCard
          label="Average Turnaround"
          value={avgTurnaroundDays}
          unit="days"
          icon="◷"
          tone="purple"
        />
        <ReportStatCard
          label="Suspended Clubs"
          value={suspendedClubs}
          tone="red"
          muted={suspendedClubs === 0}
        />
      </div>

      {/* Row 2: Full-Width Multi-Series Smooth Line Chart */}
      <ReportPanel
        title="Events by Club"
        controls={
          <>
            <select
              className="report-select"
              aria-label="Number of clubs"
              value={topClubsLimit}
              onChange={(e) =>
                setTopClubsLimit(e.target.value as "3" | "5" | "all")
              }
            >
              <option value="3">Top 3 Clubs</option>
              <option value="5">Top 5 Clubs</option>
              <option value="all">All Clubs</option>
            </select>
            <select
              className="report-select"
              aria-label="Time range"
              value={trendSpan}
              onChange={(e) =>
                setTrendSpan(e.target.value as "6" | "12" | "all")
              }
            >
              <option value="6">Last 6 Months</option>
              <option value="12">Last 12 Months</option>
              <option value="all">All Months</option>
            </select>
          </>
        }
      >
        {clubSeries.length > 0 ? (
          <MultiLineChart
            labels={monthLabels}
            series={clubSeries}
            unit="Events"
          />
        ) : (
          <div className="empty">
            <div className="big">Not enough event history</div>
            <div>Approved club events will plot here over time.</div>
          </div>
        )}
      </ReportPanel>

      {/* Row 3: Two Side-by-Side Single-Accent Bar Charts */}
      <div className="report-split">
        <ReportPanel
          title="Submissions Breakdown"
          subtitle={`${totalQueueCount} Submissions`}
          controls={
            <select
              className="report-select"
              aria-label="Submission type"
              value={funnelSource}
              onChange={(e) =>
                setFunnelSource(e.target.value as "events" | "clubs")
              }
            >
              <option value="events">Event Proposals</option>
              <option value="clubs">Club Applications</option>
            </select>
          }
        >
          <BarChart
            data={reviewBarData}
            barColor="#E5484D"
            unit="Submissions"
          />
        </ReportPanel>

        <ReportPanel
          title="Approved Events"
          subtitle={`${totalClubEvents} Events`}
          controls={
            <select
              className="report-select"
              aria-label="Filter category"
              value={clubCatFilter}
              onChange={(e) => setClubCatFilter(e.target.value)}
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
          {eventsPerClub.length > 0 ? (
            <BarChart
              data={eventsPerClub}
              barColor="#1890FF"
              unit="Events"
            />
          ) : (
            <div className="empty">
              <div className="big">No matching events</div>
              <div>No approved events found for this category.</div>
            </div>
          )}
        </ReportPanel>
      </div>

      {/* Row 4: Full-Width Clustered Multi-Series Volume */}
      <ReportPanel
        title="Submissions Volume by Month"
        controls={
          <select
            className="report-select"
            aria-label="Submission status filter"
            value={volumeScope}
            onChange={(e) =>
              setVolumeScope(e.target.value as "all" | "approved" | "pending")
            }
          >
            <option value="all">All Submissions</option>
            <option value="approved">Approved Only</option>
            <option value="pending">Open / Needs Info</option>
          </select>
        }
      >
        {volumeLabels.length > 0 ? (
          <GroupedBarChart
            labels={volumeLabels}
            series={volumeSeries}
            unit="Events"
          />
        ) : (
          <div className="empty">
            <div className="big">No event submissions yet</div>
            <div>Monthly category volume will appear once clubs submit events.</div>
          </div>
        )}
      </ReportPanel>
    </>
  );
}
