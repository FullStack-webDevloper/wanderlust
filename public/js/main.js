(() => {
  "use strict";

  // ---------- form validation (styles errors, focuses the first problem) ----------
  const containerOf = (el) => el.closest(".field, .star-input");
  const refresh = (el) => {
    const box = containerOf(el);
    if (box) box.classList.toggle("is-invalid", !el.checkValidity());
  };

  document.querySelectorAll("form.needs-validation").forEach((form) => {
    form.addEventListener("submit", (event) => {
      if (!form.checkValidity()) {
        event.preventDefault();
        event.stopPropagation();
        form.querySelectorAll("input, select, textarea").forEach(refresh);
        const first = form.querySelector(":invalid");
        if (first) first.focus();
        return;
      }
      // Stop accidental double submits (two reviews, two uploads).
      const button = form.querySelector("button[type=submit]");
      if (button) setTimeout(() => { button.disabled = true; button.setAttribute("aria-busy", "true"); }, 0);
    });
    form.addEventListener("input", (e) => e.target.matches("input, select, textarea") && containerOf(e.target)?.classList.contains("is-invalid") && refresh(e.target));
    form.addEventListener("change", (e) => e.target.matches("input, select, textarea") && containerOf(e.target)?.classList.contains("is-invalid") && refresh(e.target));
  });
  // Back/forward cache can restore a page with its submit button still disabled.
  window.addEventListener("pageshow", () => {
    document.querySelectorAll("button[type=submit][aria-busy]").forEach((b) => { b.disabled = false; b.removeAttribute("aria-busy"); });
  });

  // ---------- small behaviours driven by data-attributes ----------
  document.querySelectorAll("[data-autosubmit]").forEach((el) => el.addEventListener("change", () => el.form && el.form.requestSubmit()));

  document.querySelectorAll("form[data-confirm]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      if (!window.confirm(form.dataset.confirm)) { event.preventDefault(); event.stopImmediatePropagation(); }
    });
  });

  document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => history.back()));

  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.querySelector(btn.dataset.togglePassword);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.firstElementChild.className = show ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
    });
  });

  // ---------- photo picker: size check + live preview ----------
  document.querySelectorAll("input[type=file][data-preview]").forEach((input) => {
    const preview = document.querySelector(input.dataset.preview);
    const maxBytes = Number(input.dataset.maxMb || 5) * 1024 * 1024;
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.setCustomValidity("");
      if (!file) return;
      if (file.size > maxBytes) {
        input.setCustomValidity("Too large");
        input.value = "";
        alert(`That photo is over ${input.dataset.maxMb || 5} MB. Please choose a smaller one.`);
        return;
      }
      if (preview) { preview.src = URL.createObjectURL(file); preview.hidden = false; }
    });
  });

  // ---------- share button ----------
  document.querySelectorAll("[data-share]").forEach((btn) => {
    const status = document.querySelector("[data-share-status]");
    btn.addEventListener("click", async () => {
      const data = { title: btn.dataset.title, url: location.href.split("#")[0] };
      try {
        if (navigator.share) { await navigator.share(data); return; }
        await navigator.clipboard.writeText(data.url);
        if (status) status.textContent = "Link copied.";
      } catch (err) {
        if (err && err.name === "AbortError") return;
        if (status) status.textContent = "Couldn't copy. Copy the address from your browser bar.";
      }
    });
  });
})();
