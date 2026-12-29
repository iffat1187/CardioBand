export const DEVICE_ID = /^CB-\d{5}$/;

const isId = (v) => typeof v === "string" && v.length > 0 && v.length <= 64;
const isDevice = (v) => typeof v === "string" && DEVICE_ID.test(v);
const isSecret = (v) => typeof v === "string" && v.length > 0 && v.length <= 1000;
const isCount = (v) => Number.isInteger(v) && v >= 0;
const isSample = (v) => Number.isInteger(v) && v >= 0 && v <= 4095; // ESP32 12-bit ADC

const validators = {
  DEVICE_REGISTER: (m) =>
    isDevice(m.deviceId) && isSecret(m.deviceKey) &&
    (m.source === "simulated" || m.source === "belt") &&
    typeof m.leadOff === "boolean",
  DEVICE_STATUS: (m) => typeof m.leadOff === "boolean",
  SESSION_STARTED: (m) => isId(m.sessionId),
  SESSION_STOPPED: (m) => isId(m.sessionId) && Number.isInteger(m.lastSeq) && m.lastSeq >= -1,
  ECG_DATA: (m) =>
    isId(m.sessionId) &&
    isCount(m.seq) &&
    Number.isFinite(m.tsMs) && m.tsMs >= 0 &&
    Number.isInteger(m.sampleRateHz) && m.sampleRateHz >= 50 && m.sampleRateHz <= 1000 &&
    Array.isArray(m.samples) && m.samples.length >= 1 && m.samples.length <= 100 &&
    m.samples.every(isSample) &&
    typeof m.leadOff === "boolean",
  CLIENT_SUBSCRIBE: (m) => isDevice(m.deviceId) && isSecret(m.token),
  START_SESSION: (m) => isDevice(m.deviceId) && isId(m.requestId),
  STOP_SESSION: (m) => isDevice(m.deviceId) && isId(m.sessionId),
};

const DEVICE_TYPES = new Set(["DEVICE_STATUS", "SESSION_STARTED", "SESSION_STOPPED", "ECG_DATA"]);
const BROWSER_TYPES = new Set(["CLIENT_SUBSCRIBE", "START_SESSION", "STOP_SESSION"]);

/** Parses one frame for a connection whose role is null, "device" or "browser". */
export function parseMessage(data, isBinary, role) {
  if (isBinary) return { error: "BAD_MESSAGE" };
  let message;
  try {
    message = JSON.parse(data.toString());
  } catch {
    return { error: "BAD_MESSAGE" };
  }
  const type = message?.type;
  if (typeof type !== "string" || !Object.hasOwn(validators, type)) return { error: "UNKNOWN_TYPE" };

  const allowed =
    role === "device" ? DEVICE_TYPES.has(type)
    : role === "browser" ? BROWSER_TYPES.has(type)
    : type === "DEVICE_REGISTER" || type === "CLIENT_SUBSCRIBE";
  if (!allowed) return { error: "NOT_ALLOWED" };
  if (!validators[type](message)) return { error: "INVALID_FIELDS" };
  return { message };
}
