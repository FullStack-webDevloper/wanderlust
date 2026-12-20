const CATEGORIES = [
  { name: "Rooms", icon: "fa-solid fa-bed" },
  { name: "Iconic Cities", icon: "fa-solid fa-mountain-city" },
  { name: "Mountains", icon: "fa-solid fa-mountain" },
  { name: "Castles", icon: "fa-brands fa-fort-awesome" },
  { name: "Amazing Pools", icon: "fa-solid fa-person-swimming" },
];

const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);

// Older records were saved with a lower-case "p"; keep them findable.
const CATEGORY_ALIASES = { "Amazing Pools": ["Amazing Pools", "Amazing pools"] };

module.exports = { CATEGORIES, CATEGORY_NAMES, CATEGORY_ALIASES };
