import ReportFacts from "./ReportFacts.jsx";
import { Button, Card, TextLink } from "./ui/index.jsx";

export default function SessionSummary({ result, onRetrySave }) {
  const { summary, reportId, saveState } = result;
  return (
    <Card aria-labelledby="summary-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="summary-title" className="text-lg font-semibold">Last recording</h2>
        <div role="status" className="flex flex-wrap items-center gap-3">
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && <><span>✓ Saved</span><TextLink to={`/reports/${reportId}`}>Open report</TextLink></>}
          {saveState === "failed" && (
            <>
              <span className="font-medium text-red-800">! Not saved</span>
              <Button variant="secondary" onClick={() => onRetrySave(summary.sessionId)}>Retry</Button>
            </>
          )}
        </div>
      </div>
      <ReportFacts report={summary} />
    </Card>
  );
}
