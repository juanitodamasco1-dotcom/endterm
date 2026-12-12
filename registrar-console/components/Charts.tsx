"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

export interface ChartDatum {
  label: string;
  value: number;
  color?: string;
}

export interface SeriesItem {
  name: string;
  color?: string;
  values: number[];
}

export const REPORT_PALETTE = [
  "#1C6E58", // deep emerald
  "#D4AF47", // warm gold
  "#647C94", // slate blue
  "#26476E", // JDJS navy
  "#B85C4E", // muted coral
  "#7B6BA8", // muted violet
];

function truncateLabel(s: string, n: number): string {
  const str = String(s);
  return str.length > n ? `${str.slice(0, n - 1)}…` : str;
}

function niceCeil(maxVal: number, ticks = 4): { top: number; step: number; levels: number[] } {
  if (maxVal <= 0) {
    return { top: ticks, step: 1, levels: Array.from({ length: ticks + 1 }, (_, i) => i) };
  }
  const rawStep = maxVal / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = Math.max(1, niceNorm * mag);
  const top = Math.ceil(maxVal / step) * step;
  const count = Math.round(top / step);
  const levels = Array.from({ length: count + 1 }, (_, i) => i * step);
  return { top, step, levels };
}

/** Dark navy executive overview banner with reporting period selector & reset. */
export function ExecutiveBanner({
  title,
  subtitle,
  period,
  onPeriodChange,
  onReset,
}: {
  title: string;
  subtitle: string;
  period: "6" | "12" | "all";
  onPeriodChange: (p: "6" | "12" | "all") => void;
  onReset: () => void;
}) {
  return (
    <div className="exec-banner">
      <div>
        <h1 className="exec-banner-title">{title}</h1>
        <p className="exec-banner-sub">{subtitle}</p>
      </div>
      <div className="exec-banner-controls">
        <label className="exec-period-field">
          <span>Reporting period</span>
          <select
            value={period}
            onChange={(e) => onPeriodChange(e.target.value as "6" | "12" | "all")}
          >
            <option value="6">Last 6 months</option>
            <option value="12">Last 12 months</option>
            <option value="all">All time</option>
          </select>
        </label>
        <button type="button" className="exec-reset-btn" onClick={onReset}>
          Reset period
        </button>
      </div>
    </div>
  );
}

/** Clean executive KPI card (label + bold figure + muted subtext). */
export function ExecKpiCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="exec-kpi">
      <div className="exec-kpi-label">{label}</div>
      <div className="exec-kpi-val">{value}</div>
      <div className="exec-kpi-sub">{sub}</div>
    </div>
  );
}

