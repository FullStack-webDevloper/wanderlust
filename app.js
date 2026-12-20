if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}
if (process.env.DNS_SERVERS) {
  require("dns").setServers(process.env.DNS_SERVERS.split(","));
}

const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const flash = require("connect-flash");
const passport = require("passport");
const LocalStrategy = require("passport-local");
const helmet = require("helmet");
const compression = require("compression");
const mongoSanitize = require("express-mongo-sanitize");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");

const User = require("./models/user.js");
const ExpressError = require("./util/ExpressError.js");
const { readEnv } = require("./config/env.js");
const { createLimiters } = require("./util/limiters.js");
const { exposeToken, verifyToken, sameOriginOnly } = require("./util/csrf.js");
const { optimizeImage } = require("./util/images.js");
const { CATEGORIES } = require("./util/categories.js");
const { createImageService } = require("./cloudConfig.js");
const { createGeocoder } = require("./util/geocode.js");
const { createAssistant } = require("./util/assistant.js");
const { createSessionStore } = require("./util/sessionStore.js");

const listingRouter = require("./routes/listing.js");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");
const assistantRouter = require("./routes/assistant.js");
const pagesRouter = require("./routes/pages.js");

const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Builds the Express app. Everything that talks to the outside world (image
 * storage, address lookup, the AI model, the session store) is passed in, so
 * tests can swap in fakes and production wires up the real thing in start().
 */
