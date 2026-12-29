import { Router } from "express";
import { ApiError, notFound } from "../middleware/errors.js";

export function reportRoutes({ reports, hub }) {
  const router = Router();

  router.get("/", async (req, res) => res.json(await reports.list(req.user.id, req.query)));

  // Retries a save from the server's own copy. Values from the browser are ignored.
  router.post("/", async (req, res) => {
    const { sessionId } = req.body;
    if (typeof sessionId !== "string") throw new ApiError(400, "INVALID_FIELDS", "sessionId is required.");
    const reportId = (await reports.idForSession(req.user.id, sessionId)) ?? (await hub.retrySave(req.user.id, sessionId));
    if (!reportId) throw notFound();
    res.json({ reportId });
  });

  router.get("/:id", async (req, res) => res.json(await reports.get(req.user.id, req.params.id)));

  router.delete("/:id", async (req, res) => {
    await reports.remove(req.user.id, req.params.id);
    res.status(204).end();
  });

  return router;
}
