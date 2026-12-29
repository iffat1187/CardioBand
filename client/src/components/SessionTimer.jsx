import { useEffect, useState } from "react";
import { formatElapsed } from "../services/session.js";

export default function SessionTimer({ startedAt, elapsedMs }) {
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    if (startedAt === null) return;
    setNow(performance.now());
    const timer = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(timer);
  }, [startedAt]);

  const shown = startedAt === null ? elapsedMs : Math.max(0, now - startedAt);
  return <span className="tabular-nums">{formatElapsed(shown)}</span>;
}
