import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// For long random secrets only. Passwords use bcrypt.
export const hashSecret = (value) => createHash("sha256").update(value).digest("hex");

export function matchesHash(value, hash) {
  if (typeof value !== "string" || !hash) return false;
  return timingSafeEqual(Buffer.from(hashSecret(value), "hex"), Buffer.from(hash, "hex"));
}

export const randomToken = () => randomBytes(32).toString("base64url");

const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0, O, 1, I or L
export const randomPairingCode = () =>
  Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");

export const normalizeCode = (value) => String(value).toUpperCase().replace(/[\s-]/g, "");
