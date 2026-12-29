import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { Button, Card, ConfirmDialog } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { useAuth } from "../services/auth.jsx";
import { formatDate } from "../services/format.js";

export default function BeltSettings() {
  const { device, setDevice } = useAuth();
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();
  if (!device) return <Navigate to="/add-device" replace />;

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <h1 className="text-2xl font-semibold">Your belt</h1>
      <Card className="space-y-4">
        <dl className="space-y-3">
          <div><dt className="text-sm text-slate-600">Belt ID</dt><dd className="font-medium">{device.deviceId}</dd></div>
          <div><dt className="text-sm text-slate-600">Linked</dt><dd className="font-medium">{formatDate(device.activatedAt)}</dd></div>
        </dl>
        <Button variant="secondary" onClick={() => setAsking(true)}>Replace or unlink this belt</Button>
      </Card>
      {asking && (
        <ConfirmDialog
          title={`Unlink ${device.deviceId}?`}
          confirmLabel="Unlink belt"
          onCancel={() => setAsking(false)}
          onConfirm={async () => {
            await api("DELETE", "/devices/me");
            navigate("/add-device");
            setDevice(null);
          }}
        >
          <p>You can no longer record with it. Your reports stay in your account.</p>
          <p>To link this belt again you need a new pairing code.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
