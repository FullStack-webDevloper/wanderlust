const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { boot, fakeServices, idFrom, dbReachable, PNG } = require("./helpers");
const Listing = require("../models/listing");
const Review = require("../models/review");
const User = require("../models/user");

let t, skip = false;
test.before(async () => {
  skip = !(await dbReachable()) && "MongoDB isn't reachable (set TEST_DB_URL or start mongod)";
  if (!skip) t = await boot("wl_test_app");
});
test.after(async () => { if (t) await t.close(); });
const it = (name, fn) => test(name, async (c) => { if (skip) return c.skip(skip); await fn(c); });

it("sends hardened security headers", async () => {
  const res = await t.client().get("/listings");
  const csp = res.headers.get("content-security-policy");
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(res.headers.get("x-powered-by"), null);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(res.text), "no inline scripts anywhere");
  assert.ok(!/ on[a-z]+="/i.test(res.text), "no inline event handlers");
});

it("anonymous visitors do not get a session cookie", async () => {
  const res = await t.client().get("/listings");
  assert.equal(res.headers.getSetCookie().length, 0);
});

it("home redirects to /listings and health check responds", async () => {
  assert.equal((await t.client().get("/")).location, "/listings");
  assert.equal((await t.client().get("/healthz")).status, 200);
  assert.equal((await t.client().get("/privacy")).status, 200);
  assert.equal((await t.client().get("/terms")).status, 200);
});

it("rejects forms without a CSRF token", async () => {
  const c = t.client();
  assert.equal((await c.postForm("/login", { username: "a", password: "b" })).status, 403);
  assert.equal((await c.postForm("/signup", { username: "abc", email: "a@b.co", password: "12345678" })).status, 403);
  assert.equal((await c.postForm("/logout", {})).status, 403);
});

it("rejects a forged token and cross-origin writes", async () => {
  const c = t.client();
  await c.token("/login");
  const res = await c.postForm("/login", { _csrf: "0".repeat(128), username: "a", password: "b" });
  assert.equal(res.status, 403);
  const real = await c.token("/login");
  const cross = await c.postForm("/login", { _csrf: real, username: "a", password: "b" }, { origin: "https://evil.example" });
  assert.equal(cross.status, 403);
});

it("signup validates input and never stores a short password", async () => {
  const c = t.client();
  const bad = await c.postForm("/signup", { _csrf: await c.token("/signup"), username: "ok_user", email: "ok@example.com", password: "short" });
  assert.equal(bad.status, 302);
  assert.equal(bad.location, "/signup");
  assert.match((await c.follow(bad)).text, /at least 8 characters/);
  assert.equal(await User.countDocuments({ username: "ok_user" }), 0);
});

it("signup works, logs in, and blocks duplicate usernames and emails", async () => {
  const a = t.client();
  const ok = await a.signup("alice", "alice@example.com");
  assert.equal(ok.location, "/listings");
  assert.match((await a.get("/listings")).text, /Log out/);

  const dupName = await t.client().signup("alice", "other@example.com");
  assert.match((await t.client().follow(dupName)).text ?? "", /./); // redirect target renders
  assert.equal(await User.countDocuments({ username: "alice" }), 1);

  const b = t.client();
  const dupMail = await b.signup("alice2", "alice@example.com");
  assert.equal(dupMail.location, "/signup");
  assert.match((await b.follow(dupMail)).text, /already exists/);
});

it("password hashes never reach the browser", async () => {
  const c = t.client();
  await c.signup("hostess", "hostess@example.com");
  const id = idFrom((await c.createListing()).location);
  const page = (await c.get(`/listings/${id}`)).text;
  const user = await User.findOne({ username: "hostess" }).select("+hash +salt");
  assert.ok(user.hash && user.salt, "sanity: hash exists in the database");
  assert.ok(!page.includes(user.hash) && !page.includes(user.salt));
  assert.ok(!/"hash"|"salt"|mapToken\s*=/.test(page));
});

