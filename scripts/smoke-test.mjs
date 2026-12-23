#!/usr/bin/env node
// Smoke test หลัง start เซิร์ฟเวอร์ (ใช้ใน CI และตรวจ production หลัง deploy)
// ใช้: node scripts/smoke-test.mjs --url http://localhost:3000 [--user admin --password xxx] [--no-rate-limit-test]
// หมายเหตุ: การทดสอบ rate limit ยิง login ผิด ~10 ครั้งจาก IP ของเครื่องที่รัน — ใช้ --no-rate-limit-test เมื่อรันกับ production แล้วยังต้องล็อกอินจาก IP เดิมทันที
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

// ต้องล็อกอินก่อนถึงจะเห็นข้อมูลใดๆ: ผู้ไม่ได้ล็อกอินต้องได้ 401 และไม่มีข้อมูลธุรกิจในคำตอบ
for (const path of ["/api/rooms", "/api/projects", "/api/floor-plans?project=none", "/api/room-details/none"]) {
  const r = await get(path);
  check(`anonymous GET ${path.split("?")[0]} requires login (401)`, r.res.status === 401 && !r.body?.data, `status ${r.res.status}`);
}

const queue = await get("/api/queue");
check("GET /api/queue requires queue key or login", queue.res.status === 401, `status ${queue.res.status}`);

const html = await fetch(base + "/");
const text = await html.text();
check("GET / serves SPA", html.ok && /<div id="root">/.test(text));

const badLogin = await fetch(base + "/api/auth/login", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "nobody", password: "wrong" }),
});
check("login rejects wrong password", badLogin.status === 401 || badLogin.status === 400, `status ${badLogin.status}`);

// rate limit: เดารหัสบัญชีเดียวซ้ำ ๆ ต้องโดน 429 ภายในไม่เกิน 25 ครั้ง (ค่าเริ่มต้น 10 ครั้ง/บัญชี)
if (!args.includes("--no-rate-limit-test")) {
  let limited = false;
  for (let i = 0; i < 25 && !limited; i++) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "smoke-rate-limit-probe", password: "wrong" }),
    });
    if (r.status === 429) limited = true;
  }
  check("login rate limit answers 429 after repeated failures", limited);
}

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
    const auth = { Authorization: `Bearer ${lb.token}` };
    const full = await get("/api/rooms", auth);
    const fullList = full.body?.data ?? [];
    check("logged-in /api/rooms returns customer fields", full.res.ok && fullList.length > 0 && "Customer" in fullList[0]);
    if (fullList.length) {
      const r = fullList[0];
      check("room shape", ["Project", "Room", "Status", "PriceTC", "PriceFQ", "PriceTQ"].every((k) => k in r), Object.keys(r).slice(0, 8).join(","));
    }
    // ETag: ขอซ้ำด้วย If-None-Match ต้องได้ 304
    const etag = full.res.headers.get("etag");
    check("GET /api/rooms sends ETag", !!etag, etag || "none");
    if (etag) {
      const again = await fetch(base + "/api/rooms", { headers: { ...auth, "If-None-Match": etag } });
      check("GET /api/rooms honours If-None-Match (304)", again.status === 304, `status ${again.status}`);
    }
    const pub = await get("/api/projects", auth);
    check("GET /api/projects (logged in)", pub.res.ok && Array.isArray(pub.body?.data), `${pub.body?.data?.length ?? 0} projects`);
    const plans = await get("/api/floor-plans?project=" + encodeURIComponent(pub.body?.data?.[0]?.name ?? "none"), auth);
    check("GET /api/floor-plans (logged in)", plans.res.ok && "plans" in (plans.body?.data ?? {}));
    const q = await get("/api/queue", { Authorization: `Bearer ${lb.token}` });
    check("GET /api/queue (auth)", q.res.ok);
    const wh = await get("/api/admin/webhooks/status", { Authorization: `Bearer ${lb.token}` });
    check("GET /api/admin/webhooks/status (admin)", wh.res.ok && typeof wh.body?.enabled === "boolean", `enabled=${wh.body?.enabled}`);
    const pm = await get("/api/admin/projects", { Authorization: `Bearer ${lb.token}` });
    check("GET /api/admin/projects (project management)", pm.res.ok && Array.isArray(pm.body?.data) && pm.body.data.every((p) => p.name && p.code && p.units), `${pm.body?.data?.length ?? 0} projects`);
  }
}

const integ = await get("/api/integration/v1/health");
check("GET /api/integration/v1/health", integ.res.ok && integ.body?.version === "v1");
const integNoKey = await get("/api/integration/v1/units");
check("Integration API requires API key (401)", integNoKey.res.status === 401);

const noAuth = await get("/api/rooms/logs");
check("protected route requires auth", noAuth.res.status === 401);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll smoke checks passed");
process.exit(failed ? 1 : 0);
