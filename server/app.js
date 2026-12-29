import { createServer } from "node:http";
import express from "express";
import { attachWebSocketServer } from "./websocket/wsServer.js";

export function createCardioBandServer(options) {
  const app = express();
  app.disable("x-powered-by");
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

  const httpServer = createServer(app);
  const wss = attachWebSocketServer(httpServer, options);
  return { httpServer, wss };
}
