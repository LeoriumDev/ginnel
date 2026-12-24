// The pages work without this file. It adds copy buttons, "select all", sorting without a button, and light and dark.
for (const button of document.querySelectorAll("[data-copy]")) {
  button.hidden = false;
  const label = button.ariaLabel;
  const words = button.querySelector("span");
  let timer;
  const show = (text) => {
    // Screen readers read the label instead of the text, so both change.
    words.textContent = button.ariaLabel = text;
    button.classList.toggle("copied", text === "Copied");
    clearTimeout(timer);
    timer = setTimeout(() => {
      words.textContent = "Copy";
      button.ariaLabel = label;
      button.classList.remove("copied");
    }, 2000);
  };
  button.addEventListener("click", () => {
    navigator.clipboard.writeText(button.dataset.copy).then(
      () => show("Copied"),
      () => show("Not allowed"),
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
    const device = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const next = (localStorage.getItem("theme") ?? device) === "dark" ? "light" : "dark";
    // Choosing what the device uses anyway goes back to following the device.
    if (next === device) localStorage.removeItem("theme");
    else localStorage.setItem("theme", next);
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
