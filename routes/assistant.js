const express = require("express");
const wrapAsync = require("../util/wrapAsync.js");
const { validateAssistantMessage } = require("../middleware.js");
const controller = require("../controllers/assistant.js");

module.exports = (limiters) => {
  const router = express.Router();
  router.post("/message", limiters.assistant, validateAssistantMessage, wrapAsync(controller.message));
  router.post("/reset", controller.reset);
  return router;
};
