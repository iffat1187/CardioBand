// Adds a belt, or gives an existing one a new key or pairing code.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { createPool } from "../config/db.js";
import { config } from "../config/env.js";
import { createDevices } from "../services/devices.js";
import { DEVICE_ID } from "../websocket/messages.js";

const [action, deviceId] = process.argv.slice(2);
if (!["add", "code"].includes(action) || !DEVICE_ID.test(deviceId ?? "")) {
  console.error("Usage:\n  npm run belt -- add CB-10002    new belt, or a new key for an existing one\n  npm run belt -- code CB-10002   new pairing code only");
  process.exit(1);
}

const pool = createPool(config.db);
const devices = createDevices(pool);
try {
  if (action === "add") {
    console.log(`Device key: ${await devices.issueKey(deviceId)}`);
    console.log("  Goes in the belt's firmware. Shown once. Keep it out of Git and off the label.");
    const folder = fileURLToPath(new URL("../../labels/", import.meta.url));
    mkdirSync(folder, { recursive: true });
    await QRCode.toFile(`${folder}${deviceId}.png`, deviceId, { width: 400 });
    console.log(`QR label: labels/${deviceId}.png  (holds the ID only)`);
  }
  const { code, days } = await devices.issuePairingCode(deviceId);
  console.log(`Pairing code: ${code}  (works once, within ${days} days)`);
} catch (error) {
  console.error(error.code ?? error.message);
  process.exitCode = 1;
}
await pool.end();
