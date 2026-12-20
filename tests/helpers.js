const mongoose = require("mongoose");
const { createApp } = require("../app");

const BASE_URL = process.env.TEST_DB_URL || "mongodb://127.0.0.1:27017";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);
const HIGH = { global: { windowMs: 60000, limit: 100000 }, login: { windowMs: 60000, limit: 100000 }, signup: { windowMs: 60000, limit: 100000 }, write: { windowMs: 60000, limit: 100000 }, assistant: { windowMs: 60000, limit: 100000 } };

function fakeServices(overrides = {}) {
  const destroyed = [];
  return {
    destroyed,
    images: {
      enabled: true,
      upload: async () => ({ url: "https://res.cloudinary.com/demo/image/upload/v1/wanderlust/test.png", filename: "wanderlust/test" }),
      destroy: async (img) => destroyed.push(img),
    },
    geocoder: { enabled: false, forward: async () => ({ type: "Point", coordinates: [75.78, 26.91] }) },
    assistant: { enabled: false },
    ...overrides,
  };
}

/** Starts the real app on a random port against a throwaway database. */
async function boot(name, { services = fakeServices(), limits = HIGH } = {}) {
  await mongoose.connect(`${BASE_URL}/${name}`, { serverSelectionTimeoutMS: 2500 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const app = createApp({ services, secret: "t".repeat(48), mapToken: "pk.test", limits });
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, services,
    client: () => new Client(base),
    async close() {
      await new Promise((r) => server.close(r));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    },
  };
}

class Client {
  constructor(base) { this.base = base; this.cookies = new Map(); }

  async request(path, { method = "GET", headers = {}, body } = {}) {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(this.base + path, { method, body, redirect: "manual", headers: { ...(cookie ? { cookie } : {}), ...headers } });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(";");
      const i = pair.indexOf("=");
      if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(sc)) this.cookies.delete(pair.slice(0, i));
      else this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, location: res.headers.get("location") };
  }
  get(path, opts) { return this.request(path, opts); }
  postForm(path, fields, headers) { return this.request(path, { method: "POST", body: new URLSearchParams(fields), headers }); }
  postJson(path, obj, headers) { return this.request(path, { method: "POST", body: JSON.stringify(obj), headers: { "content-type": "application/json", ...headers } }); }

  /** GET a page, follow one redirect, return the final page (where flash messages appear). */
  async follow(res) { return res.location ? this.get(res.location) : res; }

  async token(path) {
    const page = await this.get(path);
    const m = /name="_csrf" value="([0-9a-f]{128})"/.exec(page.text) || /_csrf=([0-9a-f]{128})/.exec(page.text);
    if (!m) throw new Error(`no CSRF token on ${path} (status ${page.status})`);
    return m[1];
  }

  async signup(username, email = `${username}@example.com`, password = "correct-horse-9") {
    const _csrf = await this.token("/signup");
    return this.postForm("/signup", { _csrf, username, email, password });
  }

  async createListing(fields = {}, { file = PNG, type = "image/png", name = "photo.png", extra = {} } = {}) {
    const _csrf = await this.token("/listings/new");
    const f = { title: "Sunlit loft near the old town", description: "A bright loft with a balcony and a view of the old town.", category: "Rooms", price: "2500", location: "Jaipur", country: "India", ...fields };
    const form = new FormData();
    for (const [k, v] of Object.entries(f)) form.append(`listing[${k}]`, v);
    for (const [k, v] of Object.entries(extra)) form.append(k, v);
    if (file) form.append("image", new Blob([file], { type }), name);
    return this.request(`/listings?_csrf=${_csrf}`, { method: "POST", body: form });
  }
}

const idFrom = (location) => /\/listings\/([0-9a-f]{24})/.exec(location || "")?.[1];

async function dbReachable() {
  try {
    await mongoose.connect(`${BASE_URL}/wanderlust_probe`, { serverSelectionTimeoutMS: 1500 });
    await mongoose.disconnect();
    return true;
  } catch { return false; }
}

module.exports = { boot, fakeServices, Client, idFrom, dbReachable, PNG, HIGH };
