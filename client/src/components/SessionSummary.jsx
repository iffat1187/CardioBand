const REASONS = {
  device_disconnected: "The belt disconnected.",
  browser_disconnected: "This page lost its connection.",
  device_stopped: "The belt stopped by itself.",
  stop_timeout: "The belt did not confirm the end.",
};

const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const bpm = (value) => (value === null ? "—" : Math.round(value));

function Item({ label, children }) {
  return (
    <div>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

export default function SessionSummary({ summary }) {
  const { gaps } = summary;
  return (
    <section aria-labelledby="summary-title" className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id="summary-title" className="text-lg font-semibold">Last recording</h2>
      <p className="mt-1 text-sm text-slate-600">
        {summary.partial ? `Partial. ${REASONS[summary.reason] ?? ""}` : "Complete."}{" "}
        Not saved. It is lost when the server stops.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Item label="Started">{new Date(summary.startedAt).toLocaleString()}</Item>
        <Item label="Duration">{seconds(summary.durationMs)}</Item>
        <Item label="Usable signal">{summary.coveragePercent === null ? "—" : `${summary.coveragePercent.toFixed(1)}%`}</Item>
        <Item label="Average / min / max BPM">
          {bpm(summary.avgBpm)} / {bpm(summary.minBpm)} / {bpm(summary.maxBpm)}
        </Item>
        <Item label="Source">{summary.source === "simulated" ? "Simulated" : summary.source}</Item>
        <Item label="Rhythm">Not evaluated</Item>
      </dl>
      {summary.avgBpm === null && (
        <p className="mt-4 text-sm">Too little usable signal to calculate BPM.</p>
      )}
      {gaps.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">
            {gaps.length} {gaps.length === 1 ? "gap" : "gaps"} in the signal
          </summary>
          <ul className="mt-2 space-y-1 tabular-nums">
            {gaps.map((gap) => (
              <li key={gap.startMs}>
                {seconds(gap.startMs)} to {seconds(gap.endMs)}: {gap.reason === "contact" ? "belt loose" : "data missing"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
