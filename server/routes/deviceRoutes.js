import { Router } from "express";
import { ApiError } from "../middleware/errors.js";

export function deviceRoutes({ devices, hub, limit }) {
  const router = Router();

  router.get("/me", async (req, res) => res.json({ device: await devices.forUser(req.user.id) }));

  router.post("/activate", limit(10), async (req, res) => {
    await devices.activate(req.user.id, req.body);
    res.status(201).json({ device: await devices.forUser(req.user.id) });
  });

  router.delete("/me", async (req, res) => {
    const device = await devices.forUser(req.user.id);
    if (device) {
      if (hub.isBusy(device.deviceId)) throw new ApiError(409, "RECORDING", "End the recording before you unlink the belt.");
      await devices.unlink(req.user.id);
      hub.revoke(device.deviceId);
    }
    res.status(204).end();
  });

  return router;
}