function createApp({ services, sessionStore, secret, production = false, mapToken = "", limits } = {}) {
  const app = express();
  const nodeModules = (...p) => path.join(__dirname, "node_modules", ...p);
  const limiters = createLimiters(limits);

  app.locals.services = services;
  app.locals.mapToken = mapToken;
  app.locals.categories = CATEGORIES;

  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views")); // the old code set "/views", which Express ignores
  app.engine("ejs", ejsMate);
  if (production) app.set("trust proxy", 1); // Render sits behind a proxy; needed for secure cookies and real client IPs

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // Mapbox injects inline styles and the rating stars use a style variable.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:", "https://res.cloudinary.com", "https://images.unsplash.com", "https://*.mapbox.com"],
          fontSrc: ["'self'", "data:"],
          connectSrc: ["'self'", "https://api.mapbox.com", "https://events.mapbox.com", "https://*.tiles.mapbox.com"],
          workerSrc: ["'self'", "blob:"],
          childSrc: ["blob:"],
          frameSrc: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(production ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      crossOriginEmbedderPolicy: false, // remote photos and map tiles would be blocked otherwise
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      strictTransportSecurity: production ? { maxAge: 15552000, includeSubDomains: true } : false,
    })
  );
  app.use(compression());

  // Self-hosted front-end libraries: no third-party scripts on the page, and nothing to go stale on a CDN.
  const vendorOpts = { maxAge: production ? "30d" : 0, immutable: production };
  app.use("/vendor/bootstrap", express.static(nodeModules("bootstrap", "dist"), vendorOpts));
  app.use("/vendor/fontawesome", express.static(nodeModules("@fortawesome", "fontawesome-free"), vendorOpts));
  app.use("/vendor/mapbox-gl", express.static(nodeModules("mapbox-gl", "dist"), vendorOpts));
  app.use("/vendor/fonts/young-serif", express.static(nodeModules("@fontsource", "young-serif"), vendorOpts));
  app.use("/vendor/fonts/hanken-grotesk", express.static(nodeModules("@fontsource-variable", "hanken-grotesk"), vendorOpts));
  app.use(express.static(path.join(__dirname, "public"), { maxAge: production ? "1d" : 0 }));

  app.use(limiters.global);

  app.use(express.urlencoded({ extended: true, limit: "20kb", parameterLimit: 100 }));
  app.use(express.json({ limit: "10kb" }));
  app.use(mongoSanitize()); // strips $operators and dotted keys from bodies, queries and params
  app.use(methodOverride("_method")); // only POST requests can be overridden (library default)

  app.use(
    session({
      name: "wl.sid",
      store: sessionStore,
      secret,
      resave: false,
      saveUninitialized: false, // no cookie or database row for visitors (and bots) who never log in or flash
      proxy: production,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: production,
        maxAge: WEEK, // the old config accidentally used ~420 days
      },
    })
  );
  app.use(flash());
  app.use(passport.initialize());
  app.use(passport.session());
  passport.use(new LocalStrategy(User.authenticate()));
  passport.serializeUser(User.serializeUser());
  passport.deserializeUser(User.deserializeUser());

  app.use((req, res, next) => {
    res.locals.currUser = req.user ? { _id: req.user._id, username: req.user.username } : null;
    // req.flash() writes to the session even when it only reads, so skip it for visitors who have no flash data yet.
    const hasFlash = Boolean(req.session && req.session.flash);
    res.locals.success = hasFlash ? req.flash("success") : [];
    res.locals.error = hasFlash ? req.flash("error") : [];
    // Defaults for the layout. NB: templates must use these bare names, not `locals.x`, because
    // ejs-mate stores its own helper object under `locals`.
    res.locals.title = null;
    res.locals.description = null;
    res.locals.ogImage = null;
    res.locals.mapToken = "";
    res.locals.assistantEnabled = Boolean(services.assistant && services.assistant.enabled);
    res.locals.img = optimizeImage;
    res.locals.year = new Date().getFullYear();
    res.locals.path = req.path;
    next();
  });
  app.use(exposeToken);
  app.use(sameOriginOnly);
  app.use(verifyToken);

  app.use("/", pagesRouter);
  app.use("/listings", listingRouter);
  app.use("/listings/:id/reviews", reviewRouter);
  app.use("/assistant", assistantRouter(limiters));
  app.use("/", userRouter(limiters));

  app.use((req, res, next) => next(new ExpressError(404, "We couldn't find that page.")));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);

    let status = err.statusCode || err.status || 500;
    let message = err.message;
    if (err.code === "LIMIT_FILE_SIZE") {
      status = 413;
      message = "That photo is too large. Please choose one under 5 MB.";
    } else if (err.name === "MulterError") {
      status = 400;
      message = "We couldn't read that upload. Please try a different photo.";
    } else if (err.type === "entity.too.large") {
      status = 413;
      message = "That request was too large.";
    } else if (err.type === "entity.parse.failed") {
      status = 400;
      message = "That request couldn't be read.";
    } else if (err.name === "CastError") {
      status = 404;
      message = "We couldn't find that page.";
    }
    if (status >= 500) {
      console.error(err); // details stay in the server log, never in the response
      message = "Something went wrong on our side. Please try again in a moment.";
    }

    if (req.is("application/json") || req.accepts(["html", "json"]) === "json") {
      return res.status(status).json({ error: message, reply: message });
    }
    // The error page must render even if the failure happened before the normal locals were set up.
    const fallback = {
      currUser: null, success: [], error: [], description: null, ogImage: null, mapToken: "",
      assistantEnabled: false, csrfToken: () => "", img: optimizeImage, year: new Date().getFullYear(), path: req.path,
    };
    res.status(status).render("error", {
      ...fallback,
      ...res.locals,
      title: status === 404 ? "Page not found" : "Something went wrong",
      status,
      message,
    });
  });

  return app;
}

async function start() {
  const env = readEnv();
  env.warnings.forEach((w) => console.warn("[config]", w));
  if (env.problems.length) {
    env.problems.forEach((p) => console.error("[config]", p));
    process.exit(1);
  }

  await mongoose.connect(env.dbUrl);
  console.log("Connected to MongoDB");

  const services = {
    images: createImageService(),
    geocoder: createGeocoder(env.mapToken),
    assistant: createAssistant({ apiKey: env.geminiKey, model: env.geminiModel }),
  };
  const sessionStore = createSessionStore({ client: mongoose.connection.getClient(), secret: env.secret });

  const app = createApp({
    services,
    sessionStore,
    secret: env.secret,
    production: env.production,
    mapToken: env.mapToken,
  });

  const server = app.listen(env.port, () => console.log(`Wanderlust is running on port ${env.port}`));

  const shutdown = () => {
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (require.main === module) {
  start().catch((err) => {
    console.error("Failed to start:", err.message);
    process.exit(1);
  });
}

module.exports = { createApp };
