const mongoose = require("mongoose");
const Review = require("./review.js");
const { CATEGORY_NAMES } = require("../util/categories");

const listingSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    image: { url: String, filename: String },
    category: { type: String, enum: CATEGORY_NAMES, required: true },
    price: { type: Number, required: true, min: 0, max: 10000000 },
    location: { type: String, required: true, trim: true, maxlength: 120 },
    country: { type: String, required: true, trim: true, maxlength: 80 },
    reviews: [{ type: mongoose.Schema.Types.ObjectId, ref: "Review" }],
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    geometry: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number], default: undefined },
    },
  },
  { timestamps: true }
);

listingSchema.index({ category: 1, price: 1 });
listingSchema.index(
  { title: "text", description: "text", location: "text", country: "text", category: "text" },
  { weights: { title: 5, location: 4, country: 3, category: 3, description: 1 }, name: "listing_text" }
);

listingSchema.post("findOneAndDelete", async (listing) => {
  if (listing) await Review.deleteMany({ _id: { $in: listing.reviews } });
});

listingSchema.methods.hasCoordinates = function () {
  return Boolean(this.geometry && Array.isArray(this.geometry.coordinates) && this.geometry.coordinates.length === 2);
};

module.exports = mongoose.model("Listing", listingSchema);
