import { useMemo, useState } from "react";
import { ROW_MS, traceRange, traceRows } from "../services/trace.js";
import { formatElapsed } from "../services/session.js";
import { Button } from "./ui/index.jsx";

const WIDTH = 1000;
const HEIGHT = 110;
const PAGE = 6; // one minute at a time

export default function TraceStrip({ report }) {
  const [page, setPage] = useState(0);
  const { rows, low, high } = useMemo(() => {
    const [min, max] = traceRange(report.trace);
    return { rows: traceRows(report), low: min, high: max };
  }, [report]);
  const pages = Math.ceil(rows.length / PAGE);
  const x = (t) => ((t / ROW_MS) * WIDTH).toFixed(1);
  const y = (v) => (HEIGHT - ((v - low) / (high - low)) * HEIGHT).toFixed(1);

  return (
    <figure className="space-y-2">
      {rows.slice(page * PAGE, (page + 1) * PAGE).map((row) => (
        <div key={row.startMs} className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-xs tabular-nums text-ink-muted">{formatElapsed(row.startMs)}</span>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="h-24 w-full rounded bg-slate-900" role="img" aria-label={`ECG trace from ${row.startMs / 1000} to ${row.endMs / 1000} seconds${row.gaps.length ? ", with gaps" : ""}`}>
            {Array.from({ length: 9 }, (_, i) => (
              <line key={i} x1={(i + 1) * 100} x2={(i + 1) * 100} y1="0" y2={HEIGHT} stroke="#334155" vectorEffect="non-scaling-stroke" />
            ))}
            {row.gaps.map((gap) => (
              <rect key={gap.from} x={x(gap.from)} width={x(gap.to - gap.from)} y="0" height={HEIGHT} fill="#fbbf24" fillOpacity="0.28" />
            ))}
            {row.lines.map((line) => (
              <polyline key={line[0].t} points={line.map((p) => `${x(p.t)},${y(p.v)}`).join(" ")} fill="none" stroke="#2dd4bf" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        </div>
      ))}
      <figcaption className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
        <span>10 seconds in each row, lines 1 second apart. Shaded: no usable signal.</span>
        {pages > 1 && (
          <span className="flex items-center gap-3">
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Earlier</Button>
            <span className="tabular-nums">Minute {page + 1} of {pages}</span>
            <Button variant="secondary" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Later</Button>
          </span>
        )}
      </figcaption>
    </figure>
  );
}
