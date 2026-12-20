// Express 4 does not catch rejected promises, so every async handler and
// middleware goes through this wrapper to reach the error handler.
module.exports = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
