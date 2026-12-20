const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { createSessionStore } = require("../util/sessionStore");
const { dbReachable } = require("./helpers");

test("production session store encrypts sessions at rest and reads them back", async (t) => {
  if (!(await dbReachable())) return t.skip("MongoDB isn't reachable");
  const base = process.env.TEST_DB_URL || "mongodb://127.0.0.1:27017";
  await mongoose.connect(`${base}/wl_test_sessions`);
  const store = createSessionStore({ client: mongoose.connection.getClient(), secret: "s".repeat(48) });
  const call = (fn, ...a) => new Promise((res, rej) => fn.call(store, ...a, (e, v) => (e ? rej(e) : res(v))));

  await call(store.set, "sid1", { cookie: { maxAge: 60000 }, csrfSecret: "very-secret-value", passport: { user: "u1" } });
  const raw = await mongoose.connection.db.collection("sessions").findOne({ _id: "sid1" });
  assert.ok(!JSON.stringify(raw).includes("very-secret-value"), "session data must not be readable in the database");

  const back = await call(store.get, "sid1");
  assert.equal(back.csrfSecret, "very-secret-value");
  assert.equal(back.passport.user, "u1");

  await mongoose.connection.dropDatabase();
  await store.close();
  await mongoose.disconnect();
});
