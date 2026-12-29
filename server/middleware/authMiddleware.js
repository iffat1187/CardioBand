import { ApiError } from "./errors.js";

export function requireUser(users) {
  return async (req, _res, next) => {
    const [scheme, token] = (req.get("authorization") ?? "").split(" ");
    const user = scheme === "Bearer" && token ? await users.authenticate(token) : null;
    if (!user) throw new ApiError(401, "LOGIN_REQUIRED", "Your login has expired. Log in again.");
    req.user = user;
    next();
  };
}
