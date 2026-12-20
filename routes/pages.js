const express = require("express");
const router = express.Router();
const pages = require("../controllers/pages.js");

router.get("/", (req, res) => res.redirect("/listings"));
router.get("/privacy", pages.privacy);
router.get("/terms", pages.terms);
router.get("/healthz", pages.health);

module.exports = router;
