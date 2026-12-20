const { rateLimit } = require("express-rate-limit");
const ExpressError = require("./ExpressError");

const MINUTE = 60 * 1000;

function limiter({ windowMs, limit, message, skipSuccessfulRequests = false, requestWasSuccessful }) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    ...(requestWasSuccessful ? { requestWasSuccessful } : {}),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler(req, res, next) {
      if (req.is("application/json")) return res.status(429).json({ error: message, reply: message });
      next(new ExpressError(429, message));
    },
  });
}

/** Defaults are per IP address. Tests pass larger numbers so they never trip them. */
function createLimiters(overrides = {}) {
  const l = {
    global: { windowMs: 15 * MINUTE, limit: 600 },
    login: { windowMs: 15 * MINUTE, limit: 10 },
    signup: { windowMs: 60 * MINUTE, limit: 10 },
    write: { windowMs: 60 * MINUTE, limit: 60 },
    assistant: { windowMs: 5 * MINUTE, limit: 20 },
    ...overrides,
  };
  return {
    global: limiter({ ...l.global, message: "Too many requests. Please slow down and try again shortly." }),
    login: limiter({
      ...l.login,
      skipSuccessfulRequests: true,
      // A failed login is a 302 redirect, so "status < 400" would wrongly count it as a success.
      requestWasSuccessful: (req) => Boolean(req.user),
      message: "Too many login attempts. Please wait a few minutes and try again.",
    }),
    signup: limiter({ ...l.signup, message: "Too many sign-ups from this network. Please try again later." }),
    write: limiter({ ...l.write, message: "You're doing that a lot. Please try again in a little while." }),
    assistant: limiter({ ...l.assistant, message: "You're sending messages quickly. Give it a minute and ask again." }),
  };
}

module.exports = { createLimiters };
