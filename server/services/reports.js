import { transaction } from "../config/db.js";
import { ApiError, notFound } from "../middleware/errors.js";

const PAGE_SIZE = 10;
const MAX_COMPARED = 10;

const parse = (value) => (typeof value === "string" ? JSON.parse(value) : value); // MariaDB returns JSON as text

function toReport(row) {
  return {
    id: row.id,
    sessionId: row.session_id,
    deviceId: row.device_id,
    source: row.source,
    startedAt: row.started_at.toISOString(),
    durationMs: row.duration_ms,
    partial: Boolean(row.is_partial),
    reason: row.end_reason,
    coveragePercent: row.coverage_percent,
    avgBpm: row.avg_bpm,
    minBpm: row.min_bpm,
    maxBpm: row.max_bpm,
    sampleRateHz: row.sample_rate_hz,
    algorithmVersion: row.algorithm_version,
    gaps: parse(row.gaps),
  };
}

const isId = (value) => Number.isInteger(value) && value > 0;

/** Reads an id from a URL. Anything that is not an id is simply not found. */
function urlId(value) {
  if (!/^\d{1,9}$/.test(value)) throw notFound();
  return Number(value);
}

export function createReports(pool) {
  return {
    /** Saves a recording once. A repeat returns the id of the first save. */
    async save({ userId, summary, trace }) {
      try {
        return await transaction(pool, async (db) => {
          const [result] = await db.execute(
            `INSERT INTO reports (session_id, user_id, device_id, source, started_at, duration_ms, is_partial, end_reason,
               coverage_percent, avg_bpm, min_bpm, max_bpm, sample_rate_hz, algorithm_version, gaps)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              summary.sessionId, userId, summary.deviceId, summary.source, new Date(summary.startedAt),
              Math.round(summary.durationMs), summary.partial, summary.reason, summary.coveragePercent,
              summary.avgBpm, summary.minBpm, summary.maxBpm, summary.sampleRateHz, summary.algorithmVersion,
              JSON.stringify(summary.gaps),
            ],
          );
          for (const [index, chunk] of trace.entries()) {
            await db.execute(
              "INSERT INTO report_chunks (report_id, chunk_index, start_ms, samples) VALUES (?, ?, ?, ?)",
              [result.insertId, index, Math.round(chunk.startMs), JSON.stringify(chunk.samples)],
            );
          }
          return result.insertId;
        });
      } catch (error) {
        if (error.code !== "ER_DUP_ENTRY") throw error;
        const id = await this.idForSession(userId, summary.sessionId);
        if (!id) throw error;
        return id;
      }
    },

    async idForSession(userId, sessionId) {
      const [[row]] = await pool.execute("SELECT id FROM reports WHERE session_id = ? AND user_id = ?", [sessionId, userId]);
      return row?.id ?? null;
    },

    async list(userId, { sort, page }) {
      const [[{ total }]] = await pool.execute("SELECT COUNT(*) AS total FROM reports WHERE user_id = ?", [userId]);
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const current = Math.min(pages, /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1);
      const direction = sort === "newest" ? "DESC" : "ASC";
      const [rows] = await pool.query(
        `SELECT * FROM reports WHERE user_id = ? ORDER BY started_at ${direction}, id ${direction} LIMIT ? OFFSET ?`,
        [userId, PAGE_SIZE, (current - 1) * PAGE_SIZE],
      );
      return { items: rows.map(toReport), total, page: current, pages };
    },

    async get(userId, idText) {
      const id = urlId(idText);
      const [[row]] = await pool.execute("SELECT * FROM reports WHERE id = ? AND user_id = ?", [id, userId]);
      if (!row) throw notFound();
      const [chunks] = await pool.execute("SELECT start_ms, samples FROM report_chunks WHERE report_id = ? ORDER BY chunk_index", [id]);
      return { ...toReport(row), trace: chunks.map((c) => ({ startMs: c.start_ms, samples: parse(c.samples) })) };
    },

    async remove(userId, idText) {
      const [result] = await pool.execute("DELETE FROM reports WHERE id = ? AND user_id = ?", [urlId(idText), userId]);
      if (result.affectedRows === 0) throw notFound();
    },

    // --- Comparisons ---

    async compare(userId, { reportIds, title }) {
      const valid = Array.isArray(reportIds) && reportIds.every(isId) && new Set(reportIds).size === reportIds.length;
      if (!valid || reportIds.length < 2 || reportIds.length > MAX_COMPARED) {
        throw new ApiError(400, "INVALID_SELECTION", `Select 2 to ${MAX_COMPARED} different reports.`);
      }
      const [rows] = await pool.query("SELECT * FROM reports WHERE user_id = ? AND id IN (?) ORDER BY started_at, id", [userId, reportIds]);
      if (rows.length !== reportIds.length) throw notFound();
      const snapshot = rows.map((row) => {
        const { gaps, sessionId, ...values } = toReport(row);
        return { ...values, gapCount: gaps.length };
      });
      const name = (typeof title === "string" && title.trim().slice(0, 150)) || `Comparison of ${rows.length} recordings`;
      const [result] = await pool.execute(
        "INSERT INTO comparison_reports (user_id, title, snapshot) VALUES (?, ?, ?)",
        [userId, name, JSON.stringify(snapshot)],
      );
      return result.insertId;
    },

    async listComparisons(userId) {
      const [rows] = await pool.execute("SELECT * FROM comparison_reports WHERE user_id = ? ORDER BY created_at DESC, id DESC", [userId]);
      return rows.map(toComparison).map(({ reports, ...item }) => ({ ...item, count: reports.length }));
    },

    async getComparison(userId, idText) {
      const [[row]] = await pool.execute("SELECT * FROM comparison_reports WHERE id = ? AND user_id = ?", [urlId(idText), userId]);
      if (!row) throw notFound();
      return toComparison(row);
    },

    async removeComparison(userId, idText) {
      const [result] = await pool.execute("DELETE FROM comparison_reports WHERE id = ? AND user_id = ?", [urlId(idText), userId]);
      if (result.affectedRows === 0) throw notFound();
    },
  };
}

function toComparison(row) {
  return { id: row.id, title: row.title, createdAt: row.created_at.toISOString(), reports: parse(row.snapshot) };
}
