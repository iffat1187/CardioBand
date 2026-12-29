// Uses a real MySQL database named <DB_NAME>_test, which it empties first.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createCardioBandServer } from "../app.js";
import { createDatabase, createPool, migrate } from "../config/db.js";
import { config } from "../config/env.js";

const db = { ...config.db, database: `${config.db.database}_test` };
let pool;
let app;
let base;
const emails = [];

before(async () => {
  try {
    await createDatabase(db);
  } catch (error) {
    throw new Error(`These tests need MySQL. Check server/.env. (${error.code ?? error.message})`);
  }
  const cleaner = createPool(db);
  await cleaner.query("DROP DATABASE ??", [db.database]);
  await cleaner.end();
  await createDatabase(db);
  await migrate(db);
  await migrate(db); // a second run changes nothing
  pool = createPool(db);
  app = createCardioBandServer({
    pool,
    jwtSecret: "test-secret-that-is-at-least-32-characters",
    sendResetEmail: async (to, token) => emails.push({ to, token }),
    rateLimits: false,
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  base = `http://127.0.0.1:${app.server.address().port}/api`;
});

after(async () => {
  app?.hub.close();
  app?.server.close();
  await pool?.end();
});

async function call(method, path, { token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

const person = (username) => ({
  username, email: `${username}@example.com`, phone: "+880 1700-000000",
  password: "correct horse", confirmPassword: "correct horse",
});

async function signUp(username) {
  const { status, body } = await call("POST", "/auth/register", { body: person(username) });
  assert.equal(status, 201);
  return { token: body.token, id: body.user.id };
}

async function newBelt(deviceId) {
  await app.devices.issueKey(deviceId);
  return (await app.devices.issuePairingCode(deviceId)).code;
}

const saveRecording = (user, minute, extra) =>
  app.reports.save({
    userId: user.id,
    trace: [{ startMs: 0, samples: [2048, 2049] }, { startMs: 5000, samples: [2050] }],
    summary: {
      sessionId: randomUUID(), deviceId: "CB-10001", source: "simulated",
      startedAt: new Date(Date.UTC(2026, 11, 1, 10, minute, 0, 123)).toISOString(),
      durationMs: 30000, partial: false, reason: null, coveragePercent: 80,
      avgBpm: 60 + minute, minBpm: 60, maxBpm: 80, sampleRateHz: 250, algorithmVersion: "qrs-1",
      gaps: [{ reason: "contact", startMs: 1000, endMs: 7000 }], ...extra,
    },
  });

test("T01: register, reject duplicates and mismatches, log in", async () => {
  const user = await signUp("asha");
  const [[row]] = await pool.query("SELECT password_hash FROM users WHERE id = ?", [user.id]);
  assert.match(row.password_hash, /^\$2b\$12\$/);

  const sameName = await call("POST", "/auth/register", { body: { ...person("asha"), email: "new@example.com" } });
  assert.deepEqual([sameName.status, Object.keys(sameName.body.error.fields)], [409, ["username"]]);
  const sameEmail = await call("POST", "/auth/register", { body: { ...person("asha2"), email: "ASHA@example.com" } });
  assert.deepEqual([sameEmail.status, Object.keys(sameEmail.body.error.fields)], [409, ["email"]]);
  const invalid = await call("POST", "/auth/register", {
    body: { username: "a", email: "x", phone: "y", password: "short", confirmPassword: "other" },
  });
  assert.deepEqual(Object.keys(invalid.body.error.fields).sort(), ["confirmPassword", "email", "password", "phone", "username"]);

  const login = await call("POST", "/auth/login", { body: { username: "asha", password: "correct horse" } });
  assert.deepEqual([login.status, login.body.device], [200, null]);
  for (const body of [{ username: "asha", password: "wrong" }, { username: "nobody", password: "wrong" }, {}, { username: { a: 1 }, password: 5 }]) {
    const refused = await call("POST", "/auth/login", { body });
    assert.deepEqual([refused.status, refused.body.error.code], [401, "LOGIN_FAILED"]);
  }
  assert.equal((await call("GET", "/reports")).status, 401);
  assert.equal((await call("GET", "/reports", { token: `${login.body.token}x` })).status, 401);
});

test("T02: a reset link works once, expires and ends earlier logins", async () => {
  const user = await signUp("bina");
  const known = await call("POST", "/auth/forgot-password", { body: { email: "bina@example.com" } });
  const unknown = await call("POST", "/auth/forgot-password", { body: { email: "nobody@example.com" } });
  assert.deepEqual(known, unknown);
  await call("POST", "/auth/forgot-password", { body: { email: "bina@example.com" } });
  for (let i = 0; emails.length < 2 && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(emails.map((e) => e.to), ["bina@example.com", "bina@example.com"]);

  const next = { password: "a new password", confirmPassword: "a new password" };
  const reset = (token) => call("POST", "/auth/reset-password", { body: { token, ...next } });
  assert.equal((await reset("made-up")).status, 400);
  assert.equal((await reset(emails[0].token)).status, 200);
  assert.equal((await reset(emails[0].token)).status, 400);
  assert.equal((await reset(emails[1].token)).status, 400); // the other open link
  assert.equal((await call("GET", "/reports", { token: user.token })).status, 401);
  assert.equal((await call("POST", "/auth/login", { body: { username: "bina", password: "correct horse" } })).status, 401);
  assert.equal((await call("POST", "/auth/login", { body: { username: "bina", password: next.password } })).status, 200);

  await call("POST", "/auth/forgot-password", { body: { email: "bina@example.com" } });
  for (let i = 0; emails.length < 3 && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 10));
  await pool.query("UPDATE password_resets SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE used_at IS NULL");
  assert.equal((await reset(emails[2].token)).status, 400);
});

test("T03: two users race for one belt, then it is replaced", async () => {
  const [a, b] = [await signUp("chad"), await signUp("dina")];
  const code = await newBelt("CB-20001");
  const pair = (user, deviceId, pairingCode) =>
    call("POST", "/devices/activate", { token: user.token, body: { deviceId, pairingCode } });

  assert.equal((await pair(a, "20001", code)).body.error.code, "INVALID_DEVICE_ID");
  assert.equal((await pair(a, "CB-20001", "WRONGONE")).body.error.code, "PAIRING_REFUSED");
  const results = await Promise.all([pair(a, "CB-20001", code), pair(b, "CB-20001", code)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  const [winner, loser] = results[0].status === 201 ? [a, b] : [b, a];
  assert.equal((await call("GET", "/devices/me", { token: winner.token })).body.device.deviceId, "CB-20001");
  assert.equal((await call("GET", "/devices/me", { token: loser.token })).body.device, null);

  const second = await newBelt("CB-20002");
  assert.equal((await pair(winner, "CB-20002", second)).body.error.code, "BELT_ALREADY_LINKED");
  const reportId = await saveRecording(winner, 1);
  assert.equal((await call("DELETE", "/devices/me", { token: winner.token })).status, 204);
  assert.equal((await pair(winner, "CB-20001", code)).status, 400); // the old code is used up
  assert.equal((await pair(winner, "CB-20002", ` ${second.toLowerCase().slice(0, 4)}-${second.slice(4)}`)).status, 201);
  assert.equal((await call("GET", `/reports/${reportId}`, { token: winner.token })).status, 200);

  const late = await newBelt("CB-20003");
  await pool.query("UPDATE devices SET pairing_expires_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE device_id = 'CB-20003'");
  assert.equal((await pair(loser, "CB-20003", late)).status, 400);
});

test("T04: a user cannot reach another user's reports or comparisons", async () => {
  const [a, b] = [await signUp("esha"), await signUp("farid")];
  const mine = [await saveRecording(a, 1), await saveRecording(a, 2)];
  const theirs = await saveRecording(b, 3);
  const created = await call("POST", "/comparisons", { token: a.token, body: { reportIds: mine } });
  assert.equal(created.status, 201);
  for (const [method, path, body] of [
    ["GET", `/reports/${mine[0]}`],
    ["DELETE", `/reports/${mine[0]}`],
    ["GET", `/comparisons/${created.body.id}`],
    ["DELETE", `/comparisons/${created.body.id}`],
    ["POST", "/comparisons", { reportIds: [theirs, mine[0]] }],
  ]) {
    assert.equal((await call(method, path, { token: b.token, body })).status, 404, `${method} ${path}`);
  }
  assert.equal((await call("GET", "/reports", { token: b.token })).body.total, 1);
  assert.equal((await call("GET", "/comparisons", { token: b.token })).body.items.length, 0);
  assert.equal((await call("GET", `/reports/${mine[0]}`, { token: a.token })).status, 200);
});

test("T07: saving one session twice gives one report", async () => {
  const user = await signUp("gita");
  const sessionId = randomUUID();
  const ids = await Promise.all([saveRecording(user, 1, { sessionId }), saveRecording(user, 1, { sessionId })]);
  assert.equal(ids[0], ids[1]);
  const [[{ chunks }]] = await pool.query("SELECT COUNT(*) AS chunks FROM report_chunks WHERE report_id = ?", [ids[0]]);
  assert.equal(chunks, 2);
  assert.deepEqual((await call("POST", "/reports", { token: user.token, body: { sessionId } })).body, { reportId: ids[0] });
  assert.equal((await call("POST", "/reports", { token: user.token, body: { sessionId: randomUUID() } })).status, 404);
});

test("a report comes back exactly as it was saved", async () => {
  const user = await signUp("hana");
  const id = await saveRecording(user, 5, { avgBpm: null, minBpm: null, maxBpm: null, partial: true, reason: "device_disconnected", coveragePercent: 76.4705882352941 });
  const { body } = await call("GET", `/reports/${id}`, { token: user.token });
  assert.equal(body.startedAt, "2026-12-01T10:05:00.123Z");
  assert.deepEqual([body.avgBpm, body.partial, body.reason, body.coveragePercent], [null, true, "device_disconnected", 76.4705882352941]);
  assert.deepEqual(body.gaps, [{ reason: "contact", startMs: 1000, endMs: 7000 }]);
  assert.deepEqual(body.trace, [{ startMs: 0, samples: [2048, 2049] }, { startMs: 5000, samples: [2050] }]);
});

test("T10: sort, page, delete, and a comparison that outlives its source", async () => {
  const user = await signUp("iris");
  const ids = [];
  for (let minute = 0; minute < 12; minute++) ids.push(await saveRecording(user, minute));
  const list = async (query) => (await call("GET", `/reports${query}`, { token: user.token })).body;
  const first = await list("");
  assert.deepEqual([first.total, first.pages, first.items.map((r) => r.id)], [12, 2, ids.slice(0, 10)]);
  assert.deepEqual((await list("?page=2")).items.map((r) => r.id), ids.slice(10));
  assert.deepEqual((await list("?sort=newest")).items.map((r) => r.id), ids.toReversed().slice(0, 10));
  assert.equal((await list("?page=99")).page, 2);
  assert.equal((await list("?page=-1&sort=x'")).page, 1);

  const compare = (reportIds) => call("POST", "/comparisons", { token: user.token, body: { reportIds, title: "Week 1" } });
  for (const bad of [[ids[0]], [ids[0], ids[0]], "1,2", [ids[0], "x"], undefined]) assert.equal((await compare(bad)).status, 400);
  const { id } = (await compare([ids[3], ids[1]])).body;
  const before = (await call("GET", `/comparisons/${id}`, { token: user.token })).body;
  assert.deepEqual([before.title, before.reports.map((r) => r.id)], ["Week 1", [ids[1], ids[3]]]); // oldest first

  assert.equal((await call("DELETE", `/reports/${ids[1]}`, { token: user.token })).status, 204);
  assert.equal((await call("GET", `/reports/${ids[1]}`, { token: user.token })).status, 404);
  assert.deepEqual((await call("GET", `/comparisons/${id}`, { token: user.token })).body, before);
  assert.equal((await call("DELETE", `/comparisons/${id}`, { token: user.token })).status, 204);
  assert.equal((await call("GET", `/comparisons/${id}`, { token: user.token })).status, 404);
});

test("errors are structured and give nothing away", async () => {
  const user = await signUp("jaya");
  const missing = await call("GET", "/nothing", { token: user.token });
  assert.deepEqual([missing.status, missing.body.error.code], [404, "NOT_FOUND"]);
  assert.ok(missing.body.error.requestId);
  assert.equal((await call("GET", "/reports/1%20OR%201=1", { token: user.token })).status, 404);
  const broken = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
  assert.deepEqual([broken.status, (await broken.json()).error.code], [400, "BAD_REQUEST"]);
});

test("repeated login attempts are limited", async () => {
  const limited = createCardioBandServer({ pool, jwtSecret: "x".repeat(32), sendResetEmail: async () => {} });
  limited.server.listen(0, "127.0.0.1");
  await once(limited.server, "listening");
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const response = await fetch(`http://127.0.0.1:${limited.server.address().port}/api/auth/login`, { method: "POST" });
    statuses.push(response.status);
    await response.text();
  }
  limited.hub.close();
  limited.server.close();
  assert.deepEqual([statuses[9], statuses[10]], [401, 429]);
});
