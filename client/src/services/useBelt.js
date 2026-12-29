import { useCallback, useEffect, useReducer, useRef } from "react";
import { EcgBuffer } from "./ecgBuffer.js";
import { initialState, reducer } from "./session.js";
import { connectToBelt } from "./websocket.js";

const URL = import.meta.env.VITE_WS_URL ?? "ws://127.0.0.1:5000";

export function useBelt(deviceId) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const connection = useRef(null);
  const buffer = useRef(null);
  buffer.current ??= new EcgBuffer();

  useEffect(() => {
    const act = (action) => dispatch({ ...action, now: performance.now() });
    let traceSession = null;
    let lastBpm = null;

    connection.current = connectToBelt({
      url: URL,
      deviceId,
      onOpen: () => act({ type: "opened" }),
      onClose: () => act({ type: "closed" }),
      onMessage(message) {
        // Samples go straight to the chart's buffer. Rendering React 50 times a
        // second would be wasted work, so only a changed BPM reaches the state.
        if (message.type === "ECG_DATA") {
          if (message.sessionId !== traceSession) return;
          buffer.current.push(message);
          if (message.bpm !== lastBpm) {
            lastBpm = message.bpm;
            act({ type: "bpm", bpm: message.bpm });
          }
          return;
        }
        if (message.type === "DEVICE_STATUS" && message.state === "recording" && message.sessionId !== traceSession) {
          traceSession = message.sessionId;
          lastBpm = null;
          buffer.current.clear();
        }
        act({ type: "message", message });
      },
    });
    return () => connection.current.close();
  }, [deviceId]);

  const start = useCallback(() => {
    dispatch({ type: "startRequested" });
    connection.current.send({ type: "START_SESSION", requestId: crypto.randomUUID() });
  }, []);

  const end = useCallback((sessionId) => {
    dispatch({ type: "endRequested", now: performance.now() });
    connection.current.send({ type: "STOP_SESSION", sessionId });
  }, []);

  const retry = useCallback(() => connection.current.retryNow(), []);

  return { state, buffer, start, end, retry };
}
