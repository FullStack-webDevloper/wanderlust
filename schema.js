const Joi = require("joi");
const { CATEGORY_NAMES } = require("./util/categories");

// Only the fields listed here ever reach the database (stripUnknown is enabled in
// middleware.js), which closes the old mass-assignment hole where a request could
// overwrite `owner`, `reviews` or `geometry`.
const listingSchema = Joi.object({
  listing: Joi.object({
    title: Joi.string().trim().min(3).max(120).required(),
    description: Joi.string().trim().min(10).max(2000).required(),
    category: Joi.string().valid(...CATEGORY_NAMES).required(),
    price: Joi.number().min(0).max(10000000).required(),
    location: Joi.string().trim().min(2).max(120).required(),
    country: Joi.string().trim().min(2).max(80).required(),
  }).required(),
}).required();

const reviewSchema = Joi.object({
  review: Joi.object({
    rating: Joi.number().integer().min(1).max(5).required(),
    comment: Joi.string().trim().min(3).max(1000).required(),
  }).required(),
}).required();

const signupSchema = Joi.object({
  username: Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_.-]{3,30}$/)
    .required()
    .messages({ "string.pattern.base": "Usernames are 3–30 characters: letters, numbers, dots, dashes and underscores." }),
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required(),
  password: Joi.string().min(8).max(128).required().messages({
    "string.min": "Passwords need at least 8 characters.",
  }),
}).required();

const loginSchema = Joi.object({
  username: Joi.string().trim().max(60).required(),
  password: Joi.string().max(128).required(),
}).required();

const assistantSchema = Joi.object({
  message: Joi.string().trim().min(1).max(500).required(),
}).required();

module.exports = { listingSchema, reviewSchema, signupSchema, loginSchema, assistantSchema };