it("NoSQL operator injection is neutralised", async () => {
  const c = t.client();
  const evilQuery = await c.get("/listings?category[$ne]=x&q[$regex]=.*&minPrice[$gt]=0&sort[$ne]=1&page[$gt]=1");
  assert.equal(evilQuery.status, 200);
  assert.equal((await c.get("/listings?q=(((")).status, 200); // regex metacharacters are escaped
  assert.equal((await c.get("/listings?q=" + "a".repeat(5000))).status, 200);

  // Login with {"$ne": ...} operators must not authenticate anyone.
  const token = await c.token("/login");
  const res = await c.request("/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `_csrf=${token}&username[$ne]=x&password[$ne]=x`,
  });
  assert.equal(res.status, 302);
  assert.match((await c.get("/listings")).text, /Log in/);
});

it("creating a stay requires login", async () => {
  const c = t.client();
  const res = await c.get("/listings/new");
  assert.equal(res.location, "/login");
  assert.match((await c.follow(res)).text, /Please log in/);
});

it("redirects back to the page you wanted after login (same-site paths only)", async () => {
  const host = t.client();
  await host.signup("redirector", "redirector@example.com");
  const c = t.client();
  await c.get("/listings/new"); // stores the target
  const login = await c.postForm("/login", { _csrf: await c.token("/login"), username: "redirector", password: "correct-horse-9" });
  assert.equal(login.location, "/listings/new");
});

it("creates a stay with validation, an owner, and no mass assignment", async () => {
  const c = t.client();
  await c.signup("bob", "bob@example.com");
  const victim = await User.create({ username: "victim", email: "v@example.com" });
  const res = await c.createListing({ title: "Bob's mountain cabin", category: "Mountains" }, {
    extra: { "listing[owner]": String(victim._id), "listing[reviews][]": String(new mongoose.Types.ObjectId()), "listing[geometry][coordinates][]": "1" },
  });
  const id = idFrom(res.location);
  assert.ok(id, `expected a redirect to the new stay, got ${res.status} ${res.location}`);
  const doc = await Listing.findById(id).populate("owner", "username");
  assert.equal(doc.owner.username, "bob");
  assert.equal(doc.reviews.length, 0);
  assert.deepEqual([...doc.geometry.coordinates], [75.78, 26.91]); // from the geocoder, not the request
  assert.equal(doc.price, 2500);
});

it("rejects bad stay data and keeps what the person typed", async () => {
  const c = t.client();
  await c.signup("carol", "carol@example.com");
  const before = await Listing.countDocuments();
  for (const bad of [{ title: "x" }, { price: "-5" }, { price: "abc" }, { category: "Hacked" }, { description: "short" }]) {
    const res = await c.createListing(bad);
    assert.equal(res.location, "/listings/new", JSON.stringify(bad));
  }
  const res = await c.createListing({ title: "Keep my words please", price: "-1" });
  const page = await c.follow(res);
  assert.match(page.text, /Keep my words please/);
  assert.equal(await Listing.countDocuments(), before);
});

it("requires a real image: no file, wrong content, oversize", async () => {
  const c = t.client();
  await c.signup("dave", "dave@example.com");
  const none = await c.createListing({}, { file: null });
  assert.match((await c.follow(none)).text, /add a photo/i);

  const fake = await c.createListing({}, { file: Buffer.from("<script>alert(1)</script> not an image at all"), type: "image/png", name: "x.png" });
  assert.equal(fake.status, 400);
  assert.match(fake.text, /not a valid/);

  const wrongType = await c.createListing({}, { file: PNG, type: "application/pdf", name: "x.pdf" });
  assert.equal(wrongType.status, 400);

  const huge = await c.createListing({}, { file: Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]) });
  assert.equal(huge.status, 413);
});

it("only the host can edit or delete a stay", async () => {
  const owner = t.client(), other = t.client();
  await owner.signup("erin", "erin@example.com");
  await other.signup("frank", "frank@example.com");
  const id = idFrom((await owner.createListing({ title: "Erin's castle stay", category: "Castles" })).location);

  const edit = await other.get(`/listings/${id}/edit`);
  assert.equal(edit.location, `/listings/${id}`);
  assert.match((await other.follow(edit)).text, /Only the host/);

  const tokenOther = await other.token(`/listings/${id}`).catch(() => null); // no forms for non-hosts, so borrow one from /signup page
  const _csrf = tokenOther || (await other.token("/listings/new"));
  const del = await other.postForm(`/listings/${id}?_method=DELETE`, { _csrf });
  assert.equal(del.location, `/listings/${id}`);
  assert.ok(await Listing.findById(id), "still exists");

  const upd = await other.request(`/listings/${id}?_method=PUT&_csrf=${_csrf}`, { method: "POST", body: new URLSearchParams({ "listing[title]": "hijacked" }) });
  assert.equal((await Listing.findById(id)).title, "Erin's castle stay");
  assert.ok(upd.status === 302 || upd.status === 400);
});

