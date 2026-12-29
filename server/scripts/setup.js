// First run: fills in the secrets, creates the database and adds the simulated belt.
// Safe to run again. It keeps existing accounts, reports and secrets.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomToken } from "../services/secrets.js";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const envFile = path("../.env");
const simulatorEnv = path("../../simulator/.env");
const DEVICE_ID = "CB-10001";

if (!existsSync(envFile)) {
  copyFileSync(path("../.env.example"), envFile);
  console.log("Created server/.env.");
}
const text = readFileSync(envFile, "utf8");
if (/^JWT_SECRET=\s*$/m.test(text)) {
  writeFileSync(envFile, text.replace(/^JWT_SECRET=\s*$/m, `JWT_SECRET=${randomToken()}`));
}

const { config } = await import("../config/env.js");
const { createDatabase, createPool, migrate } = await import("../config/db.js");
const { createDevices } = await import("../services/devices.js");

try {
  await createDatabase(config.db);
  await migrate(config.db);
} catch (error) {
  console.error(`Could not open MySQL as "${config.db.user}" on ${config.db.host}:${config.db.port} (${error.code ?? error.message}).`);
  console.error("Start MySQL, put its user and password in server/.env, then run this again.");
  process.exit(1);
}

const pool = createPool(config.db);
const devices = createDevices(pool);
if (!existsSync(simulatorEnv) || !(await devices.verifyKey(DEVICE_ID, /^DEVICE_KEY=(.*)$/m.exec(readFileSync(simulatorEnv, "utf8"))?.[1]))) {
  const key = await devices.issueKey(DEVICE_ID);
  writeFileSync(simulatorEnv, `DEVICE_ID=${DEVICE_ID}\nDEVICE_KEY=${key}\n`);
  console.log("Created simulator/.env.");
}
console.log("The database is ready.");
if (await devices.ownerOf(DEVICE_ID)) {
  console.log(`${DEVICE_ID} is already linked to an account.`);
} else {
  const { code, days } = await devices.issuePairingCode(DEVICE_ID);
  console.log(`\nPairing code for the simulated belt ${DEVICE_ID}: ${code}  (works once, within ${days} days)`);
}
await pool.end();
