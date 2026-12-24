// Runs before the page is drawn, so a chosen look shows from the start. Without a choice, the device decides.
const applyTheme = () => {
  const chosen = localStorage.getItem("theme");
  if (chosen) document.documentElement.dataset.theme = chosen;
  else delete document.documentElement.dataset.theme;
};
applyTheme();

// The choice can change after this page was made: in another tab, or while the browser kept the page ready.
addEventListener("storage", applyTheme);
addEventListener("pageshow", applyTheme);
document.addEventListener("prerenderingchange", applyTheme);
