const express = require("express");
const router = express.Router({ mergeParams: true });
const wrapAsync = require("../util/wrapAsync.js");
const { validateReview, isLoggedIn, isReviewAuthor, validateObjectId } = require("../middleware.js");
const reviewController = require("../controllers/review.js");

router.param("id", validateObjectId);
router.param("reviewId", validateObjectId);

router.post("/", isLoggedIn, validateReview, wrapAsync(reviewController.createReview));

router.delete("/:reviewId", isLoggedIn, isReviewAuthor, wrapAsync(reviewController.destroyReview));

module.exports = router;
