import { Router } from "express";

export function authRoutes({ users, devices, hub, limit }) {
  const router = Router();
  const respond = async (res, status, { token, user }) =>
    res.status(status).json({ token, user, device: await devices.forUser(user.id) });

  router.post("/register", limit(20), async (req, res) => respond(res, 201, await users.register(req.body)));
  router.post("/login", limit(10), async (req, res) => respond(res, 200, await users.login(req.body)));

  router.post("/forgot-password", limit(5), (req, res) => {
    // Answer first, so that the delay does not show whether the account exists.
    res.json({ message: "If that email is registered, a reset link is on its way." });
    users.requestReset(req.body.email).catch((error) => console.error(`Reset email failed: ${error.code ?? error.message}`));
  });

  router.post("/reset-password", limit(10), async (req, res) => {
    const userId = await users.resetPassword(req.body);
    hub.disconnectUser(userId);
    res.json({ message: "Your password is changed. Log in with the new one." });
  });

  return router;
}
