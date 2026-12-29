import { useCallback } from "react";
import { Navigate } from "react-router";
import EcgLiveChart from "../components/EcgLiveChart.jsx";
import SessionSummary from "../components/SessionSummary.jsx";
import SessionTimer from "../components/SessionTimer.jsx";
import SimulatedBadge from "../components/SimulatedBadge.jsx";
import { Button, Note } from "../components/ui/index.jsx";
import { useAuth } from "../services/auth.jsx";
import { canEnd, canStart, statusMessage } from "../services/session.js";
import { useBelt } from "../services/useBelt.js";

function Status({ label, value }) {
  return (
    <div className="flex gap-2">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

export default function Dashboard() {
  const { device } = useAuth();
  return device ? <Recorder deviceId={device.deviceId} /> : <Navigate to="/add-device" replace />;
}

function Recorder({ deviceId }) {
  const { login, signOut, refreshDevice } = useAuth();
  const onRefused = useCallback((code) => {
    if (code === "LOGIN_REQUIRED") signOut("Your login has expired. Log in again.");
    else refreshDevice();
  }, [signOut, refreshDevice]);
  const { state, buffer, start, end, retry, retrySave } = useBelt({ deviceId, token: login.token, onRefused });

  const status = statusMessage(state);
  const connected = state.connection === "connected";
  const simulated = state.source === "simulated";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Record</h1>
        {simulated && <SimulatedBadge />}
      </div>

      <dl className="flex flex-wrap gap-x-8 gap-y-1">
        <Status label="Server" value={connected ? "Connected" : "Disconnected"} />
        <Status label={`Belt ${deviceId}`} value={!connected ? "Unknown" : state.online ? "Online" : "Offline"} />
        <Status label="Contact" value={!connected || !state.online ? "Unknown" : state.leadOff ? "Loose" : "Good"} />
      </dl>

      <Note
        tone={status.tone}
        id="status-message"
        action={state.connection === "disconnected" && <Button variant="secondary" onClick={retry}>Retry now</Button>}
      >
        {status.text}
      </Note>

      <div className="flex flex-wrap items-end gap-x-12 gap-y-5">
        <div className="flex gap-3 text-lg">
          <Button disabled={!canStart(state)} onClick={start} aria-describedby="status-message" className="px-8 py-3">Start</Button>
          <Button variant="secondary" disabled={!canEnd(state)} onClick={() => end(state.sessionId)} className="px-8 py-3">End</Button>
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
        description={`${simulated ? "Simulated ECG" : "ECG"} trace, last 10 seconds. ${state.bpm === null ? "BPM is not available." : `${Math.round(state.bpm)} BPM.`}`}
      />

      {state.result && <SessionSummary result={state.result} onRetrySave={retrySave} />}
    </>
  );
}
