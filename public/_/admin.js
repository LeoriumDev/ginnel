// The pages work without this file. It adds copy buttons, "select all", sorting without a button, light and dark, and a
// message when a form could not be sent. It also prepares images for QR codes. The texts it shows come from the page, which knows the language.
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

/** Draws a chosen file into a square of 128 pixels, as large as it fits, because the Worker takes nothing larger. */
async function toSquare(file) {
  const picture = new Image();
  // The page's rules allow images from "data:" addresses, but not from the shorter "blob:" ones.
  picture.src = await new Promise((done, failed) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => done(reader.result));
    reader.addEventListener("error", () => failed(new Error("The file cannot be read.")));
    reader.readAsDataURL(file);
  });
  await picture.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  // Some browsers give an SVG without a size a width of 0.
  const [wide, high] = [picture.naturalWidth || 1, picture.naturalHeight || 1];
  const scale = 128 / Math.max(wide, high);
  pen.drawImage(picture, 64 - (wide * scale) / 2, 64 - (high * scale) / 2, wide * scale, high * scale);
  if (!pen.getImageData(0, 0, 128, 128).data.some(Boolean)) throw new Error("Nothing was drawn.");
  return canvas.toDataURL("image/png").split(",")[1];
}

const design = document.querySelector("form[data-plain]");
if (design) {
  const { dark, light, image, file, no_image: none } = design.elements;
  const preview = document.querySelector(".design img");
  const save = design.querySelector("button");
  const saved = image.value;
  const show = () => {
    const picture = none.checked ? "" : image.value;
    const code = (picture ? design.dataset.withImage : design.dataset.plain)
      .replaceAll(/#[0-9a-f]{6}/g, (color) => (color === "#000000" ? dark.value : light.value))
      .replace("base64,AAAA", `base64,${picture}`);
    preview.src = `data:image/svg+xml,${encodeURIComponent(code)}`;
  };
  // The small PNG is sent instead of the file, in the field of the image the page already had.
  file.name = "";
  file.addEventListener("change", async () => {
    file.setCustomValidity("");
    image.value = saved;
    if (file.files.length > 0) {
      save.disabled = true;
      try {
        image.value = await toSquare(file.files[0]);
        none.checked = false;
      } catch {
        file.setCustomValidity(design.dataset.unreadable);
        file.reportValidity();
      }
      save.disabled = false;
    }
    show();
  });
  none.addEventListener("change", () => {
    file.value = "";
    file.setCustomValidity("");
    image.value = saved;
    show();
  });
  for (const color of [dark, light]) color.addEventListener("input", show);
  show();
}

// The Worker's PNG has no image in the middle. The browser can draw the whole code, and then that is downloaded. If it
// cannot, the link keeps its address, and the words that say what is missing in that file come back.
const png = document.querySelector("[data-draw]");
if (png) {
  const missing = png.closest(".qr").querySelector("[data-without-script]");
  png.addEventListener("click", () => {
    missing.hidden = false;
    const canvas = document.createElement("canvas");
    // At least 1000 pixels, and every square equally wide.
    canvas.width = png.dataset.draw * Math.ceil(1000 / png.dataset.draw);
    canvas.height = canvas.width;
    const pen = canvas.getContext("2d");
    pen.imageSmoothingQuality = "high";
    pen.drawImage(document.querySelector(".qr img"), 0, 0, canvas.width, canvas.width);
    if (pen.getImageData(0, 0, 1, 1).data[3] === 0) return;
    png.href = canvas.toDataURL("image/png");
    missing.hidden = true;
  });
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