it("the host can update a stay; ownership cannot be reassigned", async () => {
  const c = t.client();
  await c.signup("gina", "gina@example.com");
  const stranger = await User.create({ username: "stranger", email: "s@example.com" });
  const id = idFrom((await c.createListing()).location);
  const _csrf = await c.token(`/listings/${id}/edit`);
  const form = new FormData();
  const fields = { title: "Renamed loft", description: "Updated description that is long enough.", category: "Iconic Cities", price: "3100", location: "Jaipur", country: "India" };
  for (const [k, v] of Object.entries(fields)) form.append(`listing[${k}]`, v);
  form.append("listing[owner]", String(stranger._id));
  const res = await c.request(`/listings/${id}?_method=PUT&_csrf=${_csrf}`, { method: "POST", body: form });
  assert.equal(res.location, `/listings/${id}`);
  const doc = await Listing.findById(id).populate("owner", "username");
  assert.equal(doc.title, "Renamed loft");
  assert.equal(doc.category, "Iconic Cities");
  assert.equal(doc.owner.username, "gina");
});

it("replacing the photo removes the old one; deleting a stay removes its reviews", async () => {
  const host = t.client(), guest = t.client();
  await host.signup("hank", "hank@example.com");
  await guest.signup("ivy", "ivy@example.com");
  const id = idFrom((await host.createListing()).location);
  await guest.postForm(`/listings/${id}/reviews`, { _csrf: await guest.token(`/listings/${id}`), "review[rating]": "5", "review[comment]": "Lovely stay" });
  assert.equal(await Review.countDocuments(), 1);

  const _csrf = await host.token(`/listings/${id}/edit`);
  const form = new FormData();
  for (const [k, v] of Object.entries({ title: "Same loft", description: "Long enough description here.", category: "Rooms", price: "2500", location: "Jaipur", country: "India" })) form.append(`listing[${k}]`, v);
  form.append("image", new Blob([PNG], { type: "image/png" }), "new.png");
  await host.request(`/listings/${id}?_method=PUT&_csrf=${_csrf}`, { method: "POST", body: form });
  assert.equal(t.services.destroyed.length, 1);

  const del = await host.postForm(`/listings/${id}?_method=DELETE`, { _csrf: await host.token(`/listings/${id}`) });
  assert.equal(del.location, "/listings");
  assert.equal(await Listing.findById(id), null);
  assert.equal(await Review.countDocuments(), 0);
});

it("escapes user content on the page (stored XSS)", async () => {
  const c = t.client();
  await c.signup("xavier", "xavier@example.com");
  const payload = `<img src=x onerror=alert(1)>"><script>alert(1)</script>`;
  const id = idFrom((await c.createListing({ title: payload, description: payload + " padding padding", location: payload })).location);
  const page = (await c.get(`/listings/${id}`)).text;
  assert.ok(!page.includes("<script>alert(1)"));
  assert.ok(!page.includes("<img src=x onerror"));
  assert.match(page, /&lt;script&gt;alert\(1\)/);
  const index = (await c.get("/listings")).text;
  assert.ok(!index.includes("<script>alert(1)"));
});

