const mongoose = require("mongoose");

module.exports.privacy = (req, res) => res.render("pages/privacy", { title: "Privacy policy" });
module.exports.terms = (req, res) => res.render("pages/terms", { title: "Terms of use" });

module.exports.health = (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ ok });
};
