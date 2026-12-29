// The pages work without this file. It adds copy buttons, "select all", sorting without a button, light and dark, and a
// message when a form could not be sent. The texts it shows come from the page, which knows the language.
const texts = document.body.dataset;
for (const button of document.querySelectorAll("[data-copy]")) {
  button.hidden = false;
  const label = button.ariaLabel;
  const words = button.querySelector("span");
  const copy = words.textContent;
  let timer;
  const show = (text, copied) => {
    // Screen readers read the label instead of the text, so both change.
    words.textContent = text;
    button.ariaLabel = text;
    button.classList.toggle("copied", copied);
    clearTimeout(timer);
    timer = setTimeout(() => {
      words.textContent = copy;
      button.ariaLabel = label;
      button.classList.remove("copied");
    }, 2000);
  };
  button.addEventListener("click", () => {
    navigator.clipboard.writeText(button.dataset.copy).then(
      () => show(texts.copied, true),
      () => show(texts.copyRefused, false),
    );
  });
}

for (const button of document.querySelectorAll("[data-without-script]")) button.hidden = true;
for (const select of document.querySelectorAll("[data-submit]")) {
  select.addEventListener("change", () => select.form.requestSubmit());
}

const toggle = document.querySelector("[data-toggle-theme]");
if (toggle) {
  toggle.hidden = false;
  toggle.addEventListener("click", () => {
    if (localStorage.getItem("theme") === "light") localStorage.removeItem("theme");
    else localStorage.setItem("theme", "light");
    applyTheme();
  });
}

const all = document.querySelector("[data-select-all]");
if (all) {
  const boxes = [...document.querySelectorAll('input[name="link"]')];
  all.closest("label").hidden = false;
  all.addEventListener("change", () => {
    for (const box of boxes) box.checked = all.checked;
  });
  for (const box of boxes) {
    box.addEventListener("change", () => {
      const count = boxes.filter((one) => one.checked).length;
      all.checked = count === boxes.length;
      all.indeterminate = count > 0 && count < boxes.length;
    });
  }
}

// Browsers make some pages before they are clicked. If that was a while ago, another tab may have changed the links since.
document.addEventListener("prerenderingchange", () => {
  const [{ activationStart }] = performance.getEntriesByType("navigation");
  if (activationStart > 10_000) location.reload();
});

// When the login has ended, Cloudflare Access answers a form with a redirect to its login page. Chrome refuses to follow
// it, because the page's rules allow forms to go to this site only. The page then stays as it is and says nothing.
// The login can also end just after saving, so this cannot promise that nothing was saved. A link's form can be sent twice
// without a second effect.
let sent;
let notice;
document.addEventListener("submit", (event) => (sent = event.target));
document.addEventListener("securitypolicyviolation", (event) => {
  if (event.effectiveDirective !== "form-action" || !sent) return;
  // A search has nothing to lose, so it can go to the login page and come back.
  if (sent.method === "get") {
    const address = new URL(sent.action);
    address.search = new URLSearchParams(new FormData(sent));
    // With a "#" part, an address that is open already would not be loaded again.
    address.hash = "";
    location.assign(address);
    return;
  }
  // "Changes saved" would contradict this one. A problem stays, because it can contain what was not saved earlier.
  document.querySelector(".message.done")?.remove();
  notice?.remove();
  notice = document.createElement("p");
  notice.className = "message problem";
  notice.role = "alert";
  const login = document.createElement("a");
  Object.assign(login, { href: "/", target: "_blank", textContent: texts.logIn });
  notice.append(texts.loginEnded, login, texts.loginEndedNext);
  // An open popover covers the rest of the page.
  (sent.matches(":popover-open") ? sent : document.querySelector("main")).prepend(notice);
  // In the middle, because on a phone the menu covers the top.
  notice.scrollIntoView({ block: "center" });
});
