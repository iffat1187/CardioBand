import { useEffect, useId, useRef, useState } from "react";

const REGION = "qr-region";

/** Shows the camera and calls onScan(text) once. Calls onError when there is no camera. */
export default function QrScanner({ onScan, onError }) {
  const id = `${REGION}-${useId().replace(/\W/g, "")}`;
  const callbacks = useRef({});
  callbacks.current = { onScan, onError };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stopped = false;
    let scanner;
    let done = false;
    const starting = (async () => {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (stopped) return;
      scanner = new Html5Qrcode(id);
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: (w, h) => ({ width: Math.min(w, h) * 0.7, height: Math.min(w, h) * 0.7 }) },
        (text) => {
          if (done) return;
          done = true;
          callbacks.current.onScan(text.trim());
        },
      );
      setReady(true);
    })().catch(() => {
      if (!stopped) callbacks.current.onError();
    });
    return () => {
      stopped = true;
      starting.then(() => scanner?.isScanning && scanner.stop()).catch(() => {});
    };
  }, [id]);

  return (
    <div>
      {!ready && <p role="status">Starting the camera. Allow access if the browser asks.</p>}
      <div id={id} className="mx-auto max-w-sm overflow-hidden rounded-lg" />
    </div>
  );
}
