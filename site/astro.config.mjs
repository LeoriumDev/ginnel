import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  // "site" is missing until the address is decided. Without it the pages work, but there is no sitemap.
  integrations: [
    starlight({
      title: "Ginnel",
      description: "The link shortener that keeps your printed links working.",
      favicon: "/pictures/icon.svg",
      customCss: ["./src/look.css"],
      // Without a frame, which would draw the window of a terminal around every command.
      expressiveCode: { defaultProps: { frame: "none" }, styleOverrides: { borderRadius: "8px" } },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/LeoriumDev/ginnel" }],
      // The names of files in docs/, without ".md".
      sidebar: [
        { label: "Start", items: ["index", "setup", "first-link"] },
        { label: "Look after it", items: ["update", "backup", "runbook", "remove"] },
        { label: "Good to know", items: ["limits", "privacy", "design"] },
      ],
    }),
  ],
});
