import { raw } from "hono/html";
import type { Child, FC } from "hono/jsx";
import type { Texts } from "./texts/index.ts";

type Section = "links" | "sources" | "settings";
const SECTIONS: { id: Section; path: string }[] = [
  { id: "links", path: "/" },
  { id: "sources", path: "/sources" },
  { id: "settings", path: "/settings" },
];

export interface Message {
  kind: "done" | "problem";
  text: string;
}

/**
 * Browsers keep the style and the script for a year, so their address has to change whenever their content does.
 * A test says what to write here.
 */
export const FILES_VERSION = "87eb9f8ef3";

/**
 * Tells the browser which pages to load before they are clicked. The tabs of the list load at once, other pages when the
 * mouse rests on their link. The links in a link's statistics never do: each reads all clicks again, and a busy link
 * would use up the database's daily limit. Loading one of Ginnel's pages never changes anything, but loading Cloudflare's log out page logs you out,
 * so it is left out. Browsers that do not know these rules ignore them.
 */
const LOAD_EARLY = JSON.stringify({
  prerender: [
    { where: { selector_matches: ".toolbar .segments a:not([aria-current])" }, eagerness: "immediate" },
    {
      where: {
        and: [
          { href_matches: "/*" },
          { not: { selector_matches: "[download], .segments a, .clicks a, .log-out, [aria-current]" } },
        ],
      },
      eagerness: "moderate",
    },
  ],
});

export const Page: FC<{
  t: Texts;
  title: string;
  section?: Section;
  email?: string;
  message?: Message | undefined;
  children?: Child;
}> = ({ t, ...props }) => (
  <>
    {/* Without this line browsers lay the page out by the rules of the 1990s. */}
    {raw("<!doctype html>")}
    <html lang={t.lang}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} · Ginnel</title>
        <link rel="icon" href={`/_/icon.svg?v=${FILES_VERSION}`} type="image/svg+xml" />
        <link rel="stylesheet" href={`/_/admin.css?v=${FILES_VERSION}`} />
        <script src={`/_/theme.js?v=${FILES_VERSION}`}></script>
        <script src={`/_/admin.js?v=${FILES_VERSION}`} defer></script>
        {props.email && <script type="speculationrules">{raw(LOAD_EARLY)}</script>}
      </head>
      {/* The script shows these. It has no texts of its own, so it speaks the language of the page. */}
      <body
        class={props.email ? "app" : "plain-page"}
        data-copied={t.frame.copied}
        data-copy-refused={t.frame.copyRefused}
        data-login-ended={t.frame.loginEnded}
        data-log-in={t.frame.logIn}
        data-login-ended-next={t.frame.loginEndedNext}
      >
        <a class="skip" href="#main">
          {t.frame.skip}
        </a>
        <header class="side">
          <a class="brand" href="/">
            <img src={`/_/icon.svg?v=${FILES_VERSION}`} width="24" height="24" alt="" />
            <span>Ginnel</span>
          </a>
          {props.email && (
            <>
              <nav aria-label={t.frame.sections}>
                {SECTIONS.map((section) => (
                  <a href={section.path} aria-current={section.id === props.section ? "page" : undefined}>
                    <i class={`icon ${section.id}`} />
                    {t.frame[section.id]}
                  </a>
                ))}
              </nav>
              <div class="who">
                <span>{props.email}</span>
                <button
                  type="button"
                  class="theme quiet"
                  data-toggle-theme
                  aria-label={t.frame.look}
                  title={t.frame.look}
                  hidden
                >
                  <i class="icon" />
                </button>
                {/* Cloudflare Access answers this address itself, on every hostname it protects. */}
                <a class="log-out" href="/cdn-cgi/access/logout">
                  <i class="icon" />
                  <span>{t.frame.logOut}</span>
                </a>
              </div>
            </>
          )}
        </header>
        <main id="main" tabindex={-1}>
          {props.message && (
            <p class={`message ${props.message.kind}`} role={props.message.kind === "problem" ? "alert" : "status"}>
              {props.message.text}
            </p>
          )}
          {props.children}
        </main>
      </body>
    </html>
  </>
);

/** A link's name. The slash in front shows that it is part of an address. */
export const Name: FC<{ name: string; state?: string }> = ({ name, state }) => (
  <span class={`name ${state ?? "active"}`}>
    <span aria-hidden="true">/</span>
    {name}
  </span>
);

/** Shown only when scripts run; without them the address can still be selected by hand. "label" says what is copied. */
export const CopyButton: FC<{ t: Texts; text: string; label: string; class?: string }> = (props) => (
  <button type="button" class={`copy ${props.class ?? "quiet"}`} data-copy={props.text} aria-label={props.label} hidden>
    <i class="icon" />
    <span>{props.t.frame.copy}</span>
  </button>
);

/** One small bar per number. A number of 0 is a flat line. */
export const Bars: FC<{ values: readonly number[] }> = ({ values }) => {
  const highest = Math.max(...values, 1);
  const shapes = values.map((value, index) => {
    const left = index * 10;
    if (value === 0) return `M${left} 27h8v1h-8z`;
    const top = 28 - Math.max(6, (value / highest) * 28);
    return `M${left} 28V${(top + 4).toFixed(1)}a4 4 0 0 1 8 0V28z`;
  });
  return (
    <svg class="bars" viewBox={`0 0 ${values.length * 10 - 2} 28`} aria-hidden="true">
      <path d={shapes.join("")} />
    </svg>
  );
};
