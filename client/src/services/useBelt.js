import { useCallback, useEffect, useReducer, useRef } from "react";
import { api } from "./api.js";
import { EcgBuffer } from "./ecgBuffer.js";
import { initialState, reducer } from "./session.js";
import { connectToBelt } from "./websocket.js";

const url = () => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;

/** onRefused(code) is called when the server will not accept this login or belt. */
export function useBelt({ deviceId, token, onRefused }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const connection = useRef(null);
  const buffer = useRef(null);
  buffer.current ??= new EcgBuffer();

  useEffect(() => {
    const act = (action) => dispatch({ ...action, now: performance.now() });
    let traceSession = null;
    let lastBpm = null;

    connection.current = connectToBelt({
      url: url(),
      deviceId,
      token,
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
        if (message.type === "ERROR" && (message.code === "LOGIN_REQUIRED" || message.code === "NOT_PAIRED")) {
          connection.current.close();
          onRefused(message.code);
          return;
        }
        act({ type: "message", message });
      },
    });
    return () => connection.current.close();
  }, [deviceId, token, onRefused]);

  const start = useCallback(() => {
    dispatch({ type: "startRequested" });
    connection.current.send({ type: "START_SESSION", requestId: crypto.randomUUID() });
  }, []);

  const end = useCallback((sessionId) => {
    dispatch({ type: "endRequested", now: performance.now() });
    connection.current.send({ type: "STOP_SESSION", sessionId });
  }, []);

  const retrySave = useCallback(async (sessionId) => {
    dispatch({ type: "saveRequested", sessionId });
    try {
      const { reportId } = await api("POST", "/reports", { sessionId });
      dispatch({ type: "saved", sessionId, reportId });
    } catch {
      dispatch({ type: "saveFailed", sessionId });
    }
  }, []);

  const retry = useCallback(() => connection.current.retryNow(), []);

  return { state, buffer, start, end, retry, retrySave };
}
