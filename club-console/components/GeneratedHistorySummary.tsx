import type { HistoricalIssue, HistoricalTransaction } from "@/types/club";

type HistoricalEvent = { isSynthetic?: boolean; actualAttendance?: number; historyIssues?: HistoricalIssue[]; historyTransactions?: HistoricalTransaction[]; historyLogCount?: number };
export function GeneratedHistorySummary({ events }: { events: HistoricalEvent[] }) {
  const generated = events.filter(event => event.isSynthetic);
  if (!generated.length) return null;
  const issues = generated.flatMap(event => event.historyIssues || []);
  return <section className="generated-history-summary" aria-label="Generated historical activity">
    <div><strong>Historical activity included</strong><p>These totals include fictional 2022–2026 records generated for this project. They are marked in the records and audit trail.</p></div>
    <div className="history-inline-stats">
      <span><b>{generated.length.toLocaleString()}</b> historical events</span>
      <span><b>{generated.reduce((sum,event) => sum+(event.actualAttendance || 0),0).toLocaleString()}</b> recorded attendance</span>
      <span><b>{issues.length.toLocaleString()}</b> issues · {issues.filter(issue => issue.status === "resolved").length} resolved</span>
      <span><b>{generated.reduce((sum,event) => sum+(event.historyTransactions?.length || 0),0).toLocaleString()}</b> workflow transactions</span>
    </div>
  </section>;
}
