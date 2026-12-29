import { formatGap, REASONS, reportRows } from "../services/format.js";

/** The measured values of one recording. */
export default function ReportFacts({ report }) {
  const { gaps } = report;
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {reportRows(report).map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {report.reason && <p className="mt-4 text-sm">{REASONS[report.reason] ?? ""}</p>}
      {report.avgBpm === null && <p className="mt-4 text-sm">Too little usable signal to calculate BPM.</p>}
      {gaps.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">
            {gaps.length} {gaps.length === 1 ? "gap" : "gaps"} in the signal
          </summary>
          <ul className="mt-2 space-y-1 tabular-nums">
            {gaps.map((gap) => <li key={`${gap.startMs}-${gap.reason}`}>{formatGap(gap)}</li>)}
          </ul>
        </details>
      )}
    </>
  );
}
