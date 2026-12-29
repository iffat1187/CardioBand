import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(file)) process.loadEnvFile(file);

const { env } = process;
const list = (value) => (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);

export const config = {
  host: env.HOST || "127.0.0.1",
  port: Number(env.PORT || 5000),
  allowInsecureLan: env.ALLOW_INSECURE_LAN === "1",
  tlsCert: env.TLS_CERT_FILE || null,
  tlsKey: env.TLS_KEY_FILE || null,
  // The address of the dashboard, used in reset emails.
  appUrl: (env.APP_URL || "http://127.0.0.1:5173").replace(/\/$/, ""),
  allowedOrigins: list(env.ALLOWED_ORIGINS),
  jwtSecret: env.JWT_SECRET || "",
  db: {
    host: env.DB_HOST || "127.0.0.1",
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || "root",
    password: env.DB_PASSWORD || "",
    database: env.DB_NAME || "cardioband_db",
    // MySQL 8's default login needs this without TLS. It is safe only on this computer.
    allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "::1"].includes(env.DB_HOST || "127.0.0.1"),
  },
  smtp: env.SMTP_HOST
    ? {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || 587),
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: env.SMTP_FROM || env.SMTP_USER,
      }
    : null,
};
