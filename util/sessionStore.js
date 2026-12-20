const { MongoStore, createWebCryptoAdapter } = require("connect-mongo");

/** MongoDB-backed sessions, encrypted at rest (AES-GCM) with the app's SECRET. */
function createSessionStore({ client, secret }) {
  const store = MongoStore.create({
    client,
    cryptoAdapter: createWebCryptoAdapter({ secret }),
    touchAfter: 24 * 3600, // don't rewrite an unchanged session more than once a day
  });
  store.on("error", (err) => console.error("Session store error:", err.message));
  return store;
}

module.exports = { createSessionStore };
