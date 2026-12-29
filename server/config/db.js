import { readdir, readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

const MIGRATIONS = new URL("../db/migrations/", import.meta.url);

export function createPool(settings) {
  return mysql.createPool({
    ...settings,
    connectionLimit: 10,
    timezone: "Z", // dates are stored and read as UTC
    charset: "utf8mb4",
  });
}

export async function createDatabase({ database, ...server }) {
  const connection = await mysql.createConnection(server);
  await connection.query("CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4", [database]);
  await connection.end();
}

/** Applies each new file in db/migrations once, in name order. */
export async function migrate(settings) {
  const connection = await mysql.createConnection({ ...settings, multipleStatements: true });
  try {
    await connection.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    );
    const [rows] = await connection.query("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));
    const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of files) {
      if (applied.has(name)) continue;
      await connection.query(await readFile(new URL(name, MIGRATIONS), "utf8"));
      await connection.query("INSERT INTO schema_migrations (name) VALUES (?)", [name]);
    }
  } finally {
    await connection.end();
  }
}

export async function transaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
