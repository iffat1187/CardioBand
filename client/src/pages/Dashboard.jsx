import EcgLiveChart from "../components/EcgLiveChart.jsx";
import SessionSummary from "../components/SessionSummary.jsx";
import SessionTimer from "../components/SessionTimer.jsx";
import { canEnd, canStart, statusMessage } from "../services/session.js";
import { useBelt } from "../services/useBelt.js";

const DEVICE_ID = "CB-10001"; // pairing replaces this in phase 3

const TONES = {
  ok: { icon: "✓", className: "border-teal-700 bg-teal-50 text-teal-900" },
  busy: { icon: "…", className: "border-slate-400 bg-slate-100 text-slate-800" },
  warning: { icon: "!", className: "border-amber-600 bg-amber-50 text-amber-950" },
};

// aria-disabled keeps keyboard focus on the button when it stops being usable.
function Button({ enabled, onClick, className, ...props }) {
  return (
    <button
      type="button"
      aria-disabled={!enabled}
      onClick={() => enabled && onClick()}
      className={`rounded-lg px-8 py-3 text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
        enabled ? `cursor-pointer ${className}` : "cursor-not-allowed bg-slate-200 text-slate-500"
      }`}
      {...props}
    />
  );
}

function Status({ label, value }) {
  return (
    <div className="flex gap-2">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

export default function Dashboard() {
  const { state, buffer, start, end, retry } = useBelt(DEVICE_ID);
  const status = statusMessage(state);
  const tone = TONES[status.tone];
  const connected = state.connection === "connected";

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">CardioBand</h1>
        <p className="rounded-md bg-slate-800 px-3 py-1 text-sm font-semibold text-white">Simulated data</p>
      </header>

      <dl className="flex flex-wrap gap-x-8 gap-y-1">
        <Status label="Server" value={connected ? "Connected" : "Disconnected"} />
        <Status label={`Belt ${DEVICE_ID}`} value={!connected ? "Unknown" : state.online ? "Online" : "Offline"} />
        <Status label="Contact" value={!connected || !state.online ? "Unknown" : state.leadOff ? "Loose" : "Good"} />
      </dl>

      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border-l-4 px-4 py-3 ${tone.className}`}>
        <p role="status" id="status-message">
          <span aria-hidden="true" className="mr-3 inline-block w-3 text-center font-bold">{tone.icon}</span>
          {status.text}
        </p>
        {state.connection === "disconnected" && (
          <button type="button" onClick={retry} className="cursor-pointer font-semibold underline underline-offset-2">
            Retry now
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-x-12 gap-y-5">
        <div className="flex gap-3">
          <Button enabled={canStart(state)} onClick={start} aria-describedby="status-message" className="bg-teal-700 text-white hover:bg-teal-800">
            Start
          </Button>
          <Button enabled={canEnd(state)} onClick={() => end(state.sessionId)} className="bg-slate-800 text-white hover:bg-slate-900">
            End
          </Button>
        </div>
        <div>
          <p className="text-sm text-slate-600">Elapsed time</p>
          <p className="text-3xl font-semibold" data-testid="timer">
            <SessionTimer startedAt={state.startedAt} elapsedMs={state.elapsedMs} />
          </p>
        </div>
        <div>
          <p className="text-sm text-slate-600">BPM</p>
          <p className="text-5xl font-semibold tabular-nums" data-testid="bpm">
            {state.bpm === null ? <span aria-label="Not available">—</span> : Math.round(state.bpm)}
          </p>
        </div>
      </div>

      <EcgLiveChart
        buffer={buffer}
        description={`Simulated ECG trace, last 10 seconds. ${state.bpm === null ? "BPM is not available." : `${Math.round(state.bpm)} BPM.`}`}
      />

      {state.summary && <SessionSummary summary={state.summary} />}

      <footer className="text-sm text-slate-600">
        For informational and wellness tracking only. CardioBand does not provide a medical diagnosis.
      </footer>
    </main>
  );
}
