"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart } from "@/components/Charts";
import { selectHistory, type HistoryAnalytics, type HistoryBucket } from "@/lib/historyAnalytics";

type Metric = "events" | "attendance" | "issues" | "transactions" | "logs";
const labels: Record<Metric, string> = { events: "Events", attendance: "Actual attendance", issues: "Issues", transactions: "Workflow transactions", logs: "Audit entries" };

export function AnalyticsDataView({ children, report = false }: { children: ReactNode; report?: boolean }) {
  const [source, setSource] = useState("current");
  const [data, setData] = useState<HistoryAnalytics | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("2022-01");
  const [through, setThrough] = useState("2026-12");
  const [clubId, setClubId] = useState("");
  const [category, setCategory] = useState("");
  const [metric, setMetric] = useState<Metric>("events");
  const [page, setPage] = useState(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/history", { cache: "no-store", credentials: "same-origin", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Sample history is unavailable.");
      if (result.synthetic !== true || !Array.isArray(result.buckets) || !Array.isArray(result.clubs)) throw new Error("Invalid sample history response.");
      if (!signal?.aborted) setData(result);
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "Sample history is unavailable.");
    } finally { if (!signal?.aborted) setBusy(false); }
  }, []);
  useEffect(() => {
    if (source !== "sample") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void load(controller.signal); }, 0);
    const refresh = () => { void load(controller.signal); };
    window.addEventListener("console-data-refreshed", refresh);
    return () => { window.clearTimeout(timer); controller.abort(); window.removeEventListener("console-data-refreshed", refresh); };
  }, [source, load]);
  const selected = useMemo(() => data ? selectHistory(data, from, through, clubId, category) : null, [data, from, through, clubId, category]);
  const chart = useMemo(() => {
    const groups = new Map<string, number>();
    const yearly = through.slice(0,4) !== from.slice(0,4);
    for (const row of selected?.buckets || []) {
      const label = yearly ? row.month.slice(0,4) : row.month;
      groups.set(label, (groups.get(label) || 0) + row[metric]);
    }
    return [...groups].map(([label, value]) => ({ label, value }));
  }, [selected, metric, from, through]);
  const reset = () => { setFrom("2022-01"); setThrough("2026-12"); setClubId(""); setCategory(""); setPage(0); };
  const year = from.slice(0,4) === through.slice(0,4) && from.endsWith("-01") && through.endsWith("-12") ? from.slice(0,4) : from === "2022-01" && through === "2026-12" ? "all" : "custom";
  const totals = selected?.totals;
  const table = [...(selected?.buckets || [])].reverse();
  const pages = Math.max(1, Math.ceil(table.length / 12));
  const safePage = Math.min(page, pages-1);
  const clubName = (id: string) => data?.clubs.find(c => c.id === id)?.name || id;

  return <>
    <section className="analytics-source" aria-label="Analytics data source">
      <strong>Data source</strong>
      <div role="group" aria-label="Choose analytics data">
        <button type="button" className={`btn small ${source === "current" ? "primary" : ""}`} aria-pressed={source === "current"} onClick={() => setSource("current")}>Current data</button>
        <button type="button" className={`btn small ${source === "sample" ? "primary" : ""}`} aria-pressed={source === "sample"} onClick={() => setSource("sample")}>Sample history · 2022–2026</button>
      </div>
    </section>
    {source === "current" ? children : <section className="sample-history" aria-label="Sample history analytics" aria-busy={busy}>
      <header className="page-head"><div><span className="sample-label">SYNTHETIC SAMPLE DATA</span><h1>{report ? "Historical reports" : "Historical dashboard"}</h1><p>2022–2026 demonstration history. Fictional records, separate from current club activity.</p></div>
        <button type="button" className="btn small" disabled={busy} onClick={() => void load()}>{busy ? "Refreshing…" : "Refresh history"}</button>
      </header>
      {error && <p className="history-error" role="alert">{error}{data ? " Showing the last loaded sample data." : ""}</p>}
      {!data && !error && <p role="status">Loading sample history from Supabase…</p>}
      {data && selected && totals && <>
        <div className="card history-filters">
          <label>Year<select aria-label="History year" value={year} onChange={e => { const y=e.target.value; if(y === "custom") return; setFrom(y === "all" ? "2022-01" : y+"-01"); setThrough(y === "all" ? "2026-12" : y+"-12"); setPage(0); }}><option value="all">All years · 2022–2026</option>{[2022,2023,2024,2025,2026].map(y => <option key={y} value={y}>{y}</option>)}<option value="custom">Custom range</option></select></label>
          <label>From month<input type="month" aria-label="History from month" min="2022-01" max="2026-12" value={from} onChange={e => { setFrom(e.target.value); setPage(0); }} /></label>
          <label>Through month<input type="month" aria-label="History through month" min="2022-01" max="2026-12" value={through} onChange={e => { setThrough(e.target.value); setPage(0); }} /></label>
          <label>Sample club<select aria-label="History club" value={clubId} onChange={e => { setClubId(e.target.value); setPage(0); }}><option value="">All sample clubs</option>{data.clubs.filter(c => !category || c.category === category).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Category<select aria-label="History category" value={category} onChange={e => { setCategory(e.target.value); setClubId(""); setPage(0); }}><option value="">All categories</option>{[...new Set(data.clubs.map(c => c.category))].sort().map(c => <option key={c}>{c}</option>)}</select></label>
          <button type="button" className="btn small" onClick={reset}>Reset filters</button>
        </div>
        {(!from || !through || from > through) && <p className="history-error" role="alert">Choose a starting month on or before the ending month.</p>}
        <p className="history-range">{from} to {through} · {totals.events} sample events · Coverage ends {data.through}</p>
        <div className="history-kpis">{[
          ["Sample events", totals.events, `${totals.completed} completed · ${totals.cancelled} cancelled`],
          ["Actual attendance", totals.attendance, `${totals.target.toLocaleString()} target participants`],
          ["Issues", totals.issues, `${totals.resolved} resolved in this period`],
          ["Workflow transactions", totals.transactions, "Submissions, approvals and closures"],
          ["Audit entries", totals.logs, "Sample activity recorded in this period"],
          ["Club approvals", totals.approvals, "Includes annual accreditation renewals"],
        ].map(([label,value,note]) => <div className="card stat-card" key={label}><div className="label">{label}</div><div className="num">{typeof value === "number" ? value.toLocaleString() : value}</div><p>{note}</p></div>)}</div>
        <section className="card history-chart"><div className="list-toolbar"><div><h3>Historical activity</h3><p>{selected.clubs.length} sample clubs · {selected.clubs.reduce((sum,c) => sum+c.members,0)} members in their sample roster</p></div><label>Chart metric<select aria-label="History chart metric" value={metric} onChange={e => setMetric(e.target.value as Metric)}>{Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
          {chart.length ? <BarChart data={chart} height={240} /> : <p>No sample records match these filters.</p>}
        </section>
        {report && <section className="card"><h3>Monthly sample records</h3><p>Workflow transactions represent application processing, not financial payments.</p><div className="table-wrap"><table><thead><tr><th>Month</th><th>Sample club</th><th>Events</th><th>Completed</th><th>Actual attendance</th><th>Issues</th><th>Transactions</th><th>Logs</th></tr></thead><tbody>{table.slice(safePage*12,safePage*12+12).map((row: HistoryBucket) => <tr key={row.month+row.clubId}><td>{row.month}</td><td>{clubName(row.clubId)}</td><td>{row.events}</td><td>{row.completed}</td><td>{row.attendance}</td><td>{row.issues}</td><td>{row.transactions}</td><td>{row.logs}</td></tr>)}</tbody></table></div><div className="history-pagination"><button type="button" className="btn small" disabled={safePage === 0} onClick={() => setPage(safePage-1)}>Previous</button><span>Page {safePage+1} of {pages} · {table.length} club-month records</span><button type="button" className="btn small" disabled={safePage+1 >= pages} onClick={() => setPage(safePage+1)}>Next</button></div></section>}
      </>}
    </section>}
  </>;
}
