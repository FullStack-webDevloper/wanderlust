const User = require("../models/user");

function formValues(req) {
  const raw = req.flash("formValues")[0];
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

module.exports.renderSignupForm = (req, res) => {
  res.render("users/signup", { title: "Create your account", values: formValues(req) });
};

module.exports.signup = async (req, res, next) => {
  const { username, email, password } = req.valid;
  try {
    const user = await User.register(new User({ email, username }), password);
    req.login(user, (err) => {
      if (err) return next(err);
      req.flash("success", `Welcome to Wanderlust, ${user.username}.`);
      res.redirect("/listings");
    });
  } catch (err) {
    let message = "We couldn't create your account. Please try again.";
    if (err.name === "UserExistsError") message = "That username is taken. Try another one.";
    else if (err.code === 11000) message = "An account with that email already exists. Try logging in instead.";
    else console.error("Signup failed:", err.message);
    req.flash("error", message);
    req.flash("formValues", JSON.stringify({ username, email }));
    res.redirect("/signup");
  }
};

module.exports.renderLoginForm = (req, res) => {
  res.render("users/login", { title: "Log in", values: formValues(req) });
};

module.exports.login = (req, res) => {
  req.flash("success", `Welcome back, ${req.user.username}.`);
  res.redirect(res.locals.redirectUrl || "/listings");
};

module.exports.logout = (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.flash("success", "You're logged out.");
    res.redirect("/listings");
  });
};
