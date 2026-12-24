// Runs before the page is drawn, so a chosen look shows from the start. Dark is the default; only light is ever stored.
const applyTheme = () => {
  if (localStorage.getItem("theme") === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
};
applyTheme();

// The choice can change after this page was made: in another tab, or while the browser kept the page ready.
addEventListener("storage", applyTheme);
addEventListener("pageshow", applyTheme);
document.addEventListener("prerenderingchange", applyTheme);
