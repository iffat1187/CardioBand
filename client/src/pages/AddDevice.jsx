import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import QrScanner from "../components/QrScanner.jsx";
import { Button, Card, Field, Note } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { useAuth } from "../services/auth.jsx";
import { useForm } from "../services/useForm.js";

const DEVICE_ID = /^CB-\d{5}$/;
const STEPS = ["Find the ID", "Confirm", "Ready"];

export default function AddDevice() {
  const { device, setDevice } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState(null);
  const form = useForm({ deviceId: "", pairingCode: "" }, async (values) => {
    const result = await api("POST", "/devices/activate", { ...values, deviceId: values.deviceId.trim().toUpperCase() });
    setStep(2);
    setDevice(result.device);
  });

  function check(text) {
    const id = text.trim().toUpperCase();
    setScanning(false);
    if (!DEVICE_ID.test(id)) {
      setProblem(`"${text.slice(0, 40)}" is not a belt ID. It looks like CB-10001.`);
      return;
    }
    setProblem(null);
    form.setValues((values) => ({ ...values, deviceId: id }));
    setStep(1);
  }

  if (device && step !== 2) return <Navigate to="/belt" replace />;

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <h1 className="text-2xl font-semibold">Add your belt</h1>
      <ol className="flex gap-5 text-sm">
        {STEPS.map((label, index) => (
          <li key={label} aria-current={index === step ? "step" : undefined} className={index === step ? "font-semibold text-teal-800" : "text-slate-600"}>
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      {problem && <Note tone="error">{problem}</Note>}

      {step === 0 && (
        <Card className="space-y-5">
          {scanning ? (
            <>
              <QrScanner
                onScan={check}
                onError={() => {
                  setScanning(false);
                  setProblem("The camera is not available. Enter the ID below instead.");
                }}
              />
              <Button variant="secondary" onClick={() => setScanning(false)}>Stop camera</Button>
            </>
          ) : (
            <Button onClick={() => { setProblem(null); setScanning(true); }}>Scan the QR code</Button>
          )}
          <form className="space-y-3 border-t border-slate-200 pt-5" onSubmit={(event) => { event.preventDefault(); check(form.values.deviceId); }}>
            <Field label="Or enter the belt ID" placeholder="CB-10001" autoComplete="off" required hint="Printed on the belt" {...form.field("deviceId")} />
            <Button type="submit" variant="secondary">Continue</Button>
          </form>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <form onSubmit={form.onSubmit} className="space-y-4">
            <p>Link belt <strong>{form.values.deviceId}</strong> to your account?</p>
            {form.error && <Note tone="error">{form.error.message}</Note>}
            <Field label="Pairing code" autoComplete="off" autoCapitalize="characters" required hint="The 8 characters that came with the belt" {...form.field("pairingCode")} />
            <div className="flex gap-3">
              <Button type="submit" disabled={form.busy}>Link belt</Button>
              <Button variant="secondary" onClick={() => setStep(0)}>Back</Button>
            </div>
          </form>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4">
          <Note>{form.values.deviceId} is linked to your account.</Note>
          <Button onClick={() => navigate("/")}>Go to recording</Button>
        </Card>
      )}
    </div>
  );
}