it("reviews: validated, one per guest, not by the host, deletable only by the author", async () => {
  const host = t.client(), g1 = t.client(), g2 = t.client();
  await host.signup("jules", "jules@example.com");
  await g1.signup("kim", "kim@example.com");
  await g2.signup("lee", "lee@example.com");
  const id = idFrom((await host.createListing()).location);
  const post = async (c, rating, comment) => c.postForm(`/listings/${id}/reviews`, { _csrf: await c.token(`/listings/${id}`), "review[rating]": rating, "review[comment]": comment });

  assert.match((await host.follow(await post(host, "5", "My own place is great"))).text, /review your own/);
  await g1.get(`/listings/${id}`);
  for (const bad of [["9", "ok comment"], ["0", "ok comment"], ["3", ""], ["abc", "ok comment"]]) await post(g1, ...bad);
  assert.equal(await Review.countDocuments(), 0);

  await post(g1, "4", "Great location and host");
  assert.match((await g1.follow(await post(g1, "5", "Second review attempt"))).text, /already reviewed/);
  await post(g2, "2", "Not for me");
  assert.equal(await Review.countDocuments(), 2);

  const doc = await Listing.findById(id).populate("reviews");
  const kims = doc.reviews.find((r) => r.comment.startsWith("Great"));
  assert.ok(kims.createdAt instanceof Date);
  const delByOther = await g2.postForm(`/listings/${id}/reviews/${kims._id}?_method=DELETE`, { _csrf: await g2.token(`/listings/${id}`) });
  assert.match((await g2.follow(delByOther)).text, /only delete your own/);
  assert.equal(await Review.countDocuments(), 2);

  await g1.postForm(`/listings/${id}/reviews/${kims._id}?_method=DELETE`, { _csrf: await g1.token(`/listings/${id}`) });
  assert.equal(await Review.countDocuments(), 1);
  assert.equal((await Listing.findById(id)).reviews.length, 1);
});

it("bad ids and missing stays give friendly errors, not crashes", async () => {
  const c = t.client();
  assert.equal((await c.get("/listings/not-an-id")).status, 404);
  assert.equal((await c.get("/listings/' || 1==1 //")).status, 404);
  const missing = await c.get(`/listings/${new mongoose.Types.ObjectId()}`);
  assert.equal(missing.status, 302);
  const nope = await c.get("/definitely/not/here");
  assert.equal(nope.status, 404);
  assert.match(nope.text, /find that page/);
  assert.ok(!/at .*\.js:\d+/.test(nope.text), "no stack traces");
});

it("logout is POST-only and token protected", async () => {
  const c = t.client();
  await c.signup("lena", "lena@example.com");
  assert.equal((await c.get("/logout")).status, 404);
  const res = await c.postForm("/logout", { _csrf: await c.token("/listings") });
  assert.equal(res.location, "/listings");
  assert.match((await c.get("/listings")).text, /Log in/);
});

it("browse: filters, sort, pagination and ratings", async () => {
  await Listing.deleteMany({});
  await Review.deleteMany({});
  const owner = await User.create({ username: "seeder", email: "seed@example.com" });
  await Listing.insertMany(Array.from({ length: 15 }, (_, i) => ({
    title: `Stay ${String(i + 1).padStart(2, "0")}`, description: "A perfectly fine place to stay.", category: i % 3 ? "Mountains" : "Rooms",
    price: (i + 1) * 100, location: i < 5 ? "Goa" : "Manali", country: "India", owner: owner._id, image: { url: "https://images.unsplash.com/x.jpg" },
  })));
  const c = t.client();
  const p1 = (await c.get("/listings")).text, p2 = (await c.get("/listings?page=2")).text;
  assert.equal((p1.match(/class="stay"/g) || []).length, 12);
  assert.equal((p2.match(/class="stay"/g) || []).length, 3);
  assert.match(p1, /<strong>15<\/strong> stays/);

  const goa = (await c.get("/listings?q=goa")).text;
  assert.equal((goa.match(/class="stay"/g) || []).length, 5);
  const cheap = (await c.get("/listings?sort=price-asc")).text;
  assert.ok(cheap.indexOf("Stay 01") < cheap.indexOf("Stay 02"));
  const range = (await c.get("/listings?minPrice=300&maxPrice=500")).text;
  assert.equal((range.match(/class="stay"/g) || []).length, 3);
  assert.match((await c.get("/listings?category=Castles")).text, /No stays match/);

  const one = await Listing.findOne({ title: "Stay 03" });
  const rev = await Review.create({ rating: 4, comment: "Nice", author: owner._id });
  await Listing.updateOne({ _id: one._id }, { $push: { reviews: rev._id } });
  assert.match((await c.get("/listings?q=Stay 03")).text, /4\.0/);
});
