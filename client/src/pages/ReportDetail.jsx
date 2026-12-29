import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import ReportFacts from "../components/ReportFacts.jsx";
import SimulatedBadge from "../components/SimulatedBadge.jsx";
import TraceStrip from "../components/TraceStrip.jsx";
import { Button, Card, ConfirmDialog, LoadState, Note, TextLink, useLoad } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { formatDate } from "../services/format.js";

export function DeleteReportDialog({ report, onCancel, onDeleted }) {
  return (
    <ConfirmDialog
      title="Delete this report?"
      confirmLabel="Delete report"
      onCancel={onCancel}
      onConfirm={async () => {
        await api("DELETE", `/reports/${report.id}`);
        onDeleted();
      }}
    >
      <p>The recording of {formatDate(report.startedAt)} and its trace are deleted for good.</p>
      <p>Saved comparisons keep a copy of its summary values. You can delete those separately.</p>
    </ConfirmDialog>
  );
}

export default function ReportDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: report, error, reload } = useLoad(() => api("GET", `/reports/${id}`), [id]);
  const [asking, setAsking] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  async function download() {
    setPdfError(false);
    try {
      (await import("../services/pdf.js")).downloadReport(report);
    } catch {
      setPdfError(true);
    }
  }

  return (
    <>
      <p><TextLink to="/reports">All reports</TextLink></p>
      {!report ? <LoadState error={error} reload={reload} /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold">Recording, {formatDate(report.startedAt)}</h1>
            {report.source === "simulated" && <SimulatedBadge />}
          </div>
          {pdfError && <Note tone="error">The PDF could not be made. Try again.</Note>}
          <div className="flex gap-3">
            <Button onClick={download}>Download PDF</Button>
            <Button variant="secondary" onClick={() => setAsking(true)}>Delete</Button>
          </div>
          <Card><ReportFacts report={report} /></Card>
          <TraceStrip report={report} />
          {asking && <DeleteReportDialog report={report} onCancel={() => setAsking(false)} onDeleted={() => navigate("/reports")} />}
        </>
      )}
    </>
  );
}
