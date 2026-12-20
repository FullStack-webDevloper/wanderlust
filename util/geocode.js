const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");

function createGeocoder(token) {
  if (!token) return { enabled: false, forward: async () => null };
  const client = mbxGeocoding({ accessToken: token });

  return {
    enabled: true,
    /** Returns a GeoJSON Point or null. A failed lookup never blocks saving a listing. */
    async forward(query) {
      try {
        const lookup = client.forwardGeocode({ query, limit: 1 }).send();
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out")), 4000));
        const res = await Promise.race([lookup, timeout]);
        const feature = res.body.features && res.body.features[0];
        return feature ? feature.geometry : null;
      } catch (err) {
        console.warn("Address lookup failed:", err.message);
        return null;
      }
    },
  };
}

module.exports = { createGeocoder };
