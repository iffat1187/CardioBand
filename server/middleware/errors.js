import { randomUUID } from "node:crypto";

/** An error whose message is safe to show to the user. */
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}

export const notFound = () => new ApiError(404, "NOT_FOUND", "This item was not found.");

export function errorHandler(error, req, res, _next) {
  const requestId = randomUUID();
  let known = error;
  if (!(error instanceof ApiError)) {
    // body-parser marks a malformed or oversized body with a 4xx status.
    if (error.status >= 400 && error.status < 500) {
      known = new ApiError(error.status, "BAD_REQUEST", "The request could not be read.");
    } else {
      console.error(`[${requestId}] ${req.method} ${req.baseUrl}${req.path}: ${error.code ?? ""} ${error.stack}`);
      known = new ApiError(500, "SERVER_ERROR", "Something went wrong. Try again.");
    }
  }
  const { status, code, message, fields } = known;
  res.status(status).json({ error: { code, message, fields, requestId } });
}
