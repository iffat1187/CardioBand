import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { DISCLAIMER, formatDate, formatGap, REASONS, reportRows } from "./format.js";
import { formatElapsed } from "./session.js";
import { ROW_MS, traceRange, traceRows } from "./trace.js";

const MARGIN = 15; // mm
const TEAL = [15, 118, 110];
const SLATE = [30, 41, 59];
const TABLE = {
  theme: "grid",
  margin: { left: MARGIN, right: MARGIN, bottom: 22 },
  styles: { fontSize: 10, textColor: SLATE, lineColor: [203, 213, 225] },
  headStyles: { fillColor: SLATE, textColor: 255 },
};

// Letter where it is the usual paper, A4 elsewhere.
const paper = () => (/-(US|CA|MX|PH)$/.test(navigator.language) ? "letter" : "a4");

// The PDF's built-in font has no em dash.
const plain = (value) => value.replaceAll("—", "Not available").replaceAll("\u202f", " ");

function startDocument(title, simulated, orientation) {
  const doc = new jsPDF({ format: paper(), orientation });
  doc.setTextColor(...SLATE);
  doc.setFontSize(18);
  doc.text(title, MARGIN, 20);
  doc.setFontSize(10);
  doc.text(plain(`CardioBand. Made ${formatDate(new Date().toISOString())}`), MARGIN, 27);
  if (simulated) {
    const label = "SIMULATED DATA";
    const width = doc.getTextWidth(label) + 6;
    const x = doc.internal.pageSize.getWidth() - MARGIN - width;
    doc.setFillColor(...SLATE);
    doc.rect(x, 13, width, 8, "F");
    doc.setTextColor(255);
    doc.text(label, x + 3, 18.5);
    doc.setTextColor(...SLATE);
  }
  return doc;
}

function finishDocument(doc) {
  const pages = doc.getNumberOfPages();
  const height = doc.internal.pageSize.getHeight();
  const width = doc.internal.pageSize.getWidth();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(DISCLAIMER, MARGIN, height - 10);
    doc.text(`${page} / ${pages}`, width - MARGIN, height - 10, { align: "right" });
  }
  return doc;
}

export function buildReport(report) {
  const doc = startDocument("ECG recording", report.source === "simulated", "portrait");
  const rows = reportRows(report);
  if (report.reason) rows.splice(3, 0, ["Note", REASONS[report.reason] ?? ""]);
  if (report.avgBpm === null) rows.push(["BPM", "Too little usable signal to calculate BPM."]);
  rows.push(["Gaps", report.gaps.length ? report.gaps.slice(0, 8).map(formatGap).join("\n") + (report.gaps.length > 8 ? `\nand ${report.gaps.length - 8} more` : "") : "None"]);
  autoTable(doc, { ...TABLE, startY: 33, body: rows.map(([a, b]) => [a, plain(b)]), columnStyles: { 0: { fontStyle: "bold", cellWidth: 40 } } });
  drawTrace(doc, report, doc.lastAutoTable.finalY + 10);
  return finishDocument(doc);
}

function drawTrace(doc, report, top) {
  const rowHeight = 20;
  const left = MARGIN + 16;
  const width = doc.internal.pageSize.getWidth() - MARGIN - left;
  const bottom = doc.internal.pageSize.getHeight() - 18;
  const [low, high] = traceRange(report.trace);
  let y = top;

  doc.setFontSize(10);
  doc.text("Trace. 10 seconds in each row, lines 1 second apart. Shaded: no usable signal.", MARGIN, y);
  y += 4;
  for (const row of traceRows(report)) {
    if (y + rowHeight > bottom) {
      doc.addPage();
      y = MARGIN;
    }
    const px = (t) => left + (t / ROW_MS) * width;
    const py = (v) => y + rowHeight - ((v - low) / (high - low)) * rowHeight;
    doc.setFillColor(253, 230, 138);
    for (const gap of row.gaps) doc.rect(px(gap.from), y, px(gap.to) - px(gap.from), rowHeight, "F");
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.1);
    for (let second = 1; second < 10; second++) doc.line(px(second * 1000), y, px(second * 1000), y + rowHeight);
    doc.rect(left, y, width, rowHeight);
    doc.setDrawColor(...TEAL);
    doc.setLineWidth(0.25);
    for (const line of row.lines) {
      const points = line.map((p) => [px(p.t), py(p.v)]);
      const steps = points.slice(1).map(([x, v], i) => [x - points[i][0], v - points[i][1]]);
      if (steps.length) doc.lines(steps, points[0][0], points[0][1]);
    }
    doc.setFontSize(8);
    doc.text(formatElapsed(row.startMs), MARGIN, y + rowHeight / 2 + 1);
    y += rowHeight + 3;
  }
}

export function buildComparison({ title, createdAt, reports }) {
  const doc = startDocument("Comparison of recordings", reports.some((r) => r.source === "simulated"), "landscape");
  doc.setFontSize(10);
  const heading = doc.splitTextToSize(plain(`${title}. Saved ${formatDate(createdAt)}`), doc.internal.pageSize.getWidth() - 2 * MARGIN);
  doc.text(heading, MARGIN, 33);
  autoTable(doc, {
    ...TABLE,
    startY: 34 + heading.length * 5,
    head: [["No.", ...reportRows(reports[0]).map(([label]) => label)]],
    body: reports.map((report, index) => [index + 1, ...reportRows(report).map(([, value]) => plain(value))]),
    styles: { ...TABLE.styles, fontSize: 9 },
  });
  return finishDocument(doc);
}

const fileDate = (iso) => new Date(iso).toISOString().slice(0, 16).replace(/[:T]/g, "-");
export const downloadReport = (report) => buildReport(report).save(`cardioband-${fileDate(report.startedAt)}.pdf`);
export const downloadComparison = (comparison) => buildComparison(comparison).save(`cardioband-comparison-${fileDate(comparison.createdAt)}.pdf`);
