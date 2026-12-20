/**
 * Loads sample stays. Usage:  npm run seed -- --yes
 *
 * Safety rails: it only touches stays owned by the built-in "wanderlust-demo"
 * host (your own listings are never deleted), and it won't run without --yes
 * because it connects to whatever database your .env points at.
 */
if (process.env.NODE_ENV !== "production") require("dotenv").config();

const crypto = require("crypto");
const mongoose = require("mongoose");
const Listing = require("../models/listing.js");
const User = require("../models/user.js");
const { data } = require("./data.js");

async function run() {
  const url = process.env.ATLASDB_URL || "mongodb://127.0.0.1:27017/wanderlust";
  const host = url.replace(/^[^@]*@/, "").replace(/^mongodb(\+srv)?:\/\//, "").split(/[/?]/)[0];

  if (!process.argv.includes("--yes")) {
    console.log(`This will (re)create the demo stays in the database at ${host}.`);
    console.log("Run again with --yes to continue:  npm run seed -- --yes");
    process.exit(1);
  }

  await mongoose.connect(url);

  // The demo host exists only to own the sample stays. Its password is random and
  // thrown away, so nobody can ever log in as it.
  let demo = await User.findOne({ username: "wanderlust-demo" });
  if (!demo) {
    demo = await User.register(
      new User({ username: "wanderlust-demo", email: "demo@wanderlust.invalid" }),
      crypto.randomBytes(24).toString("hex")
    );
  }

  const removed = await Listing.deleteMany({ owner: demo._id });
  const inserted = await Listing.insertMany(data.map((item) => ({ ...item, owner: demo._id })));
  console.log(`Removed ${removed.deletedCount} old demo stays, added ${inserted.length}.`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Seeding failed:", err.message);
  process.exit(1);
});
