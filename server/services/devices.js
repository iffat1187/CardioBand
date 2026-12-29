import { transaction } from "../config/db.js";
import { ApiError } from "../middleware/errors.js";
import { DEVICE_ID } from "../websocket/messages.js";
import { hashSecret, matchesHash, normalizeCode, randomPairingCode, randomToken } from "./secrets.js";

const CODE_DAYS = 30;

export function createDevices(pool) {
  return {
    async forUser(userId) {
      const [[row]] = await pool.execute("SELECT device_id, activated_at FROM devices WHERE owner_id = ?", [userId]);
      return row ? { deviceId: row.device_id, activatedAt: row.activated_at.toISOString() } : null;
    },

    /** Links a belt to an account. One failure message for every cause, so that
     *  it reveals neither which IDs exist nor who owns them. */
    async activate(userId, { deviceId, pairingCode }) {
      if (!DEVICE_ID.test(deviceId ?? "")) {
        throw new ApiError(400, "INVALID_DEVICE_ID", "A belt ID looks like CB-10001.");
      }
      const refused = () => new ApiError(400, "PAIRING_REFUSED", "The belt ID or pairing code is wrong, expired or already used.");
      try {
        await transaction(pool, async (db) => {
          const [[device]] = await db.execute(
            `SELECT id, owner_id, pairing_code_hash, pairing_expires_at > UTC_TIMESTAMP() AS code_valid
             FROM devices WHERE device_id = ? FOR UPDATE`,
            [deviceId],
          );
          if (!device || device.owner_id || !device.code_valid) throw refused();
          if (!matchesHash(normalizeCode(pairingCode ?? ""), device.pairing_code_hash)) throw refused();
          await db.execute(
            "UPDATE devices SET owner_id = ?, activated_at = UTC_TIMESTAMP(), pairing_code_hash = NULL, pairing_expires_at = NULL WHERE id = ?",
            [userId, device.id],
          );
        });
      } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
          throw new ApiError(409, "BELT_ALREADY_LINKED", "Your account already has a belt. Unlink it first.");
        }
        throw error;
      }
    },

    async unlink(userId) {
      await pool.execute("UPDATE devices SET owner_id = NULL, activated_at = NULL WHERE owner_id = ?", [userId]);
    },

    async verifyKey(deviceId, key) {
      const [[row]] = await pool.execute("SELECT key_hash FROM devices WHERE device_id = ?", [deviceId]);
      return Boolean(row) && matchesHash(key, row.key_hash);
    },

    async ownerOf(deviceId) {
      const [[row]] = await pool.execute("SELECT owner_id FROM devices WHERE device_id = ?", [deviceId]);
      return row?.owner_id ?? null;
    },

    // --- For the setup scripts, not for the web API ---

    /** Adds a belt, or replaces its key. The key is shown once and only its hash is kept. */
    async issueKey(deviceId) {
      const key = randomToken();
      await pool.execute(
        "INSERT INTO devices (device_id, key_hash) VALUES (?, ?) ON DUPLICATE KEY UPDATE key_hash = VALUES(key_hash)",
        [deviceId, hashSecret(key)],
      );
      return key;
    },

    async issuePairingCode(deviceId) {
      const code = randomPairingCode();
      const [result] = await pool.execute(
        "UPDATE devices SET pairing_code_hash = ?, pairing_expires_at = UTC_TIMESTAMP() + INTERVAL ? DAY WHERE device_id = ?",
        [hashSecret(code), CODE_DAYS, deviceId],
      );
      if (result.affectedRows === 0) throw new Error(`Unknown belt: ${deviceId}`);
      return { code, days: CODE_DAYS };
    },
  };
}
