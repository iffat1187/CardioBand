import { readFileSync } from "node:fs";
import { createCardioBandServer } from "./app.js";
import { createPool, migrate } from "./config/db.js";
import { config } from "./config/env.js";
import { createMailer } from "./services/mailer.js";

const LOOPBACK = ["127.0.0.1", "localhost", "::1"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

const tls = config.tlsCert && config.tlsKey
  ? { cert: readFileSync(config.tlsCert), key: readFileSync(config.tlsKey) }
  : null;
if (!LOOPBACK.includes(config.host) && !tls && !config.allowInsecureLan) {
  fail("HOST opens this server to other computers without encryption. Set TLS_CERT_FILE and TLS_KEY_FILE, or ALLOW_INSECURE_LAN=1 for a bench test with no real recordings.");
}

try {
  await migrate(config.db);
} catch (error) {
  fail(`The database is not ready (${error.code ?? error.message}). Check server/.env and run: npm run setup`);
}

let server;
try {
  ({ server } = createCardioBandServer({
    pool: createPool(config.db),
    jwtSecret: config.jwtSecret,
    sendResetEmail: createMailer(config),
    tls,
    allowedOrigins: [...config.allowedOrigins, config.appUrl],
  }));
} catch (error) {
  fail(error.message);
}

server.on("error", (error) => {
  fail(error.code === "EADDRINUSE"
    ? `Port ${config.port} is already in use. Stop the other program or set PORT.`
    : error.message);
});
server.listen(config.port, config.host, () => {
  console.log(`CardioBand server listening on ${tls ? "https" : "http"}://${config.host}:${config.port}`);
  if (!LOOPBACK.includes(config.host) && !tls) {
    console.warn("WARNING: connections are not encrypted. Bench tests only. Do not record a person.");
  }
});
