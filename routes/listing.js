const express = require("express");
const router = express.Router();
const wrapAsync = require("../util/wrapAsync.js");
const { singleImage } = require("../util/upload.js");
const { isLoggedIn, isOwner, validateListing, validateObjectId } = require("../middleware.js");
const listingController = require("../controllers/listing.js");

router.param("id", validateObjectId);

router.get("/", wrapAsync(listingController.index));

router.get("/new", isLoggedIn, listingController.renderNewForm);

router.post(
  "/",
  isLoggedIn,
  singleImage("image"),
  validateListing,
  wrapAsync(listingController.createListing)
);

router.get("/:id", wrapAsync(listingController.showListing));

router.get("/:id/edit", isLoggedIn, isOwner, listingController.renderEditForm);

router.put(
  "/:id",
  isLoggedIn,
  isOwner,
  singleImage("image"),
  validateListing,
  wrapAsync(listingController.updateListing)
);

router.delete("/:id", isLoggedIn, isOwner, wrapAsync(listingController.destroyListing));

module.exports = router;
