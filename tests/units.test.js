const test = require("node:test");
const assert = require("node:assert/strict");
const safeMarkdown = require("../public/js/safe-markdown.js");
const { detectImageType, optimizeImage } = require("../util/images.js");
const { mask, unmask } = require("../util/csrf.js");
const { readEnv } = require("../config/env.js");
const { PNG } = require("./helpers.js");

test("assistant markdown: HTML is escaped, never executed", () => {
  const out = safeMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)>');
  assert.ok(!out.includes("<script"));
  assert.ok(!out.includes("<img"));
  assert.match(out, /&lt;script&gt;/);
});

test("assistant markdown: only internal listing links become anchors", () => {
  const id = "a".repeat(24);
  assert.match(safeMarkdown(`[Loft](/listings/${id})`), new RegExp(`<a href="/listings/${id}">Loft</a>`));
  for (const evil of ["[x](javascript:alert(1))", "[x](https://evil.example)", "[x](//evil.example)", "[x](/listings/../admin)", '[x](/listings/' + id + '" onclick="alert(1))']) {
    assert.ok(!/<a /.test(safeMarkdown(evil)), `should not link: ${evil}`);
  }
});

test("assistant markdown: bold and bullet lists", () => {
  assert.equal(safeMarkdown("**Hi**"), '<p class="mb-1"><strong>Hi</strong></p>');
  assert.equal(safeMarkdown("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
});

test("image sniffing trusts bytes, not names", () => {
  assert.equal(detectImageType(PNG), "png");
  assert.equal(detectImageType(Buffer.from("<svg onload=alert(1)></svg>   ")), null);
  assert.equal(detectImageType(Buffer.from("GIF89a....padding")), null);
  assert.equal(detectImageType(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])), "jpeg");
});

test("cloudinary urls get resize + format transforms; other hosts are untouched", () => {
  assert.match(optimizeImage("https://res.cloudinary.com/x/image/upload/v1/a.jpg", 640), /upload\/f_auto,q_auto,c_limit,w_640\//);
  assert.equal(optimizeImage("https://images.unsplash.com/a.jpg"), "https://images.unsplash.com/a.jpg");
  assert.equal(optimizeImage(undefined), "/img/placeholder.svg");
});

test("csrf tokens are masked differently each time but unmask to the same secret", () => {
  const secret = "ab".repeat(32);
  const a = mask(secret), b = mask(secret);
  assert.notEqual(a, b);
  assert.equal(unmask(a).toString("hex"), secret);
  assert.equal(unmask(b).toString("hex"), secret);
  assert.equal(unmask("nope"), null);
});

test("env validation rejects secret map tokens and missing secrets", () => {
  assert.ok(readEnv({ NODE_ENV: "production" }).problems.length >= 2);
  assert.ok(readEnv({ ATLASDB_URL: "mongodb://x", SECRET: "s", MAP_TOKEN: "sk.abc" }).problems.some((p) => /public/.test(p)));
  assert.equal(readEnv({ ATLASDB_URL: "mongodb://x", SECRET: "x".repeat(40), MAP_TOKEN: "pk.abc" }).problems.length, 0);
});
