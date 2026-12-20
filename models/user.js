const mongoose = require("mongoose");
// v9 ships as a transpiled module whose plugin lives on `.default`
const passportLocalMongoose = require("passport-local-mongoose").default;

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
  },
  { timestamps: true }
);

// Passwords are stored as salted PBKDF2 hashes; hash and salt are never selected by default.
userSchema.plugin(passportLocalMongoose);

module.exports = mongoose.model("User", userSchema);
