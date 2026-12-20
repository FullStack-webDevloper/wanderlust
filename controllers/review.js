const Listing = require("../models/listing");
const Review = require("../models/review");

module.exports.createReview = async (req, res) => {
  const { id } = req.params;
  const listing = await Listing.findById(id).select("owner reviews");
  if (!listing) {
    req.flash("error", "That stay no longer exists.");
    return res.redirect("/listings");
  }
  if (listing.owner && listing.owner.equals(req.user._id)) {
    req.flash("error", "You can't review your own stay.");
    return res.redirect(`/listings/${id}`);
  }
  if (await Review.exists({ _id: { $in: listing.reviews }, author: req.user._id })) {
    req.flash("error", "You've already reviewed this stay. Delete your review first to write a new one.");
    return res.redirect(`/listings/${id}#reviews`);
  }

  const review = await Review.create({ ...req.valid.review, author: req.user._id });
  // Atomic push: no full-document validation, so older listings without a category still work.
  await Listing.updateOne({ _id: id }, { $push: { reviews: review._id } });

  req.flash("success", "Thanks, your review is posted.");
  res.redirect(`/listings/${id}#reviews`);
};

module.exports.destroyReview = async (req, res) => {
  const { id, reviewId } = req.params;
  await Listing.updateOne({ _id: id }, { $pull: { reviews: reviewId } });
  await Review.findByIdAndDelete(reviewId);
  req.flash("success", "Your review was deleted.");
  res.redirect(`/listings/${id}#reviews`);
};
