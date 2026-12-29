import { existsSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { fileURLToPath } from "node:url";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { requireUser } from "./middleware/authMiddleware.js";
import { ApiError, errorHandler, notFound } from "./middleware/errors.js";
import { authRoutes } from "./routes/authRoutes.js";
import { comparisonRoutes } from "./routes/comparisonRoutes.js";
import { deviceRoutes } from "./routes/deviceRoutes.js";
import { reportRoutes } from "./routes/reportRoutes.js";
import { createDevices } from "./services/devices.js";
import { createReports } from "./services/reports.js";
import { createUsers } from "./services/users.js";
import { attachWebSocketServer } from "./websocket/wsServer.js";

const CLIENT_BUILD = fileURLToPath(new URL("../client/dist", import.meta.url));

// At most `max` requests from one address to one route in 15 minutes.
const limit = (max) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, "TOO_MANY_REQUESTS", "Too many attempts. Wait 15 minutes and try again.")),
  });

export function createCardioBandServer({ pool, jwtSecret, sendResetEmail, tls = null, allowedOrigins = [], webSocket = {}, rateLimits = true }) {
  const users = createUsers({ pool, jwtSecret, sendResetEmail });
  const devices = createDevices(pool);
  const reports = createReports(pool);

  const app = express();
  const server = tls ? createHttpsServer(tls, app) : createHttpServer(app);
  const hub = attachWebSocketServer(server, {
    allowedOrigins,
    ...webSocket,
    store: {
      verifyKey: devices.verifyKey,
      ownerOf: devices.ownerOf,
      authenticate: users.authenticate,
      saveReport: (recording) => reports.save(recording),
    },
  });

  const shared = { users, devices, reports, hub, limit: rateLimits ? limit : () => (_req, _res, next) => next() };
  const signedIn = requireUser(users);

  app.use(helmet({
    // Over plain HTTP on this computer, these two would break the page.
    hsts: Boolean(tls),
    contentSecurityPolicy: {
      directives: {
        connectSrc: ["'self'", "ws:", "wss:"],
        imgSrc: ["'self'", "data:", "blob:"],
        styleSrc: ["'self'", "'unsafe-inline'"], // Recharts sets inline styles
        upgradeInsecureRequests: tls ? [] : null,
      },
    },
  }));
  app.use("/api", express.json({ limit: "10kb" }), (req, _res, next) => {
    req.body ??= {};
    next();
  });
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/auth", authRoutes(shared));
  app.use("/api/devices", signedIn, deviceRoutes(shared));
  app.use("/api/reports", signedIn, reportRoutes(shared));
  app.use("/api/comparisons", signedIn, comparisonRoutes(shared));
  app.use("/api", () => { throw notFound(); });

  // After `npm run build`, this server also serves the dashboard.
  if (existsSync(CLIENT_BUILD)) {
    app.use(express.static(CLIENT_BUILD));
    app.get("/{*path}", (_req, res) => res.sendFile("index.html", { root: CLIENT_BUILD }));
  }
  app.use(errorHandler);

  return { server, hub, devices, users, reports };
}
