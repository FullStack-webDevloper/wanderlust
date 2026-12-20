# Wanderlust

A stays marketplace: browse rooms, mountain cabins, castles and pool villas, host your own, leave reviews, and ask an AI trip assistant for ideas.

Built with **Node.js, Express, MongoDB (Mongoose) and EJS**, with Cloudinary for photos, Mapbox for maps and Google Gemini (via LangChain) for the assistant.

## Features

**For guests**
- Search by place, filter by type and price, sort by newest, rating or price, with pagination
- Detail pages with a large photo, host, price card, map, and star reviews
- Share a stay with one tap (native share sheet, or copy link)
- Trip assistant that recommends real stays from the database and links straight to them
- Fully responsive, keyboard accessible, respects reduced-motion settings

**For hosts**
- List a stay with a photo preview; edit or delete it later
- Addresses are geocoded to a map pin automatically
- One review per guest, and hosts can't review their own stay

## Getting started

Requires **Node.js 20.19 or newer** and a MongoDB database.

```bash
git clone https://github.com/FullStack-webDevloper/PROJECT.git
cd PROJECT
npm install
cp .env.example .env      # then fill in your values
npm run dev               # http://localhost:8080
```

Optional: load sample stays into your database (it asks for `--yes` because it writes to whatever `.env` points at):

```bash
npm run seed -- --yes
```

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `ATLASDB_URL` | yes | MongoDB connection string. **Put a database name before the `?`** (for example `.../wanderlust?retryWrites=true`); without one MongoDB uses a database called `test`. |
| `SECRET` | yes | Signs and encrypts sessions. Use 32+ random characters (see `.env.example` for a one-liner). |
| `CLOUD_NAME`, `CLOUD_API_KEY`, `CLOUD_API_SECRET` | for photos | Cloudinary. Without them hosts can't upload photos. |
| `MAP_TOKEN` | for maps | Mapbox **public** token (`pk.`). The app refuses to start with a secret (`sk.`) token. Restrict it to your site's URL in the Mapbox dashboard. |
| `GEMINI_API_KEY` | for assistant | Leave empty and the assistant is hidden. |
| `GEMINI_MODEL` | no | Defaults to `gemini-2.5-flash`. Set this if Google retires the default; check the [deprecations page](https://ai.google.dev/gemini-api/docs/deprecations). |
| `PORT` | no | Defaults to `8080`. |

The app validates these at start-up and prints exactly what is missing.

## Security

| Area | What's in place |
|---|---|
| Cross-site request forgery | Per-session tokens (masked per request) on every form, plus an `Origin` check; JSON endpoints require `application/json` |
| Cross-site scripting | All output escaped by EJS; **no inline scripts**; strict Content-Security-Policy (`script-src 'self'`); assistant replies are escaped before any formatting is applied |
| Injection | `express-mongo-sanitize`; query strings coerced to plain strings/numbers; user text escaped before use in regular expressions |
| Mass assignment | Joi schemas allow-list fields (`stripUnknown`), so `owner`, `reviews` and `geometry` can't be set from a request |
| Authentication | Salted PBKDF2 password hashes; 8+ character passwords; login/sign-up rate limits; logout is `POST` |
| Sessions | `HttpOnly`, `SameSite=Lax`, `Secure` in production; 7-day lifetime; encrypted at rest in MongoDB; no session created for anonymous visitors |
| Authorisation | Ownership checks on edit/delete; review deletion limited to the author and verified against the stay in the URL |
| Uploads | 5 MB limit, MIME check **and** file-signature check, re-validated by Cloudinary, never written to disk |
| Abuse | Per-IP rate limits (global, login, sign-up, writes, assistant); request body size limits |
| Headers | Helmet: CSP, HSTS (production), `X-Content-Type-Options`, `frame-ancestors 'none'`, referrer policy; `X-Powered-By` removed |
| Errors | No stack traces or internal messages in responses; invalid ids return 404 |
| Dependencies | `npm audit` reports 0 vulnerabilities; unused packages removed; unmaintained `multer-storage-cloudinary` replaced |
| Privacy | Fonts, Bootstrap, icons and the map library are self-hosted, so no third-party requests except Mapbox tiles |
| AI assistant | Conversation history is per visitor (it used to be one global list shared by everyone); input limited to 500 characters; listing text is treated as untrusted data; messages are not logged |

## Testing

```bash
npm test
```

Integration tests run against a real MongoDB (default `mongodb://127.0.0.1:27017`; override with `TEST_DB_URL`). They use throwaway databases and fake Cloudinary/Mapbox/Gemini services, so no external accounts are touched. If no database is reachable the database tests are skipped, not failed.

## Project structure

```
app.js              app factory + start-up (entry point: npm start)
config/             environment validation
controllers/        request handlers (listings, reviews, users, assistant, pages)
models/             Mongoose schemas
routes/             Express routers
middleware.js       auth, ownership, validation
schema.js           Joi validation schemas
util/               CSRF, rate limiters, uploads, geocoding, assistant, session store
views/              EJS templates (layout, partials, pages)
public/             CSS, browser scripts, images (fonts and libraries are served from node_modules)
tests/              unit and integration tests
```

## Deploying (Render)

- Build command `npm install`, start command `npm start`
- Set `NODE_ENV=production` and the environment variables above
- Use Node 20.19+ (set `NODE_VERSION` if your service pins an older one)
- The app trusts one proxy hop in production, which is what Render uses; if you deploy elsewhere, check `trust proxy` in `app.js`
- Health check path: `/healthz`

## Upgrading an existing database

- Sessions use a new cookie name and encryption format, so everyone is logged out once after deploying.
- Stays created before categories existed show under "All stays" but not in a category filter until their host edits them and picks a type.
- `email` is now unique. If your users collection already contains duplicate emails, MongoDB will log an index error at start-up; remove the duplicates and restart.

## Ideas for next steps

Bookings and payments, host messaging, wishlists, and grounding the assistant on richer data with retrieval. Rate limits are kept in memory, which is right for a single server; use a shared store such as Redis if you scale to several.

## Author

Altamash Ahmad

## License

ISC
