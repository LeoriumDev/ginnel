/** Pages a visitor sees instead of a redirect. */
export type Notice = "missing" | "blocked" | "unavailable" | "method";

const TEXT: Record<Notice, { title: string; body: string }> = {
  missing: {
    title: "This link does not exist",
    body: "Check the address for typing mistakes, or ask the person who shared it.",
  },
  blocked: {
    title: "This link was blocked",
    body: "The owner of this site turned it off for safety. It no longer leads anywhere.",
  },
  unavailable: {
    title: "Try again in a moment",
    body: "The link could not be looked up right now. It may still be fine.",
  },
  method: { title: "Links can only be opened", body: "This address accepts ordinary visits and nothing else." },
};

/** The picture in public/_/icon.svg, written into the page because this page loads no other files. */
const CAT =
  '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#05C49A"/><g transform="translate(11 12) scale(0.78)"><path fill="#0B0907" d="M60 28C67 15.5 77.5 5 87 0.6C89 -0.6 90.8 0.6 91.8 2.6C97 13 99.2 28 99.2 42C99.2 78 76 100 50 100C24 100 0.8 78 0.8 42C0.8 28 3 13 8.2 2.6C9.2 0.6 11 -0.6 13 0.6C22.5 5 33 15.5 40 28Q50 25.5 60 28Z"/><ellipse cx="27.5" cy="58" rx="15.5" ry="15" fill="#A4FCD6"/><ellipse cx="28.5" cy="58" rx="5" ry="11.8" fill="#0B0907"/><ellipse cx="72.5" cy="58" rx="15.5" ry="15" fill="#A4FCD6"/><ellipse cx="71.5" cy="58" rx="5" ry="11.8" fill="#0B0907"/><path fill="#A4FCD6" d="M45 74.500C45 73 46.500 72.600 50 72.600C53.500 72.600 55 73 55 74.500C55 76.500 51.500 80.500 50 80.500C48.500 80.500 45 76.500 45 74.500Z"/></g></svg>';

export function noticePage(kind: Notice): string {
  const { title, body } = TEXT[kind];
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: light dark }
  body { margin: 0; min-height: 100vh; display: grid; place-content: center; padding: 2rem; box-sizing: border-box;
         font: 1rem/1.55 system-ui, sans-serif; background: light-dark(#fafafa, #0a0a0a); color: light-dark(#525252, #b4b4b4) }
  main { max-width: 26rem; padding-bottom: 12vh }
  svg { display: block; width: 3.5rem; margin: 0 0 1.25rem }
  h1 { font-size: 1.5rem; font-weight: 600; letter-spacing: -.025em; line-height: 1.2; margin: 0 0 .6rem; text-wrap: balance;
       color: light-dark(#171717, #ededed) }
  p { margin: 0 }
</style>
<main>${CAT}<h1>${title}</h1><p>${body}</p></main>
</html>
`;
}
