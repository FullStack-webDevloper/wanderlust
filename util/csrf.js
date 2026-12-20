const crypto = require("crypto");
const ExpressError = require("./ExpressError");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function secretFor(req) {
  if (!req.session) throw new Error("CSRF protection needs sessions to be enabled first.");
  if (!req.session.csrfSecret) req.session.csrfSecret = crypto.randomBytes(32).toString("hex");
  return req.session.csrfSecret;
}

// A fresh random mask on every render means the token that appears in the
// HTML is different each time, which defeats BREACH-style compression attacks.
function mask(secretHex) {
  const secret = Buffer.from(secretHex, "hex");
  const pad = crypto.randomBytes(32);
  const masked = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) masked[i] = secret[i] ^ pad[i];
  return pad.toString("hex") + masked.toString("hex");
}

function unmask(token) {
  if (typeof token !== "string" || !/^[0-9a-f]{128}$/i.test(token)) return null;
  const pad = Buffer.from(token.slice(0, 64), "hex");
  const masked = Buffer.from(token.slice(64), "hex");
  const secret = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) secret[i] = pad[i] ^ masked[i];
  return secret;
}

/** Exposes csrfToken() to templates. Only creates a session when a form asks for it. */
function exposeToken(req, res, next) {
  res.locals.csrfToken = () => mask(secretFor(req));
  next();
}

/**
 * Rejects state-changing requests that do not carry a valid token.
 * JSON requests are exempt: browsers cannot send application/json cross-site
 * without a CORS preflight, and this app sends no CORS headers.
 */
function verifyToken(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.is("application/json")) return next();

  const submitted =
    (req.body && req.body._csrf) || req.query._csrf || req.get("x-csrf-token");
  const given = unmask(submitted);
  const expected = req.session && req.session.csrfSecret
    ? Buffer.from(req.session.csrfSecret, "hex")
    : null;

  if (given && expected && crypto.timingSafeEqual(given, expected)) return next();

  next(
    new ExpressError(
      403,
      "Your session expired or this form could not be verified. Go back, refresh the page and try again."
    )
  );
}

/** Rejects cross-origin writes when the browser tells us where they came from. */
function sameOriginOnly(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get("origin");
  if (origin) {
    let host;
    try {
      host = new URL(origin).host;
    } catch {
      return next(new ExpressError(403, "Request blocked."));
    }
    if (host !== req.get("host")) return next(new ExpressError(403, "Request blocked."));
  }
  next();
}

module.exports = { exposeToken, verifyToken, sameOriginOnly, mask, unmask };
