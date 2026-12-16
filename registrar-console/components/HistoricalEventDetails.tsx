import type { HistoricalIssue, HistoricalTransaction } from "@/types/club";

export function HistoricalEventDetails({ event }: { event?: { isSynthetic?: boolean; actualAttendance?: number; historyIssues?: HistoricalIssue[]; historyTransactions?: HistoricalTransaction[] } }) {
  if (!event?.isSynthetic) return null;
  return <details className="historical-event-details"><summary>Generated history · attendance, issues and workflow</summary>
    <p>Fictional historical record generated for this project.</p>
    <p><b>Recorded attendance:</b> {event.actualAttendance ?? "Not recorded"}</p>
    <h4>Issues and resolutions</h4>
    {event.historyIssues?.length ? event.historyIssues.map(issue => <div key={issue.id}><b>{issue.category} · {issue.status}</b><p>{issue.description}</p><p>{issue.resolution}</p></div>) : <p>No issues recorded.</p>}
    <h4>Workflow transactions</h4>
    {(event.historyTransactions || []).map(transaction => <p key={transaction.id}>{transaction.occurred_at.slice(0,10)} · {transaction.kind.replaceAll("_"," ")} · {transaction.from_status} → {transaction.to_status}</p>)}
  </details>;
}
