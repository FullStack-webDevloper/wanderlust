/**
 * Reads and validates environment variables once, at start-up, so a bad
 * deployment fails loudly instead of misbehaving at runtime.
 */
function readEnv(env = process.env) {
  const production = env.NODE_ENV === "production";
  const problems = [];
  const warnings = [];

  const dbUrl =
    env.ATLASDB_URL || (!production ? "mongodb://127.0.0.1:27017/wanderlust" : "");
  if (!dbUrl) problems.push("ATLASDB_URL is required.");

  if (!env.SECRET) {
    problems.push("SECRET is required (it signs and encrypts session cookies).");
  } else if (env.SECRET.length < 32) {
    warnings.push(
      "SECRET is shorter than 32 characters. Generate a stronger one with: " +
        "node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
    );
  }

  const cloudVars = ["CLOUD_NAME", "CLOUD_API_KEY", "CLOUD_API_SECRET"];
  const cloudSet = cloudVars.filter((k) => env[k]);
  if (cloudSet.length && cloudSet.length < cloudVars.length) {
    warnings.push("Cloudinary is only partly configured; image uploads are disabled.");
  } else if (!cloudSet.length) {
    warnings.push("Cloudinary is not configured; hosts will not be able to upload photos.");
  }

  if (!env.MAP_TOKEN) {
    warnings.push("MAP_TOKEN is not set; maps and address lookup are disabled.");
  } else if (!env.MAP_TOKEN.startsWith("pk.")) {
    problems.push(
      "MAP_TOKEN must be a public Mapbox token (starts with pk.). " +
        "Secret tokens (sk.) must never be sent to the browser."
    );
  }

  if (!env.GEMINI_API_KEY) {
    warnings.push("GEMINI_API_KEY is not set; the trip assistant is hidden.");
  }

  return {
    production,
    port: Number(env.PORT) || 8080,
    dbUrl,
    secret: env.SECRET,
    mapToken: env.MAP_TOKEN || "",
    geminiKey: env.GEMINI_API_KEY || "",
    geminiModel: env.GEMINI_MODEL || "gemini-2.5-flash",
    problems,
    warnings,
  };
}

module.exports = { readEnv };
