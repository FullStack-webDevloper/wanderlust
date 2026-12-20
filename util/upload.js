const multer = require("multer");
const ExpressError = require("./ExpressError");
const { detectImageType } = require("./images");

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

// Files are kept in memory only long enough to validate and forward to Cloudinary.
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 20, parts: 25 },
  fileFilter(req, file, cb) {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new ExpressError(400, "Please upload a JPG, PNG or WebP image."));
    }
    cb(null, true);
  },
});

/** Parses an optional single image and rejects files whose real content is not an image. */
function singleImage(field) {
  const run = parser.single(field);
  return (req, res, next) =>
    run(req, res, (err) => {
      if (err) return next(err);
      if (req.file && !detectImageType(req.file.buffer)) {
        return next(new ExpressError(400, "That file is not a valid JPG, PNG or WebP image."));
      }
      next();
    });
}

module.exports = { singleImage };
