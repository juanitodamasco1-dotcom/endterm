"use client";

import React, { useMemo, useState } from "react";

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
  "#1890FF", // crisp blue
  "#73C04D", // lime green
  "#8A5CF5", // purple
  "#E84A7F", // magenta/rose
  "#F5A623", // warm amber
  "#26B99A", // teal
  "#E5484D", // coral red
];

function truncateLabel(s: string, n: number): string {
  const str = String(s);
  return str.length > n ? `${str.slice(0, n - 1)}…` : str;
}

function niceCeil(maxVal: number, ticks = 5): { top: number; step: number; levels: number[] } {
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

/** Top KPI summary card matching the analytics dashboard aesthetic. */
export function ReportStatCard({
  label,
  value,
  unit,
  icon,
  tone = "blue",
  muted = false,
}: {
  label: string;
  value: number | string;
  unit?: string;
  icon?: React.ReactNode;
  tone?: "blue" | "green" | "amber" | "red" | "purple";
  muted?: boolean;
}) {
  return (
    <div className={`report-kpi${muted ? " is-muted" : ""}`}>
      <div className="report-kpi-label">{label}</div>
      <div className="report-kpi-main">
        {icon && <span className={`report-kpi-icon tone-${tone}`}>{icon}</span>}
        <span className={`report-kpi-val${muted ? " tone-muted" : ""}`}>{value}</span>
        {unit && <span className="report-kpi-unit">{unit}</span>}
      </div>
    </div>
  );
}

/** Card shell with title, inline count subtitle, and right-aligned filter pills/selects. */
export function ReportPanel({
  title,
  subtitle,
  controls,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  controls?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`card report-panel ${className}`.trim()}>
      <div className="report-panel-head">
        <div className="report-panel-titles">
          <h3 className="report-panel-title">{title}</h3>
          {subtitle && <span className="report-panel-sub">{subtitle}</span>}
        </div>
        {controls && <div className="report-panel-controls">{controls}</div>}
      </div>
      {children}
    </div>
  );
}

