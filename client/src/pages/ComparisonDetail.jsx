import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import BpmRangeChart from "../components/BpmRangeChart.jsx";
import SimulatedBadge from "../components/SimulatedBadge.jsx";
import { Button, Card, ConfirmDialog, LoadState, Note, TextLink, useLoad } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { formatDate, reportRows } from "../services/format.js";

export default function ComparisonDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(() => api("GET", `/comparisons/${id}`), [id]);
  const [asking, setAsking] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  async function download() {
    setPdfError(false);
    try {
      (await import("../services/pdf.js")).downloadComparison(data);
    } catch {
      setPdfError(true);
    }
  }

  const columns = data?.reports.map(reportRows);
  return (
    <>
      <p><TextLink to="/comparisons">All comparisons</TextLink></p>
      {!data ? <LoadState error={error} reload={reload} /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold">{data.title}</h1>
            {data.reports.some((report) => report.source === "simulated") && <SimulatedBadge />}
          </div>
          <p className="text-slate-600">Saved {formatDate(data.createdAt)}. These values are a copy and stay the same if you delete a report.</p>
          {pdfError && <Note tone="error">The PDF could not be made. Try again.</Note>}
          <div className="flex gap-3">
            <Button onClick={download}>Download PDF</Button>
            <Button variant="secondary" onClick={() => setAsking(true)}>Delete</Button>
          </div>
          <Card><BpmRangeChart reports={data.reports} /></Card>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white" tabIndex={0} role="region" aria-label="Compared values">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-300">
                  <th scope="col" className="p-3 text-sm font-medium text-slate-600">Recording</th>
                  {data.reports.map((report, index) => <th key={report.id} scope="col" className="p-3 font-semibold">{index + 1}</th>)}
                </tr>
              </thead>
              <tbody>
                {columns[0].map(([label], row) => (
                  <tr key={label} className="border-b border-slate-100 last:border-0">
                    <th scope="row" className="p-3 text-sm font-medium whitespace-nowrap text-slate-600">{label}</th>
                    {columns.map((values, index) => <td key={data.reports[index].id} className="min-w-36 p-3 tabular-nums">{values[row][1]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {asking && (
            <ConfirmDialog
              title="Delete this comparison?"
              confirmLabel="Delete comparison"
              onCancel={() => setAsking(false)}
              onConfirm={async () => {
                await api("DELETE", `/comparisons/${id}`);
                navigate("/comparisons");
              }}
            >
              <p>The reports it was made from are not affected.</p>
            </ConfirmDialog>
          )}
        </>
      )}
    </>
  );
}
