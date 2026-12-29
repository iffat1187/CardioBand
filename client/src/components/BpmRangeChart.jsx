import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBpm, formatDate, formatSource } from "../services/format.js";

const RANGE = "var(--color-chart-range)";
const AVERAGE = "var(--color-chart-average)";

function RangeTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { report, number } = payload[0].payload;
  return (
    <div className="rounded border border-line-strong bg-surface px-3 py-2 text-sm shadow">
      <p className="font-medium">{number}. {formatDate(report.startedAt)}</p>
      <p className="tabular-nums">
        {report.avgBpm === null ? "BPM not available" : `Average ${formatBpm(report.avgBpm)}, range ${formatBpm(report.minBpm)} to ${formatBpm(report.maxBpm)} BPM`}
      </p>
      <p>{formatSource(report.source)}</p>
    </div>
  );
}

/** Lowest to highest BPM of each recording as a bar, with the averages joined by a line. */
export default function BpmRangeChart({ reports }) {
  if (reports.every((report) => report.avgBpm === null)) {
    return <p>None of these recordings has enough usable signal to calculate BPM.</p>;
  }
  const data = reports.map((report, index) => ({
    report,
    number: index + 1,
    // A steady rate still needs a bar that can be seen.
    range: report.avgBpm === null ? null : [Math.min(report.minBpm, report.avgBpm - 0.5), Math.max(report.maxBpm, report.avgBpm + 0.5)],
    average: report.avgBpm,
  }));
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap justify-between gap-x-6 gap-y-1">
        <span className="font-semibold">BPM by recording, numbered as in the table</span>
        <span className="flex flex-wrap gap-x-5 text-sm text-ink-soft">
          <span><span aria-hidden="true" className="mr-1.5 inline-block h-3 w-2.5 rounded-sm align-[-1px]" style={{ background: RANGE }} />Lowest to highest</span>
          <span><span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full" style={{ background: AVERAGE }} />Average</span>
          <span>No mark: not available</span>
        </span>
      </figcaption>
      <div role="img" aria-label="Chart of BPM for each recording. The table below has the same values." className="h-72">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="number" interval={0} tick={{ fontSize: 12, fill: "var(--color-ink-muted)" }} tickLine={false} axisLine={{ stroke: "var(--color-control)" }} />
            <YAxis
              width={44}
              domain={[(min) => Math.max(0, Math.floor((min - 10) / 10) * 10), (max) => Math.ceil((max + 10) / 10) * 10]}
              allowDecimals={false}
              tick={{ fontSize: 12, fill: "var(--color-ink-muted)" }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip content={<RangeTooltip />} cursor={{ fill: "var(--color-hover)" }} />
            <Bar dataKey="range" fill={RANGE} barSize={18} radius={4} isAnimationActive={false} />
            <Line dataKey="average" stroke={AVERAGE} strokeWidth={2} dot={{ r: 5, fill: AVERAGE, stroke: "var(--color-surface)", strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
