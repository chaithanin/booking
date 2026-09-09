#!/usr/bin/env node
// Smoke test หลัง start เซิร์ฟเวอร์ (ใช้ใน CI และตรวจ production หลัง deploy)
// ใช้: node scripts/smoke-test.mjs --url http://localhost:3000 [--user admin --password xxx]
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const base = opt("url", process.env.SMOKE_URL || "http://localhost:3000").replace(/\/$/, "");
const user = opt("user", process.env.SMOKE_USER || "");
const password = opt("password", process.env.SMOKE_PASSWORD || "");

let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};
const get = async (path, headers = {}) => {
  const res = await fetch(base + path, { headers });
  let body = null;
  try { body = await res.json(); } catch { /* not json */ }
  return { res, body };
};

const health = await get("/api/health");
check("GET /api/health", health.res.ok && health.body?.status === "ok" && health.body?.db === "ok", JSON.stringify(health.body));

const rooms = await get("/api/rooms");
const list = Array.isArray(rooms.body) ? rooms.body : rooms.body?.data ?? [];
check("GET /api/rooms", rooms.res.ok && Array.isArray(list), `${list.length} rooms`);
if (list.length) {
  const r = list[0];
  check("room shape", ["Project", "Room", "Status", "PriceTC", "PriceFQ", "PriceTQ"].every((k) => k in r), Object.keys(r).slice(0, 8).join(","));
}

const html = await fetch(base + "/");
const text = await html.text();
check("GET / serves SPA", html.ok && /<div id="root">/.test(text));

const badLogin = await fetch(base + "/api/auth/login", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "nobody", password: "wrong" }),
});
check("login rejects wrong password", badLogin.status === 401 || badLogin.status === 400, `status ${badLogin.status}`);

if (user && password) {
  const login = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: user, password }),
  });
  const lb = await login.json().catch(() => ({}));
  check("login as " + user, login.ok && !!lb.token);
  if (lb.token) {
    const logs = await get("/api/rooms/logs", { Authorization: `Bearer ${lb.token}` });
    check("GET /api/rooms/logs (auth)", logs.res.ok);
  }
}

const noAuth = await get("/api/rooms/logs");
check("protected route requires auth", noAuth.res.status === 401);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll smoke checks passed");
process.exit(failed ? 1 : 0);
