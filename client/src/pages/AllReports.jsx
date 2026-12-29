import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button, Card, LoadState, Note, TextLink, useLoad } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { formatBpm, formatCoverage, formatDate, formatSeconds, formatSource, formatStatus } from "../services/format.js";
import { DeleteReportDialog } from "./ReportDetail.jsx";

const MAX_COMPARED = 10;

export default function AllReports() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const sort = params.get("sort") === "newest" ? "newest" : "oldest";
  const page = params.get("page") ?? "1";
  const { data, error, reload } = useLoad(() => api("GET", `/reports?sort=${sort}&page=${encodeURIComponent(page)}`), [sort, page]);
  const [selected, setSelected] = useState([]);
  const [deleting, setDeleting] = useState(null);
  const [problem, setProblem] = useState(null);

  const toggle = (id) => setSelected((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  async function compare() {
    setProblem(null);
    try {
      const { id } = await api("POST", "/comparisons", { reportIds: selected });
      navigate(`/comparisons/${id}`);
    } catch (failure) {
      setProblem(failure.message);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Reports</h1>
        {data?.total > 1 && (
          <Button variant="secondary" onClick={() => setParams({ sort: sort === "oldest" ? "newest" : "oldest" })}>
            {sort === "oldest" ? "Show newest first" : "Show oldest first"}
          </Button>
        )}
      </div>
      {problem && <Note tone="error">{problem}</Note>}
      {!data ? <LoadState error={error} reload={reload} /> : data.total === 0 ? (
        <Card><p>You have no reports yet. <TextLink to="/">Make a recording</TextLink></p></Card>
      ) : (
        <>
          <p className="text-slate-600">
            {data.total} {data.total === 1 ? "report" : "reports"}, {sort} first. Select two or more to compare them.
          </p>
          {/* A table on wide screens. Each row becomes a card on narrow ones. */}
          <table className="block w-full md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group">
              <tr className="border-b border-slate-300 text-left text-sm text-slate-600">
                {["Select", "Date", "Duration", "Average BPM", "Usable signal", "Status", "Source", "Actions"].map((name) => (
                  <th key={name} scope="col" className="py-2 pr-4 font-medium">{name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="block space-y-3 md:table-row-group">
              {data.items.map((report) => {
                const date = formatDate(report.startedAt);
                const checked = selected.includes(report.id);
                return (
                  <tr key={report.id} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-4 md:table-row md:border-b md:bg-transparent">
                    <td className="order-last md:py-3 md:pr-4">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && selected.length >= MAX_COMPARED}
                          onChange={() => toggle(report.id)}
                          aria-label={`Select the recording of ${date}`}
                          className="size-5 accent-teal-700"
                        />
                        <span className="md:hidden">Compare</span>
                      </label>
                    </td>
                    <td className="col-span-2 md:pr-4"><TextLink to={`/reports/${report.id}`}>{date}</TextLink></td>
                    <Cell label="Duration">{formatSeconds(report.durationMs)}</Cell>
                    <Cell label="Average BPM">{formatBpm(report.avgBpm)}</Cell>
                    <Cell label="Usable signal">{formatCoverage(report.coveragePercent)}</Cell>
                    <Cell label="Status">{formatStatus(report)}</Cell>
                    <Cell label="Source">{formatSource(report.source)}</Cell>
                    <td className="order-last">
                      <button type="button" onClick={() => setDeleting(report)} aria-label={`Delete the recording of ${date}`} className="cursor-pointer font-medium text-red-800 underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-offset-2">
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data.pages > 1 && (
            <nav aria-label="Pages" className="flex items-center gap-4">
              <Button variant="secondary" disabled={data.page === 1} onClick={() => setParams({ sort, page: data.page - 1 })}>Previous</Button>
              <span className="tabular-nums">Page {data.page} of {data.pages}</span>
              <Button variant="secondary" disabled={data.page === data.pages} onClick={() => setParams({ sort, page: data.page + 1 })}>Next</Button>
            </nav>
          )}
          {selected.length > 0 && (
            <div className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white p-4 shadow-lg">
              <p role="status">{selected.length} selected{selected.length === 1 ? ". Select one more to compare." : selected.length === MAX_COMPARED ? ", the most you can compare." : ""}</p>
              <div className="flex gap-3">
                <Button variant="secondary" onClick={() => setSelected([])}>Clear</Button>
                <Button disabled={selected.length < 2} onClick={compare}>Compare selected</Button>
              </div>
            </div>
          )}
        </>
      )}
      {deleting && (
        <DeleteReportDialog
          report={deleting}
          onCancel={() => setDeleting(null)}
          onDeleted={() => {
            setSelected((ids) => ids.filter((id) => id !== deleting.id));
            setDeleting(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function Cell({ label, children }) {
  return (
    <td className="tabular-nums md:pr-4">
      <span className="block text-sm text-slate-600 md:hidden">{label}</span>
      {children}
    </td>
  );
}
