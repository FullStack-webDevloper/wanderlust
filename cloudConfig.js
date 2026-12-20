const { v2: cloudinary } = require("cloudinary");

/**
 * Image storage. Replaces multer-storage-cloudinary (unmaintained, and pinned to a
 * vulnerable Cloudinary SDK) with a direct upload stream.
 */
function createImageService(env = process.env) {
  const enabled = Boolean(env.CLOUD_NAME && env.CLOUD_API_KEY && env.CLOUD_API_SECRET);
  const folder = env.CLOUDINARY_FOLDER || "wanderlust";

  if (enabled) {
    cloudinary.config({
      cloud_name: env.CLOUD_NAME,
      api_key: env.CLOUD_API_KEY,
      api_secret: env.CLOUD_API_SECRET,
      secure: true,
    });
  }

  return {
    enabled,

    upload(buffer) {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder,
            resource_type: "image",
            allowed_formats: ["jpg", "jpeg", "png", "webp"], // enforced by Cloudinary too
            transformation: [{ width: 2000, height: 2000, crop: "limit" }],
          },
          (err, result) =>
            err ? reject(err) : resolve({ url: result.secure_url, filename: result.public_id })
        );
        stream.end(buffer);
      });
    },

    /** Best effort. Never touches seed/demo images or anything that is not ours. */
    async destroy(image) {
      if (!enabled || !image || !image.url || !image.filename) return;
      const ours = image.url.includes("res.cloudinary.com") && /^[\w\-./]+$/.test(image.filename);
      if (!ours || image.filename === "listingimage") return;
      try {
        await cloudinary.uploader.destroy(image.filename, { resource_type: "image" });
      } catch (err) {
        console.warn("Could not remove old image:", err.message);
      }
    },
  };
}

module.exports = { createImageService };
