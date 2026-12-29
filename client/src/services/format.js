export const REASONS = {
  device_disconnected: "The belt disconnected.",
  browser_disconnected: "The dashboard closed or lost its connection.",
  device_stopped: "The belt stopped by itself.",
  stop_timeout: "The belt did not confirm the end.",
  time_limit: "It reached the 30-minute limit.",
};

export const DISCLAIMER =
  "For informational and wellness tracking only. CardioBand does not provide a medical diagnosis.";

export const formatSeconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
export const formatBpm = (value) => (value === null ? "—" : String(Math.round(value)));
export const formatCoverage = (value) => (value === null ? "—" : `${value.toFixed(1)}%`);
export const formatSource = (source) => (source === "simulated" ? "Simulated" : "Belt");
export const formatStatus = (report) => (report.partial ? "Partial" : "Complete");
export const formatDate = (iso) =>
  new Date(iso).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
    timeZoneName: "short",
  });

/** The rows shown on the report page and in the PDF, so that both always agree. */
export function reportRows(report) {
  return [
    ["Started", formatDate(report.startedAt)],
    ["Duration", formatSeconds(report.durationMs)],
    ["Status", formatStatus(report)],
    ["Source", formatSource(report.source)],
    ["Belt", report.deviceId],
    ["Usable signal", formatCoverage(report.coveragePercent)],
    ["Average BPM", formatBpm(report.avgBpm)],
    ["Minimum BPM", formatBpm(report.minBpm)],
    ["Maximum BPM", formatBpm(report.maxBpm)],
    ["Rhythm", "Not evaluated"],
  ];
}

export const formatGap = (gap) =>
  `${formatSeconds(gap.startMs)} to ${formatSeconds(gap.endMs)}: ${gap.reason === "contact" ? "belt loose" : "data missing"}`;
