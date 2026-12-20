(() => {
  "use strict";
  const root = document.getElementById("assistant");
  if (!root) return;

  const $ = (id) => document.getElementById(id);
  const fab = $("assistant-open"), panel = $("assistant-panel"), log = $("assistant-log");
  const form = $("assistant-form"), input = $("assistant-input"), send = $("assistant-send");
  const suggestions = $("assistant-suggestions");
  const KEY = "wl.chat";
  const GREETING = log.innerHTML;
  let busy = false;

  const store = {
    read() { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { return []; } },
    write(v) { try { sessionStorage.setItem(KEY, JSON.stringify(v.slice(-20))); } catch { /* storage unavailable */ } },
    clear() { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
  };

  function add(role, text, extra = "") {
    const div = document.createElement("div");
    div.className = `msg msg--${role === "user" ? "user" : "bot"} ${extra}`.trim();
    if (role === "user") div.textContent = text;
    else div.innerHTML = window.safeMarkdown(text); // escaped first; see safe-markdown.js
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  function setOpen(open) {
    panel.hidden = !open;
    fab.setAttribute("aria-expanded", String(open));
    if (open) input.focus(); else fab.focus();
  }

  // Restore the visible conversation after navigating to another page.
  const saved = store.read();
  saved.forEach((m) => add(m.role, m.text));
  if (saved.length) suggestions.hidden = true;

  fab.addEventListener("click", () => setOpen(panel.hidden));
  $("assistant-close").addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) setOpen(false); });

  $("assistant-clear").addEventListener("click", async () => {
    store.clear();
    log.innerHTML = GREETING;
    suggestions.hidden = false;
    try { await fetch(root.dataset.reset, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); } catch { /* the next message starts fresh anyway */ }
    input.focus();
  });

  suggestions.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-prompt]");
    if (chip) ask(chip.dataset.prompt);
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });

  async function ask(raw) {
    const message = raw.trim();
    if (!message || busy) return;
    busy = true; send.disabled = true; input.value = ""; suggestions.hidden = true;
    add("user", message);

    const typing = document.createElement("div");
    typing.className = "msg msg--bot msg--typing";
    typing.setAttribute("aria-label", "Assistant is typing");
    typing.innerHTML = "<span></span><span></span><span></span>";
    log.appendChild(typing);
    log.scrollTop = log.scrollHeight;

    let reply, failed = false;
    try {
      const res = await fetch(root.dataset.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json().catch(() => ({}));
      reply = data.reply || data.error || "Something went wrong. Please try again.";
      failed = !res.ok;
    } catch {
      reply = "I couldn't connect. Check your internet connection and try again.";
      failed = true;
    }

    typing.remove();
    add("bot", reply, failed ? "msg--error" : "");
    if (!failed) store.write(store.read().concat([{ role: "user", text: message }, { role: "bot", text: reply }]));
    busy = false; send.disabled = false; input.focus();
  }
})();