/** Interactive donut chart + hoverable percentage breakdown table (Executive style). */
export function ExecDonutBreakdown({
  data,
  centerLabel,
}: {
  data: ChartDatum[];
  centerLabel?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [detailIdx, setDetailIdx] = useState<number | null>(null);
  const detailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (detailTimerRef.current) clearTimeout(detailTimerRef.current);
    };
  }, []);

  const handleEnter = (i: number) => {
    setHoverIdx(i);
    if (detailTimerRef.current) clearTimeout(detailTimerRef.current);
    setDetailIdx(null);
    detailTimerRef.current = setTimeout(() => {
      setDetailIdx(i);
    }, 1200);
  };

  const handleLeave = () => {
    setHoverIdx(null);
    setDetailIdx(null);
    if (detailTimerRef.current) {
      clearTimeout(detailTimerRef.current);
      detailTimerRef.current = null;
    }
  };
  const total = data.reduce((a, d) => a + d.value, 0);
  const items = useMemo(
    () =>
      data.map((d, i) => ({
        ...d,
        color: d.color || REPORT_PALETTE[i % REPORT_PALETTE.length],
        pct: total > 0 ? Math.round((d.value / total) * 100) : 0,
      })),
    [data, total]
  );

  const active = hoverIdx !== null && items[hoverIdx] ? items[hoverIdx] : items[0] || null;
  const centerNum = hoverIdx !== null && active ? active.value : total;
  const centerSub =
    hoverIdx !== null && active ? active.label : centerLabel || "Total";

  const width = 190;
  const height = 190;
  const cx = width / 2;
  const cy = height / 2;
  const r = 82;
  const r2 = 54;

  const slices = items.reduce<{ ang: number; nodes: React.ReactNode[] }>(
    (acc, d, i) => {
      if (total <= 0 || d.value <= 0) return acc;
      const frac = d.value / total;
      const a0 = acc.ang;
      const a1 = acc.ang + frac * Math.PI * 2;
      const dim = hoverIdx !== null && hoverIdx !== i ? 0.35 : 1;

      if (frac >= 0.9999) {
        acc.nodes.push(
          <circle
            key={`${d.label}-${i}`}
            cx={cx}
            cy={cy}
            r={(r + r2) / 2}
            fill="none"
            stroke={d.color}
            strokeWidth={r - r2}
            opacity={dim}
            style={{ transition: "opacity .15s ease", cursor: "pointer" }}
            onMouseEnter={() => handleEnter(i)}
            onMouseLeave={handleLeave}
          />
        );
        return { ang: a1, nodes: acc.nodes };
      }

      const large = a1 - a0 > Math.PI ? 1 : 0;
      const gap = 0.025;
      const sa0 = a0 + gap / 2;
      const sa1 = Math.max(sa0 + 0.01, a1 - gap / 2);
      const x0 = cx + r * Math.cos(sa0);
      const y0 = cy + r * Math.sin(sa0);
      const x1 = cx + r * Math.cos(sa1);
      const y1 = cy + r * Math.sin(sa1);
      const xi0 = cx + r2 * Math.cos(sa1);
      const yi0 = cy + r2 * Math.sin(sa1);
      const xi1 = cx + r2 * Math.cos(sa0);
      const yi1 = cy + r2 * Math.sin(sa0);
      const path = `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${xi0},${yi0} A${r2},${r2} 0 ${large} 0 ${xi1},${yi1} Z`;

      acc.nodes.push(
        <path
          key={`${d.label}-${i}`}
          d={path}
          fill={d.color}
          opacity={dim}
          style={{ transition: "opacity .15s ease", cursor: "pointer" }}
          onMouseEnter={() => handleEnter(i)}
          onMouseLeave={handleLeave}
        />
      );
      return { ang: a1, nodes: acc.nodes };
    },
    { ang: -Math.PI / 2, nodes: [] }
  ).nodes;

  return (
    <div className="exec-donut-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={190}
        height={190}
        style={{ display: "block", margin: "4px auto 16px" }}
        xmlns="http://www.w3.org/2000/svg"
        role="img"
      >
        {total <= 0 ? (
          <circle
            cx={cx}
            cy={cy}
            r={(r + r2) / 2}
            fill="none"
            stroke="var(--line)"
            strokeWidth={r - r2}
          />
        ) : (
          slices
        )}
        <text
          x={cx}
          y={cy - 2}
          fontSize="24"
          textAnchor="middle"
          fill="var(--ink)"
          fontFamily="var(--font-body)"
          fontWeight="700"
        >
          {centerNum}
        </text>
        <text
          x={cx}
          y={cy + 16}
          fontSize="10"
          textAnchor="middle"
          fill="var(--ink-soft)"
          fontFamily="var(--font-body)"
        >
          {truncateLabel(centerSub, 12)}
        </text>
      </svg>

      {detailIdx !== null && items[detailIdx] && (
        <div
          style={{
            marginBottom: "10px",
            padding: "8px 12px",
            borderRadius: "8px",
            background: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(229, 173, 68, 0.4)",
            color: "#f8fafc",
            fontSize: "12px",
          }}
        >
          <div style={{ fontWeight: 700, color: "#fbbf24" }}>
            {items[detailIdx].label}
          </div>
          <div style={{ color: "#cbd5e1", marginTop: "2px" }}>
            {items[detailIdx].value} {centerLabel || "records"} ({items[detailIdx].pct}% of total {total})
          </div>
        </div>
      )}

      <div className="exec-breakdown">
        {items.map((d, i) => (
          <div
            key={`${d.label}-${i}`}
            className={`exec-breakdown-row${hoverIdx === i ? " is-hover" : ""}`}
            onMouseEnter={() => handleEnter(i)}
            onMouseLeave={handleLeave}
          >
            <span className="exec-breakdown-left">
              <span
                className="exec-breakdown-dot"
                style={{ background: d.color }}
              />
              <span>{d.label}</span>
            </span>
            <span className="exec-breakdown-right">
              <b>{d.value}</b>
              <span className="exec-breakdown-pct">{d.pct}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Clean vertical bar chart with Y-axis gridlines, rounded navy bars & dark hover callout. */
export function BarChart({
  data,
  width = 520,
  height: baseHeight = 225,
  barColor = "#26476E",
  unit = "",
}: {
  data: ChartDatum[];
  width?: number;
  height?: number;
  barColor?: string;
  unit?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [detailIdx, setDetailIdx] = useState<number | null>(null);
  const detailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (detailTimerRef.current) clearTimeout(detailTimerRef.current);
    };
  }, []);

  const handleBarEnter = (i: number) => {
    setHoverIdx(i);
    if (detailTimerRef.current) clearTimeout(detailTimerRef.current);
    setDetailIdx(null);
    detailTimerRef.current = setTimeout(() => {
      setDetailIdx(i);
    }, 1200);
  };

  const handleBarLeave = () => {
    setHoverIdx(null);
    setDetailIdx(null);
    if (detailTimerRef.current) {
      clearTimeout(detailTimerRef.current);
      detailTimerRef.current = null;
    }
  };

  const padL = 36;
  const padR = 16;
  const padT = 22;
  const n = Math.max(data.length, 1);
  const chartW = width - padL - padR;
  const gap = chartW / n;
  const rotate = gap < 68 || data.some((d) => d.label.length > 9);
  const padB = rotate ? 64 : 30;
  const height = baseHeight + (rotate ? padB - 28 : 0);
  const chartH = height - padT - padB;
  const maxChars = rotate ? 14 : Math.max(6, Math.floor(gap / 6.8));
  const totalVal = data.reduce((a, d) => a + d.value, 0);

  const rawMax = Math.max(1, ...data.map((d) => d.value));
  const { top, levels } = niceCeil(rawMax, 4);
  const bw = Math.min(34, Math.max(14, gap * 0.44));
  const yAt = (v: number) => padT + chartH - (Math.max(0, v) / top) * chartH;

  return (
    <div style={{ position: "relative" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ height: "auto", display: "block" }}
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        onMouseLeave={handleBarLeave}
      >
        {levels.map((lv) => {
          const y = yAt(lv);
          return (
            <g key={lv}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--line)"
                strokeOpacity={0.65}
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                fontSize="10.5"
                textAnchor="end"
                fill="var(--ink-soft)"
                fontFamily="var(--font-body)"
              >
                {lv}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padL + gap * i + gap / 2;
          const x = cx - bw / 2;
          const bh = top > 0 ? (Math.max(0, d.value) / top) * chartH : 0;
          const y = padT + (chartH - bh);
          const color = d.color || barColor;
          const isHover = hoverIdx === i;

          return (
            <g
              key={`${d.label}-${i}`}
              onMouseEnter={() => handleBarEnter(i)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={padL + gap * i}
                y={padT}
                width={gap}
                height={chartH}
                fill={isHover ? "var(--paper)" : "transparent"}
                opacity={isHover ? 0.55 : 0}
              />
              <rect
                x={x}
                y={d.value > 0 ? y : padT + chartH - 2}
                width={bw}
                height={d.value > 0 ? Math.max(bh, 2) : 2}
                rx={4}
                fill={color}
                opacity={hoverIdx === null || isHover ? 1 : 0.72}
              />
              <text
                x={cx}
                y={rotate ? height - padB + 14 : height - 8}
                fontSize="10.5"
                textAnchor={rotate ? "end" : "middle"}
                transform={
                  rotate ? `rotate(-32 ${cx} ${height - padB + 14})` : undefined
                }
                fill="var(--ink-soft)"
                fontFamily="var(--font-body)"
              >
                <title>{d.label}</title>
                {truncateLabel(d.label, maxChars)}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && data[hoverIdx] && (
        <div
          className="chart-callout"
          style={{
            left: `${(((padL + gap * hoverIdx + gap / 2) / width) * 100).toFixed(1)}%`,
            top: `${Math.max(
              2,
              ((yAt(data[hoverIdx].value) - 34) / height) * 100
            ).toFixed(1)}%`,
          }}
        >
          <div>
            {data[hoverIdx].value}
            {unit ? ` ${unit}` : ""}
          </div>
          {detailIdx === hoverIdx && (
            <div style={{ fontSize: "10.5px", color: "#cbd5e1", marginTop: "3px", fontWeight: 400 }}>
              {data[hoverIdx].label} ·{" "}
              {totalVal > 0 ? Math.round((data[hoverIdx].value / totalVal) * 100) : 0}% of total
            </div>
          )}
        </div>
      )}
    </div>
  );
}
