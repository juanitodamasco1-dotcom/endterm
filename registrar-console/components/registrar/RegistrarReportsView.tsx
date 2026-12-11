"use client";

import React, { useMemo, useState } from "react";
import { RegistrarState } from "@/types/registrar";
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

export function RegistrarReportsView({ state }: { state: RegistrarState }) {
  const [period, setPeriod] = useState<"6" | "12" | "all">("6");
  const [metric, setMetric] = useState<"events" | "attendance" | "clubs">(
    "events"
  );

  const { activeYms, periodEventApps, rangeLabel } = useMemo(() => {
    const ymSet = new Set<string>();
    state.eventApps.forEach((e) => {
      const ym = (e.date || "").slice(0, 7);
      if (ym.length === 7) ymSet.add(ym);
    });
    let yms = Array.from(ymSet).sort();
    if (yms.length === 0) {
      const now = new Date();
      yms = Array.from({ length: 6 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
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
    const apps =
      period === "all"
        ? state.eventApps
        : state.eventApps.filter((e) => ymLookup.has((e.date || "").slice(0, 7)));

    const label =
      yms.length > 1
        ? `${fmtYmFull(yms[0])} – ${fmtYmFull(yms[yms.length - 1])}`
        : fmtYmFull(yms[0] || "");

    return { activeYms: yms, periodEventApps: apps, rangeLabel: label };
  }, [state.eventApps, period]);

  // 4 Executive KPI Cards
  const approvedEventsCount = periodEventApps.filter(
    (a) => a.status === "approved"
  ).length;
  const approvedPct =
    periodEventApps.length > 0
      ? Math.round((approvedEventsCount / periodEventApps.length) * 100)
      : 0;

  const activeClubs = state.clubs.filter((c) => c.status === "active").length;
  const activeClubPct =
    state.clubs.length > 0
      ? Math.round((activeClubs / state.clubs.length) * 100)
      : 0;

  const totalAttendance = periodEventApps.reduce(
    (s, e) => s + (e.target || 0),
    0
  );
  const totalMembers = state.clubs.reduce((s, c) => s + (c.members || 0), 0);

  // Left card: Monthly activity bars
  const monthlyData: ChartDatum[] = useMemo(() => {
    if (metric === "clubs") {
      const byCat: Record<string, number> = {};
      state.clubs.forEach((c) => {
        const cat = c.category || "Other";
        byCat[cat] = (byCat[cat] || 0) + 1;
      });
      return Object.keys(byCat)
        .sort()
        .map((k) => ({ label: k, value: byCat[k] }));
    }
    return activeYms.map((ym) => {
      const list = periodEventApps.filter(
        (e) => (e.date || "").slice(0, 7) === ym
      );
      return {
        label: fmtMonthShort(ym),
        value:
          metric === "attendance"
            ? list.reduce((s, e) => s + (e.target || 0), 0)
            : list.length,
      };
    });
  }, [metric, activeYms, periodEventApps, state.clubs]);

  const metricTotalNote =
    metric === "events"
      ? `${periodEventApps.length} event proposals in this period`
      : metric === "attendance"
      ? `${totalAttendance.toLocaleString()} target attendees in this period`
      : `${state.clubs.length} registered organizations across ${monthlyData.length} categories`;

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
      <ExecutiveBanner
        title="Campus operations overview"
        subtitle={`JDJS University · ${rangeLabel} · Live data`}
        period={period}
        onPeriodChange={setPeriod}
        onReset={() => setPeriod("6")}
      />

      <div className="exec-kpi-grid">
        <ExecKpiCard
          label="Event proposals"
          value={periodEventApps.length}
          sub={`${approvedPct}% approved`}
        />
        <ExecKpiCard
          label="Registered clubs"
          value={state.clubs.length}
          sub={`${activeClubPct}% active standing`}
        />
        <ExecKpiCard
          label="Club event attendance"
          value={totalAttendance.toLocaleString()}
          sub="Target participants in period"
        />
        <ExecKpiCard
          label="Student org members"
          value={totalMembers.toLocaleString()}
          sub={`${state.applications.filter((a) => a.status === "pending").length} pending club apps`}
        />
      </div>

      <div className="exec-split">
        <div className="card exec-panel">
          <h3 className="exec-panel-title">Monthly activity</h3>
          <p className="exec-panel-sub">
            Compare event proposals, attendance, and club categories by month.
          </p>

          <div className="exec-tabs" role="tablist">
            {(
              [
                ["events", "Events"],
                ["attendance", "Attendance"],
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
              metric === "attendance"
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
          <ExecDonutBreakdown data={reviewStatusData} centerLabel="Approved" />
        </div>
      </div>
    </>
  );
}
