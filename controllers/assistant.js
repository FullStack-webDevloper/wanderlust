const Listing = require("../models/listing");

const MAX_TURNS = 8;
const FIELDS = "title description location country category price";

/** Picks the stays most relevant to the question, then tops up with the newest ones. */
async function relevantListings(message, limit = 12) {
  let found = [];
  try {
    found = await Listing.find(
      { $text: { $search: message.slice(0, 200) } },
      { score: { $meta: "textScore" } }
    )
      .sort({ score: { $meta: "textScore" } })
      .limit(limit)
      .select(FIELDS)
      .lean();
  } catch {
    // The text index may still be building; fall back to recent stays.
  }
  if (found.length < limit) {
    const extra = await Listing.find({ _id: { $nin: found.map((l) => l._id) } })
      .sort({ _id: -1 })
      .limit(limit - found.length)
      .select(FIELDS)
      .lean();
    found = found.concat(extra);
  }
  return found;
}

module.exports.message = async (req, res) => {
  const { assistant } = req.app.locals.services;
  if (!assistant.enabled) {
    return res.status(503).json({ reply: "The trip assistant isn't available right now." });
  }

  const message = req.valid.message;
  // History lives in the visitor's own session, so one person never sees another's conversation.
  const history = Array.isArray(req.session.chat) ? req.session.chat.slice(-MAX_TURNS) : [];

  let reply;
  try {
    reply = await assistant.reply({ history, message, listings: await relevantListings(message) });
  } catch (err) {
    console.error("Assistant error:", err.message);
    return res.status(502).json({
      reply: "I couldn't reach the assistant service just now. Please try again in a moment.",
    });
  }

  reply = (reply || "I'm not sure how to help with that. Try asking about a place, a type of stay or a budget.").slice(0, 4000);
  req.session.chat = [
    ...history,
    { role: "user", text: message },
    { role: "assistant", text: reply.slice(0, 1500) },
  ].slice(-MAX_TURNS);

  res.json({ reply });
};

module.exports.reset = (req, res) => {
  req.session.chat = [];
  res.json({ ok: true });
};
