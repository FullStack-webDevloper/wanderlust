/**
 * Renders the assistant's reply as HTML without ever trusting it.
 * Everything is HTML-escaped first; only bold text, bullet lists and links to
 * this site's own /listings/<id> pages are then turned back into markup.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.safeMarkdown = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const escapeHtml = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function inline(escaped) {
    return escaped
      .replace(/\[([^\]]{1,120})\]\((\/listings\/[a-f0-9]{24})\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*([^*]{1,200})\*\*/g, "<strong>$1</strong>");
  }

  return function render(text) {
    const lines = String(text == null ? "" : text).slice(0, 4000).split(/\r?\n/);
    const out = [];
    let inList = false;
    for (const raw of lines) {
      const bullet = /^\s*[-*•]\s+(.*)$/.exec(raw);
      if (bullet) {
        if (!inList) { out.push("<ul>"); inList = true; }
        out.push("<li>" + inline(escapeHtml(bullet[1])) + "</li>");
        continue;
      }
      if (inList) { out.push("</ul>"); inList = false; }
      if (raw.trim()) out.push("<p class=\"mb-1\">" + inline(escapeHtml(raw)) + "</p>");
    }
    if (inList) out.push("</ul>");
    return out.join("");
  };
});
