const express = require("express");
const passport = require("passport");
const router = express.Router();
const wrapAsync = require("../util/wrapAsync.js");
const { saveRedirectUrl, validateSignup, validateLogin } = require("../middleware.js");
const userController = require("../controllers/users.js");

// `limiters` is attached by app.js so the numbers live in one place.
module.exports = (limiters) => {
  router.get("/signup", userController.renderSignupForm);
  router.post("/signup", limiters.signup, validateSignup, wrapAsync(userController.signup));

  router.get("/login", userController.renderLoginForm);
  router.post(
    "/login",
    limiters.login,
    validateLogin,
    saveRedirectUrl,
    passport.authenticate("local", { failureRedirect: "/login", failureFlash: true }),
    userController.login
  );

  // Logging out is a POST so another site cannot log people out with an <img> tag.
  router.post("/logout", userController.logout);
  return router;
};
