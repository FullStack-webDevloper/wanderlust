const Listing = require("../models/listing");
const ExpressError = require("../util/ExpressError");
const { CATEGORIES, CATEGORY_NAMES, CATEGORY_ALIASES } = require("../util/categories");

const PAGE_SIZE = 12;
const SORTS = {
  newest: { _id: -1 },
  top: { ratingAvg: -1, ratingCount: -1, _id: 1 },
  "price-asc": { price: 1, _id: 1 },
  "price-desc": { price: -1, _id: 1 },
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const text = (v, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const money = (v) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

// Popular places change slowly, so one lookup every few minutes is plenty.
let popularCache = { at: 0, value: [] };
async function popularPlaces() {
  if (Date.now() - popularCache.at < 10 * 60 * 1000) return popularCache.value;
  const rows = await Listing.aggregate([
    { $match: { location: { $type: "string", $ne: "" } } },
    { $group: { _id: "$location", n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: 5 },
  ]);
  popularCache = { at: Date.now(), value: rows.map((r) => r._id) };
  return popularCache.value;
}

function takeFormValues(req) {
  const raw = req.flash("formValues")[0];
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

module.exports.index = async (req, res) => {
  // Everything below is coerced to a plain string or number, so query-string
  // tricks like ?category[$ne]=x can never reach the database as operators.
  const q = text(req.query.q ?? req.query.location);
  const requested = text(req.query.category, 40);
  const category = CATEGORY_NAMES.includes(requested) ? requested : "";
  const sort = Object.hasOwn(SORTS, req.query.sort) ? req.query.sort : "newest";
  const minPrice = money(req.query.minPrice);
  const maxPrice = money(req.query.maxPrice);
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 500);

  const filter = {};
  if (category) filter.category = { $in: CATEGORY_ALIASES[category] || [category] };
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ location: rx }, { country: rx }, { title: rx }];
  }
  if (minPrice !== null || maxPrice !== null) {
    filter.price = {};
    if (minPrice !== null) filter.price.$gte = minPrice;
    if (maxPrice !== null) filter.price.$lte = maxPrice;
  }

  const [result] = await Listing.aggregate([
    { $match: filter },
    { $lookup: { from: "reviews", localField: "reviews", foreignField: "_id", as: "_r" } },
    {
      $addFields: {
        ratingAvg: { $ifNull: [{ $avg: "$_r.rating" }, 0] },
        ratingCount: { $size: "$_r" },
      },
    },
    { $project: { _r: 0, reviews: 0, description: 0 } },
    { $sort: SORTS[sort] },
    {
      $facet: {
        items: [{ $skip: (page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE }],
        total: [{ $count: "n" }],
      },
    },
  ]);

  const total = result.total[0] ? result.total[0].n : 0;
  const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const filters = { q, category, sort, minPrice: minPrice ?? "", maxPrice: maxPrice ?? "" };

  // Builds a link to this page that keeps the current filters.
  const linkTo = (changes = {}) => {
    const next = { ...filters, page, ...changes };
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) {
      if (v === "" || v === null || v === undefined) continue;
      if (k === "sort" && v === "newest") continue;
      if (k === "page" && Number(v) === 1) continue;
      params.set(k, String(v));
    }
    const qs = params.toString();
    return qs ? `/listings?${qs}` : "/listings";
  };

  res.render("listings/index", {
    title: category ? `${category} stays` : q ? `Stays in ${q}` : "Find your next stay",
    listings: result.items,
    total,
    page,
    pages,
    filters,
    linkTo,
    categories: CATEGORIES,
    popular: await popularPlaces(),
    isFiltered: Boolean(q || category || minPrice !== null || maxPrice !== null),
  });
};

module.exports.renderNewForm = (req, res) => {
  res.render("listings/new", { title: "List your stay", categories: CATEGORIES, values: takeFormValues(req) });
};

module.exports.showListing = async (req, res) => {
  const listing = await Listing.findById(req.params.id)
    .populate({
      path: "reviews",
      options: { sort: { _id: -1 } },
      populate: { path: "author", select: "username" },
    })
    .populate("owner", "username");

  if (!listing) {
    req.flash("error", "That stay no longer exists.");
    return res.redirect("/listings");
  }

  const ratingCount = listing.reviews.length;
  const ratingAvg = ratingCount ? listing.reviews.reduce((sum, r) => sum + r.rating, 0) / ratingCount : 0;
  const userId = req.user && req.user._id;
  const isHost = Boolean(userId && listing.owner && listing.owner._id.equals(userId));
  const hasReviewed = Boolean(userId && listing.reviews.some((r) => r.author && r.author._id.equals(userId)));

  res.render("listings/show", {
    title: listing.title,
    description: listing.description.slice(0, 155),
    ogImage: listing.image && listing.image.url,
    listing,
    ratingAvg,
    ratingCount,
    isHost,
    hasReviewed,
    mapToken: listing.hasCoordinates() ? req.app.locals.mapToken : "",
  });
};

module.exports.createListing = async (req, res) => {
  const { images, geocoder } = req.app.locals.services;
  const data = req.valid.listing;

  if (!req.file) {
    req.flash("error", "Please add a photo of your stay.");
    req.flash("formValues", JSON.stringify(data));
    return res.redirect("/listings/new");
  }
  if (!images.enabled) throw new ExpressError(503, "Photo uploads aren't set up on this server yet.");

  const [image, geometry] = await Promise.all([
    images.upload(req.file.buffer),
    geocoder.forward(`${data.location}, ${data.country}`),
  ]);

  const listing = new Listing({ ...data, owner: req.user._id, image });
  if (geometry) listing.geometry = geometry;
  await listing.save();

  req.flash("success", "Your stay is live.");
  res.redirect(`/listings/${listing._id}`);
};

module.exports.renderEditForm = (req, res) => {
  const listing = req.listing;
  const saved = takeFormValues(req);
  res.render("listings/edit", {
    title: `Edit ${listing.title}`,
    listing,
    categories: CATEGORIES,
    values: { ...listing.toObject(), ...saved },
  });
};

module.exports.updateListing = async (req, res) => {
  const { images, geocoder } = req.app.locals.services;
  const listing = req.listing;
  const data = req.valid.listing;

  const placeChanged = data.location !== listing.location || data.country !== listing.country;
  listing.set(data);

  let previousImage = null;
  if (req.file) {
    if (!images.enabled) throw new ExpressError(503, "Photo uploads aren't set up on this server yet.");
    previousImage = listing.image ? { url: listing.image.url, filename: listing.image.filename } : null;
    listing.image = await images.upload(req.file.buffer);
  }
  if (placeChanged || !listing.hasCoordinates()) {
    const geometry = await geocoder.forward(`${data.location}, ${data.country}`);
    if (geometry) listing.geometry = geometry;
  }
  await listing.save();
  if (previousImage) await images.destroy(previousImage);

  req.flash("success", "Your changes are saved.");
  res.redirect(`/listings/${listing._id}`);
};

module.exports.destroyListing = async (req, res) => {
  const { images } = req.app.locals.services;
  const image = req.listing.image ? { url: req.listing.image.url, filename: req.listing.image.filename } : null;
  await Listing.findByIdAndDelete(req.listing._id); // also removes its reviews (see model hook)
  if (image) await images.destroy(image);
  req.flash("success", "Your stay was deleted.");
  res.redirect("/listings");
};
