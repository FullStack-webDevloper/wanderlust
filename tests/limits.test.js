const test = require("node:test");
const assert = require("node:assert/strict");
const { boot, fakeServices, dbReachable, HIGH } = require("./helpers");

let t, skip = false;
const tiny = { ...HIGH, login: { windowMs: 60000, limit: 3 }, assistant: { windowMs: 60000, limit: 6 } };
const fakeAssistant = () => ({
  enabled: true,
  reply: async ({ history, message, listings }) => `echo:${message}|history:${history.length}|stays:${listings.length}`,
});

test.before(async () => {
  skip = !(await dbReachable()) && "MongoDB isn't reachable (set TEST_DB_URL or start mongod)";
  if (!skip) t = await boot("wl_test_limits", { services: fakeServices({ assistant: fakeAssistant() }), limits: tiny });
});
test.after(async () => { if (t) await t.close(); });
const it = (name, fn) => test(name, async (c) => { if (skip) return c.skip(skip); await fn(c); });

it("repeated failed logins are rate limited", async () => {
  const c = t.client();
  const attempt = async () => c.postForm("/login", { _csrf: await c.token("/login"), username: "nobody", password: "wrong-password" });
  for (let i = 0; i < 3; i++) assert.equal((await attempt()).status, 302);
  const blocked = await attempt();
  assert.equal(blocked.status, 429);
  assert.match(blocked.text, /Too many login attempts/);
  assert.ok(blocked.headers.get("ratelimit"), "standard rate-limit headers are sent");
});

it("assistant: JSON only, validated, per-visitor history, rate limited", async () => {
  const a = t.client(), b = t.client();
  assert.match((await a.get("/listings")).text, /id="assistant"/);

  const first = await a.postJson("/assistant/message", { message: "beach stays" });
  assert.equal(first.status, 200);
  assert.match(JSON.parse(first.text).reply, /history:0/);
  const second = await a.postJson("/assistant/message", { message: "cheaper ones" });
  assert.match(JSON.parse(second.text).reply, /history:2/);

  // another visitor never sees a's conversation (the old code shared one global history)
  const other = await b.postJson("/assistant/message", { message: "hello" });
  assert.match(JSON.parse(other.text).reply, /history:0/);

  assert.equal((await b.postJson("/assistant/message", { message: "" })).status, 400);
  assert.equal((await b.postJson("/assistant/message", { message: "x".repeat(501) })).status, 400);
  assert.equal((await b.postJson("/assistant/message", { message: { $ne: 1 } })).status, 400);
  assert.equal((await b.postJson("/assistant/message", { message: "hi" }, { origin: "https://evil.example" })).status, 403);

  // not JSON -> falls under CSRF protection
  assert.equal((await b.postForm("/assistant/message", { message: "hi" })).status, 403);

  const limited = await a.postJson("/assistant/message", { message: "one more" });
  assert.equal(limited.status, 429);
  assert.match(JSON.parse(limited.text).reply, /quickly/);
});
