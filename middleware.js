const mongoose = require("mongoose");
const Listing = require("./models/listing");
const Review = require("./models/review");
const ExpressError = require("./util/ExpressError.js");
const wrapAsync = require("./util/wrapAsync.js");
const { listingSchema, reviewSchema, signupSchema, loginSchema, assistantSchema } = require("./schema.js");

const JOI_OPTIONS = { abortEarly: false, stripUnknown: true, convert: true };

/** Only same-site relative paths may be used as a post-login redirect target. */
function safeRedirectPath(p) {
  return typeof p === "string" && p.startsWith("/") && !p.startsWith("//") && !p.includes("\\") ? p : null;
}

const wantsJson = (req) => req.is("application/json") || req.accepts(["html", "json"]) === "json";

module.exports.isLoggedIn = (req, res, next) => {
  if (req.isAuthenticated()) return next();
  if (wantsJson(req)) return res.status(401).json({ error: "Please log in first." });
  if (req.method === "GET") req.session.redirectUrl = req.originalUrl; // never replay a POST after login
  req.flash("error", "Please log in to continue.");
  res.redirect("/login");
};

module.exports.saveRedirectUrl = (req, res, next) => {
  const target = safeRedirectPath(req.session.redirectUrl);
  if (target) res.locals.redirectUrl = target;
  next();
};

/** Rejects malformed ids with a 404 instead of letting Mongoose throw a CastError. */
module.exports.validateObjectId = (req, res, next, value) => {
  if (!mongoose.isValidObjectId(value) || String(value).length !== 24) {
    return next(new ExpressError(404, "We couldn't find that page."));
  }
  next();
};

module.exports.isOwner = wrapAsync(async (req, res, next) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) {
    req.flash("error", "That stay no longer exists.");
    return res.redirect("/listings");
  }
  if (!listing.owner || !listing.owner.equals(req.user._id)) {
    req.flash("error", "Only the host can change this stay.");
    return res.redirect(`/listings/${listing._id}`);
  }
  req.listing = listing;
  next();
});

module.exports.isReviewAuthor = wrapAsync(async (req, res, next) => {
  const { id, reviewId } = req.params;
  const review = await Review.findById(reviewId);
  const belongs = review && (await Listing.exists({ _id: id, reviews: reviewId }));
  if (!belongs) {
    req.flash("error", "That review no longer exists.");
    return res.redirect(`/listings/${id}`);
  }
  if (!review.author.equals(req.user._id)) {
    req.flash("error", "You can only delete your own reviews.");
    return res.redirect(`/listings/${id}`);
  }
  next();
});

const messagesOf = (error) => error.details.map((d) => d.message.replace(/"/g, "").replace(/^(listing|review)\./, ""));

function validator(schema, { onFail }) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body || {}, JOI_OPTIONS);
    if (error) return onFail(req, res, next, messagesOf(error));
    req.body = value;
    req.valid = value;
    next();
  };
}

// Failed form submissions go back to the form with the values kept, flash-style.
function backToForm(fallback) {
  return (req, res, next, messages) => {
    const target = typeof fallback === "function" ? fallback(req) : fallback;
    req.flash("error", messages.join(" "));
    const keep = {};
    for (const [k, v] of Object.entries((req.body && (req.body.listing || req.body)) || {})) {
      if (!k.startsWith("_") && k !== "password" && typeof v === "string") keep[k] = v.slice(0, 2000);
    }
    req.flash("formValues", JSON.stringify(keep));
    res.redirect(target);
  };
}

module.exports.validateListing = validator(listingSchema, {
  onFail: backToForm((req) => (req.method === "PUT" ? `/listings/${req.params.id}/edit` : "/listings/new")),
});
module.exports.validateReview = validator(reviewSchema, {
  onFail: (req, res, next, messages) => {
    req.flash("error", messages.join(" "));
    res.redirect(`/listings/${req.params.id}#reviews`);
  },
});
module.exports.validateSignup = validator(signupSchema, { onFail: backToForm("/signup") });
module.exports.validateLogin = validator(loginSchema, { onFail: backToForm("/login") });
module.exports.validateAssistantMessage = validator(assistantSchema, {
  onFail: (req, res) => res.status(400).json({ reply: "Please type a question (up to 500 characters)." }),
});

module.exports.safeRedirectPath = safeRedirectPath;