/** Interactive legend pills (click to toggle a series on/off). */
export function InteractiveLegend({
  items,
  hidden,
  onToggle,
}: {
  items: { name: string; color: string }[];
  hidden?: Set<string>;
  onToggle?: (name: string) => void;
}) {
  return (
    <div className="report-legend">
      {items.map((it) => {
        const off = hidden?.has(it.name);
        return (
          <button
            key={it.name}
            type="button"
            className={`report-legend-item${off ? " is-off" : ""}`}
            onClick={() => onToggle?.(it.name)}
            title={onToggle ? "Click to toggle series" : undefined}
          >
            <span
              className="report-legend-swatch"
              style={{ background: off ? "var(--line)" : it.color }}
            />
            <span>{it.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Monotone-clamped smooth cubic bezier path (never overshoots below 0 or past neighbors). */
function smoothPath(pts: readonly (readonly [number, number])[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? 0 : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
    const minY = Math.min(p1[1], p2[1]);
    const maxY = Math.max(p1[1], p2[1]);
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = Math.min(maxY, Math.max(minY, p1[1] + (p2[1] - p0[1]) / 6));
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = Math.min(maxY, Math.max(minY, p2[1] - (p3[1] - p1[1]) / 6));
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Multi-series smooth spline line chart with horizontal gridlines, interactive legend & hover callout. */
export function MultiLineChart({
  labels,
  series,
  width = 760,
  height = 230,
  unit = "",
}: {
  labels: string[];
  series: SeriesItem[];
  width?: number;
  height?: number;
  unit?: string;
}) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const toggle = (name: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const activeSeries = useMemo(
    () =>
      series
        .map((s, idx) => ({
          ...s,
          color: s.color || REPORT_PALETTE[idx % REPORT_PALETTE.length],
        }))
        .filter((s) => !hidden.has(s.name)),
    [series, hidden]
  );

  const legendItems = useMemo(
    () =>
      series.map((s, idx) => ({
        name: s.name,
        color: s.color || REPORT_PALETTE[idx % REPORT_PALETTE.length],
      })),
    [series]
  );

  const padL = 36;
  const padR = 28;
  const padT = 18;
  const padB = 30;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const rawMax = Math.max(
    1,
    ...activeSeries.flatMap((s) => s.values),
    1
  );
  const { top, levels } = niceCeil(rawMax, 5);
  const n = Math.max(labels.length, 1);
  const stepX = n > 1 ? chartW / (n - 1) : 0;
  const xAt = (i: number) => (n > 1 ? padL + stepX * i : padL + chartW / 2);
  const yAt = (v: number) => padT + chartH - (Math.max(0, v) / top) * chartH;

  return (
    <div className="report-chart-wrap">
      {legendItems.length > 0 && (
        <InteractiveLegend items={legendItems} hidden={hidden} onToggle={toggle} />
      )}
      <div style={{ position: "relative" }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          style={{ height: "auto", display: "block" }}
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal gridlines + Y-axis labels */}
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
                  x={padL - 10}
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

          {/* Smooth splines */}
          {activeSeries.map((s) => {
            const pts = labels.map((_, i) => [xAt(i), yAt(s.values[i] || 0)] as const);
            const path = smoothPath(pts);
            return (
              <g key={s.name}>
                <path
                  d={path}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                {hoverIdx !== null && pts[hoverIdx] && (
                  <circle
                    cx={pts[hoverIdx][0]}
                    cy={pts[hoverIdx][1]}
                    r="4.5"
                    fill={s.color}
                    stroke="var(--card)"
                    strokeWidth="2"
                  />
                )}
              </g>
            );
          })}

          {/* Hover vertical guide */}
          {hoverIdx !== null && labels[hoverIdx] !== undefined && (
            <line
              x1={xAt(hoverIdx)}
              y1={padT}
              x2={xAt(hoverIdx)}
              y2={padT + chartH}
              stroke="var(--ink-soft)"
              strokeDasharray="3 3"
              strokeOpacity={0.45}
            />
          )}

          {/* X-axis labels */}
          {labels.map((lb, i) => (
            <text
              key={`${lb}-${i}`}
              x={xAt(i)}
              y={height - 8}
              fontSize="11"
              textAnchor={
                labels.length > 1 && i === 0
                  ? "start"
                  : labels.length > 1 && i === labels.length - 1
                  ? "end"
                  : "middle"
              }
              fill="var(--ink-soft)"
              fontFamily="var(--font-body)"
            >
              {truncateLabel(lb, 12)}
            </text>
          ))}

          {/* Invisible hover columns */}
          {labels.map((_, i) => {
            const colW = n > 1 ? chartW / n : chartW;
            const x = n > 1 ? padL + (i / (n - 1)) * chartW - colW / 2 : padL;
            return (
              <rect
                key={i}
                x={Math.max(padL, x)}
                y={padT}
                width={colW}
                height={chartH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>

        {hoverIdx !== null && activeSeries.length > 0 && (
          <div
            className="chart-tooltip"
            style={{
              left: `${((xAt(hoverIdx) / width) * 100).toFixed(1)}%`,
              top: "12px",
            }}
          >
            <div className="chart-tooltip-title">{labels[hoverIdx]}</div>
            {activeSeries.map((s) => (
              <div key={s.name} className="chart-tooltip-row">
                <span className="chart-tooltip-dot" style={{ background: s.color }} />
                <span>
                  {s.values[hoverIdx] || 0}
                  {unit ? ` ${unit}` : ""} · {s.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Clean vertical bar chart with Y-axis gridlines, solid accent color & dark hover callout badge. */
export function BarChart({
  data,
  width = 400,
  height: baseHeight = 215,
  barColor,
  unit = "",
}: {
  data: ChartDatum[];
  width?: number;
  height?: number;
  barColor?: string;
  unit?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const padL = 36;
  const padR = 16;
  const padT = 26;
  const n = Math.max(data.length, 1);
  const chartW = width - padL - padR;
  const gap = chartW / n;
  const rotate = gap < 58;
  const padB = rotate ? 60 : 30;
  const height = baseHeight + (rotate ? padB - 30 : 0);
  const chartH = height - padT - padB;
  const maxChars = rotate ? 14 : Math.max(5, Math.floor(gap / 6.2));

  const rawMax = Math.max(1, ...data.map((d) => d.value));
  const { top, levels } = niceCeil(rawMax, 5);
  const bw = Math.min(34, Math.max(12, gap * 0.44));
  const yAt = (v: number) => padT + chartH - (Math.max(0, v) / top) * chartH;

  return (
    <div style={{ position: "relative" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ height: "auto", display: "block" }}
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal gridlines + Y labels */}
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
          const color = barColor || d.color || REPORT_PALETTE[i % REPORT_PALETTE.length];
          const isHover = hoverIdx === i;

          return (
            <g
              key={`${d.label}-${i}`}
              onMouseEnter={() => setHoverIdx(i)}
              style={{ cursor: "pointer" }}
            >
              {/* Full-column hover hit target */}
              <rect
                x={padL + gap * i}
                y={padT}
                width={gap}
                height={chartH}
                fill={isHover ? "var(--paper)" : "transparent"}
                opacity={isHover ? 0.5 : 0}
              />
              <rect
                x={x}
                y={d.value > 0 ? y : padT + chartH - 2}
                width={bw}
                height={d.value > 0 ? Math.max(bh, 2) : 2}
                rx={2}
                fill={color}
                opacity={hoverIdx === null || isHover ? 1 : 0.78}
              />
              <text
                x={cx}
                y={rotate ? height - padB + 14 : height - 9}
                fontSize="10.5"
                textAnchor={rotate ? "end" : "middle"}
                transform={
                  rotate
                    ? `rotate(-32 ${cx} ${height - padB + 14})`
                    : undefined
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
          {data[hoverIdx].value}
          {unit ? ` ${unit}` : ""}
        </div>
      )}
    </div>
  );
}

/** Clustered multi-series bar chart with legend toggles & dark multi-row hover tooltip. */
export function GroupedBarChart({
  labels,
  series,
  width = 760,
  height = 235,
  unit = "",
}: {
  labels: string[];
  series: SeriesItem[];
  width?: number;
  height?: number;
  unit?: string;
}) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const toggle = (name: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const activeSeries = useMemo(
    () =>
      series
        .map((s, idx) => ({
          ...s,
          color: s.color || REPORT_PALETTE[idx % REPORT_PALETTE.length],
        }))
        .filter((s) => !hidden.has(s.name)),
    [series, hidden]
  );

  const legendItems = useMemo(
    () =>
      series.map((s, idx) => ({
        name: s.name,
        color: s.color || REPORT_PALETTE[idx % REPORT_PALETTE.length],
      })),
    [series]
  );

  const padL = 38;
  const padR = 20;
  const padT = 20;
  const padB = 32;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const rawMax = Math.max(1, ...activeSeries.flatMap((s) => s.values));
  const { top, levels } = niceCeil(rawMax, 5);
  const n = Math.max(labels.length, 1);
  const groupGap = chartW / n;
  const k = Math.max(activeSeries.length, 1);
  const clusterMaxW = Math.min(58, groupGap * 0.62);
  const barGap = 2.5;
  const bw = Math.max(4, Math.min(12, (clusterMaxW - barGap * (k - 1)) / k));
  const clusterW = bw * k + barGap * (k - 1);
  const yAt = (v: number) => padT + chartH - (Math.max(0, v) / top) * chartH;

  return (
    <div className="report-chart-wrap">
      {legendItems.length > 0 && (
        <InteractiveLegend items={legendItems} hidden={hidden} onToggle={toggle} />
      )}
      <div style={{ position: "relative" }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          style={{ height: "auto", display: "block" }}
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          onMouseLeave={() => setHoverIdx(null)}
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

          {labels.map((lb, gi) => {
            const gCenter = padL + groupGap * gi + groupGap / 2;
            const startX = gCenter - clusterW / 2;
            const isHover = hoverIdx === gi;

            return (
              <g
                key={`${lb}-${gi}`}
                onMouseEnter={() => setHoverIdx(gi)}
                style={{ cursor: "pointer" }}
              >
                <rect
                  x={padL + groupGap * gi}
                  y={padT}
                  width={groupGap}
                  height={chartH}
                  fill={isHover ? "var(--paper)" : "transparent"}
                  opacity={isHover ? 0.55 : 0}
                />
                {activeSeries.map((s, si) => {
                  const val = s.values[gi] || 0;
                  const bh = top > 0 ? (Math.max(0, val) / top) * chartH : 0;
                  const x = startX + si * (bw + barGap);
                  const y = padT + (chartH - bh);
                  return (
                    <rect
                      key={s.name}
                      x={x}
                      y={val > 0 ? y : padT + chartH - 2}
                      width={bw}
                      height={val > 0 ? Math.max(bh, 2) : 2}
                      rx={1.5}
                      fill={s.color}
                    />
                  );
                })}
                <text
                  x={gCenter}
                  y={height - 9}
                  fontSize="10.5"
                  textAnchor="middle"
                  fill="var(--ink-soft)"
                  fontFamily="var(--font-body)"
                >
                  {truncateLabel(lb, 12)}
                </text>
              </g>
            );
          })}
        </svg>

        {hoverIdx !== null && activeSeries.length > 0 && (
          <div
            className="chart-tooltip"
            style={{
              left: `${(((padL + groupGap * hoverIdx + groupGap / 2) / width) * 100).toFixed(1)}%`,
              top: "12px",
            }}
          >
            <div className="chart-tooltip-title">{labels[hoverIdx]}</div>
            {activeSeries.map((s) => (
              <div key={s.name} className="chart-tooltip-row">
                <span className="chart-tooltip-dot" style={{ background: s.color }} />
                <span>
                  {s.values[hoverIdx] || 0}
                  {unit ? ` ${unit}` : ""} · {s.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function DonutChart({
  data,
  width = 190,
  height = 190,
}: {
  data: ChartDatum[];
  width?: number;
  height?: number;
}) {
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.min(width, height) / 2 - 10;
  const r2 = r * 0.62;
  const total = data.reduce((a, d) => a + d.value, 0);

  if (total <= 0) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        xmlns="http://www.w3.org/2000/svg"
        role="img"
      >
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--line)"
          strokeWidth="16"
        />
      </svg>
    );
  }

  const slices = data.reduce<{ ang: number; items: React.ReactNode[] }>(
    (acc, d, i) => {
      const frac = d.value / total;
      const a0 = acc.ang;
      const a1 = acc.ang + frac * Math.PI * 2;
      if (frac <= 0) {
        return { ang: a1, items: acc.items };
      }
      const color = d.color || REPORT_PALETTE[i % REPORT_PALETTE.length];
      if (frac >= 0.9999) {
        acc.items.push(
          <circle
            key={`${d.label}-${i}`}
            cx={cx}
            cy={cy}
            r={(r + r2) / 2}
            fill="none"
            stroke={color}
            strokeWidth={r - r2}
          />
        );
        return { ang: a1, items: acc.items };
      }
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const xi0 = cx + r2 * Math.cos(a1);
      const yi0 = cy + r2 * Math.sin(a1);
      const xi1 = cx + r2 * Math.cos(a0);
      const yi1 = cy + r2 * Math.sin(a0);
      const path = `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${xi0},${yi0} A${r2},${r2} 0 ${large} 0 ${xi1},${yi1} Z`;
      acc.items.push(<path key={`${d.label}-${i}`} d={path} fill={color} />);
      return { ang: a1, items: acc.items };
    },
    { ang: -Math.PI / 2, items: [] }
  ).items;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
    >
      {slices}
      <text
        x={cx}
        y={cy - 2}
        fontSize="20"
        textAnchor="middle"
        fill="var(--ink)"
        fontFamily="var(--font-body)"
        fontWeight="600"
      >
        {total}
      </text>
      <text
        x={cx}
        y={cy + 15}
        fontSize="10"
        textAnchor="middle"
        fill="var(--ink-soft)"
        fontFamily="var(--font-body)"
      >
        total
      </text>
    </svg>
  );
}

export function ChartLegend({ data }: { data: ChartDatum[] }) {
  return (
    <div className="report-legend" style={{ marginTop: 10 }}>
      {data.map((d, i) => {
        const color = d.color || REPORT_PALETTE[i % REPORT_PALETTE.length];
        return (
          <span key={`${d.label}-${i}`} className="report-legend-item" style={{ cursor: "default" }}>
            <span className="report-legend-swatch" style={{ background: color }} />
            <span>
              {d.label} ({d.value})
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function LineChart({
  data,
  width = 520,
  height = 220,
  unit = "",
}: {
  data: ChartDatum[];
  width?: number;
  height?: number;
  unit?: string;
}) {
  return (
    <MultiLineChart
      labels={data.map((d) => d.label)}
      series={[{ name: "Total", values: data.map((d) => d.value), color: "#1890FF" }]}
      width={width}
      height={height}
      unit={unit}
    />
  );
}
