export const ROW_MS = 10_000;
export const ADC_MIN = 0;
export const ADC_MAX = 4095;

/**
 * Splits a saved trace into ten-second rows. Each row has lines of { t, v } points,
 * with t in ms from the start of the row, and the gaps that fall inside it.
 */
export function traceRows({ trace, gaps, durationMs, sampleRateHz }) {
  const stepMs = 1000 / sampleRateHz;
  const rows = Array.from({ length: Math.max(1, Math.ceil(durationMs / ROW_MS)) }, (_, i) => ({
    startMs: i * ROW_MS,
    endMs: Math.min(durationMs, (i + 1) * ROW_MS),
    lines: [],
    gaps: [],
  }));
  let previous = null; // the end of the line being drawn
  for (const { startMs, samples } of trace) {
    samples.forEach((v, i) => {
      const t = startMs + i * stepMs;
      const index = Math.min(rows.length - 1, Math.floor(t / ROW_MS));
      const row = rows[index];
      const joins = previous && previous.index === index && t - previous.t < stepMs + 10;
      if (!joins) row.lines.push([]);
      row.lines.at(-1).push({ t: t - row.startMs, v });
      previous = { index, t };
    });
  }
  for (const gap of gaps) {
    for (const row of rows) {
      const from = Math.max(gap.startMs, row.startMs);
      const to = Math.min(gap.endMs, row.endMs);
      if (to > from) row.gaps.push({ from: from - row.startMs, to: to - row.startMs });
    }
  }
  return rows;
}

/** A vertical range that fits the trace, with a margin and a minimum height. */
export function traceRange(trace) {
  let min = Infinity;
  let max = -Infinity;
  for (const { samples } of trace) {
    for (const v of samples) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (min > max) return [ADC_MIN, ADC_MAX];
  const margin = Math.max(100, (max - min) * 0.1);
  return [Math.max(ADC_MIN, min - margin), Math.min(ADC_MAX, max + margin)];
}
