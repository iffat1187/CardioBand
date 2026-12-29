import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { transaction } from "../config/db.js";
import { ApiError } from "../middleware/errors.js";
import { hashSecret, randomToken } from "./secrets.js";

const TOKEN_HOURS = 12;
const RESET_MINUTES = 30;
// Compared when a username is unknown, so that both cases take equally long.
const DUMMY_HASH = bcrypt.hashSync("no such user", 12);

const text = (value) => (typeof value === "string" ? value.trim() : "");

function checkPassword(fields, password, confirmPassword) {
  if (typeof password !== "string" || password.length < 8) {
    fields.password = "Use at least 8 characters.";
  } else if (Buffer.byteLength(password) > 72) {
    fields.password = "Use at most 72 characters."; // bcrypt ignores the rest
  }
  if (password !== confirmPassword) fields.confirmPassword = "The passwords do not match.";
}

function rejectInvalid(fields) {
  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, "INVALID_FIELDS", "Check the highlighted fields.", fields);
  }
}

export function createUsers({ pool, jwtSecret, sendResetEmail }) {
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("JWT_SECRET is missing or too short. Run: npm run setup");
  }

  async function login({ username, password }) {
    const [[user]] = await pool.execute("SELECT * FROM users WHERE username = ?", [text(username)]);
    const matches = await bcrypt.compare(typeof password === "string" ? password : "", user?.password_hash ?? DUMMY_HASH);
    if (!user || !matches) throw new ApiError(401, "LOGIN_FAILED", "The username or password is wrong.");
    const token = jwt.sign({ v: user.token_version }, jwtSecret, {
      algorithm: "HS256",
      subject: String(user.id),
      expiresIn: `${TOKEN_HOURS}h`,
    });
    return { token, user: { id: user.id, username: user.username } };
  }

  return {
    login,

    async register(body) {
      const username = text(body.username);
      const email = text(body.email).toLowerCase();
      const phone = text(body.phone);
      const fields = {};
      if (!/^[A-Za-z0-9_.-]{3,50}$/.test(username)) {
        fields.username = "Use 3 to 50 letters, digits, dots, dashes or underscores.";
      }
      if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "Enter a valid email address.";
      if (!/^\+?[0-9 ()-]{6,20}$/.test(phone)) fields.phone = "Enter a valid phone number.";
      checkPassword(fields, body.password, body.confirmPassword);
      rejectInvalid(fields);

      const hash = await bcrypt.hash(body.password, 12);
      try {
        await pool.execute(
          "INSERT INTO users (username, email, phone, password_hash) VALUES (?, ?, ?, ?)",
          [username, email, phone, hash],
        );
      } catch (error) {
        if (error.code !== "ER_DUP_ENTRY") throw error;
        const field = /email/.test(error.sqlMessage.split("for key").at(-1)) ? "email" : "username";
        throw new ApiError(409, "ALREADY_USED", "Check the highlighted fields.", {
          [field]: `This ${field} is already registered.`,
        });
      }
      return login({ username, password: body.password });
    },

    /** Returns { id, username, expiresAt } or null. */
    async authenticate(token) {
      let claims;
      try {
        claims = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
      } catch {
        return null;
      }
      const [[user]] = await pool.execute("SELECT id, username, token_version FROM users WHERE id = ?", [Number(claims.sub)]);
      if (!user || user.token_version !== claims.v) return null;
      return { id: user.id, username: user.username, expiresAt: claims.exp * 1000 };
    },

    async requestReset(emailInput) {
      const email = text(emailInput).toLowerCase();
      const [[user]] = await pool.execute("SELECT id, email FROM users WHERE email = ?", [email]);
      if (!user) return;
      const token = randomToken();
      await pool.execute(
        "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? MINUTE)",
        [user.id, hashSecret(token), RESET_MINUTES],
      );
      await sendResetEmail(user.email, token, RESET_MINUTES);
    },

    /** Returns the id of the user whose password changed. */
    async resetPassword({ token, password, confirmPassword }) {
      const fields = {};
      checkPassword(fields, password, confirmPassword);
      rejectInvalid(fields);
      const hash = await bcrypt.hash(password, 12);
      return transaction(pool, async (db) => {
        const [[reset]] = await db.execute(
          "SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE",
          [hashSecret(String(token ?? ""))],
        );
        if (!reset) throw new ApiError(400, "RESET_INVALID", "This reset link has expired or was already used. Request a new one.");
        // Use up every open link of this account, not only this one.
        await db.execute("UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [reset.user_id]);
        await db.execute("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?", [hash, reset.user_id]);
        return reset.user_id;
      });
    },
  };
}
