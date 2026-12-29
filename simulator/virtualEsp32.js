import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { VirtualBelt } from "./virtualBelt.js";

const envFile = fileURLToPath(new URL(".env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.DEVICE_KEY) {
  console.error("This belt has no key yet. Run: npm run setup");
  process.exit(1);
}

const belt = new VirtualBelt({
  url: process.env.WS_URL ?? "ws://127.0.0.1:5000",
  deviceId: process.env.DEVICE_ID ?? "CB-10001",
  deviceKey: process.env.DEVICE_KEY,
  log: (text) => console.log(text),
});

const keys = {
  c() {
    belt.setContact(belt.leadOff);
    console.log(belt.leadOff ? "Belt loose. Press c to fix it." : "Belt contact good.");
  },
  g() {
    belt.dropBatches(50);
    console.log(belt.session ? "Dropping one second of data." : "Start a recording first.");
  },
  x() {
    console.log("Dropping the connection for five seconds.");
    belt.dropConnection(5000);
  },
  q: quit,
  "\u0003": quit, // Ctrl+C
};

function quit() {
  belt.close();
  process.stdin.pause();
  process.exitCode = 0;
}

console.log("Virtual belt. SIMULATED DATA ONLY.");
console.log("Keys: c = loosen or fix belt, g = lose one second of data, x = drop connection, q = quit");
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.on("data", (data) => {
  for (const key of data.toString().toLowerCase()) {
    if (Object.hasOwn(keys, key)) keys[key]();
  }
});
belt.connect();
