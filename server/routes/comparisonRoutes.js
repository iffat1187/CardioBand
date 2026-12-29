import { Router } from "express";

export function comparisonRoutes({ reports }) {
  const router = Router();

  router.get("/", async (req, res) => res.json({ items: await reports.listComparisons(req.user.id) }));
  router.post("/", async (req, res) => res.status(201).json({ id: await reports.compare(req.user.id, req.body) }));
  router.get("/:id", async (req, res) => res.json(await reports.getComparison(req.user.id, req.params.id)));
  router.delete("/:id", async (req, res) => {
    await reports.removeComparison(req.user.id, req.params.id);
    res.status(204).end();
  });

  return router;
}
