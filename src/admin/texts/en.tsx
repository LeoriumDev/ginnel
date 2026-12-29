import { formatsFor } from "../format.ts";

// British dates put the day first and need no comma.
const format = formatsFor("en", "en-GB");
const { number } = format;
const links = (count: number): string => (count === 1 ? "1 link" : `${number(count)} links`);

/**
 * Every text of the admin pages, grouped by page. The other languages have the type of this object, so a text that is
 * missing there is an error of the type check. A text with a value in it is a function, also if the value is only a
 * link, because each language has its own order of words.
 */
export const en = {
  /** For the "lang" of the page, which decides how it is read aloud and which letters a browser draws. */
  lang: "en",
  format,

  /** What surrounds every page, and what the script in public/_/admin.js shows. */
  frame: {
    skip: "Skip to content",
    sections: "Sections",
    links: "Links",
    sources: "Sources",
    settings: "Settings",
    look: "Switch between light and dark",
    logOut: "Log out",
    copy: "Copy",
    copied: "Copied",
    copyRefused: "Not allowed",
    loginEnded: "Your login ended before this was confirmed as saved. What you typed is still here. ",
    /** A link between the text before and the one after. */
    logIn: "Log in",
    loginEndedNext: " in a new tab, then come back and press the button again.",
  },

  /** Shown after something was done. The names are part of addresses. */
  done: {
    created: "Link created.",
    repeated: "This form already created the link below.",
    saved: "Changes saved.",
    active: "The link works again.",
    deleted: "Link deleted. It keeps its name, and you can bring it back at any time.",
    blocked: "Link blocked. It stops at once.",
    bulk: "Done.",
    settings: "Settings saved.",
    merged: "Settings saved. Some others were changed elsewhere since; the page shows the current values.",
    collection: "Collection saved.",
    added: "Source added.",
    removed: "Source removed. Its old numbers stay.",
  },

  nameProblems: {
    empty: "Enter a name.",
    long: "The name can have at most 100 characters.",
    characters:
      "The name can use the letters a to z, digits and “-” between them. Use “/” for folders, as in docs/setup.",
    reserved: "This name is used by the system. Names cannot be, or start with, “q/” or “cdn-cgi/”.",
  },

  destinationProblems: {
    empty: "Enter the address the link should lead to.",
    long: "The address is too long. The limit is 4,096 characters.",
    invalid: "This is not a complete web address. An example is https://example.com/page.",
    scheme: "Only addresses that start with http:// or https:// are allowed.",
    login: "Remove the user name or password from the address. Such addresses are often used to deceive people.",
    loop: "This address belongs to this link shortener itself, so the link would lead back here.",
  },

  problems: {
    note: "The note can have at most 1,000 characters.",
    taken: "Another link has or once had this name. Names are never given to a second link.",
    stale:
      "Someone changed this link after you opened the page, so nothing was saved. The page now shows the current values.",
    /** Before the values that were typed, one in each line. */
    yours: "Your version was:",
    passedAll: "Pass on every value visitors add after “?”: yes",
    passedCampaign: "Pass on every value visitors add after “?”: no",
    formUsed: "This form was already used for a different link. Check the values and send it again.",
    noRandomName: "No free random name was found. Try again, or choose a name.",
    changedSince: "This change was saved, but the link was changed again since. The page shows the current values.",
    collection: "The name of a collection can have at most 50 characters.",
    collectionStale: (chosen: string) =>
      `Not saved: the collection was changed elsewhere since. The page shows it as it is now. You chose “${chosen}”.`,
    changedMeanwhile:
      "One of these links was changed or is gone, so nothing was changed just now. Check the list and select them again.",
    nothingSelected: "Select at least one link first.",
    source: "A source can use the letters a to z, digits and “-”, at most 32 characters.",
    timeZone: "This time zone is not known. An example is Asia/Taipei.",
    manyRequests: (requests: number, counted: number, limit: number) =>
      `About ${number(requests)} requests today. Clicks are counted up to about ${number(counted)}. On the free plan all links stop at ${number(limit)}, until midnight UTC.`,
    tooManyRequests: (requests: number, limit: number) =>
      `About ${number(requests)} requests today. Clicks are not counted any more today, to keep the links working. On the free plan all links stop at ${number(limit)}, until midnight UTC.`,
  },

  /** Pages with nothing but a message. */
  problemPages: {
    notChecked: {
      title: "Try again in a moment",
      text: "Your login could not be checked, because Cloudflare did not answer.",
    },
    notOwner: {
      title: "No access",
      text: "You are logged in, but this address is not in the OWNER_EMAILS setting.",
    },
    noLogin: {
      title: "No access",
      text: "This page needs a login through Cloudflare Access. If you did not see a login page, Access does not protect this address yet.",
    },
    notSent: { title: "Not sent", text: "This request did not come from the admin page." },
    badForm: { title: "Not saved", text: "The form was incomplete. Go back, reload the page and try again." },
    notFound: { title: "Page not found", text: "Nothing is here." },
    broken: {
      title: "Something went wrong",
      text: "Nothing may have been saved. Go back, reload the page and check before trying again.",
    },
  },

  states: { active: "Active", deleted: "Deleted", blocked: "Blocked" },

  collection: {
    label: "Collection",
    hint: "choose one or type a new name; leave empty for none",
    save: "Save collection",
  },

  list: {
    title: "Links",
    newLink: "New link",
    url: "Where should it lead?",
    name: "Name",
    nameHint: "leave empty for a random one",
    note: "Note",
    noteHint: "only you see it",
    cancel: "Cancel",
    create: "Create link",
    tabs: "Show links that are",
    search: "Search",
    allCollections: "All collections",
    sort: "Sort by",
    newest: "Newest",
    changed: "Last changed",
    byName: "Name",
    noLinks: "No links yet",
    noLinksHint: "A short link leads to a long address, and you can change where it leads at any time.",
    none: { active: "No active links", deleted: "No deleted links", blocked: "No blocked links" },
    noMatch: "No links match",
    noMatchHint: "Try another word, or look under the other two tabs.",
    selectPage: "Select all links on this page",
    selectAll: "Select all",
    select: (name: string) => `Select ${name}`,
    copy: (name: string) => `Copy ${name}`,
    link: "Link",
    created: "Created",
    clicks: "Clicks, 7 days",
    selected: "Selected links",
    collect: "Put into a collection",
    continue: "Continue",
    pages: "Pages",
    previous: "Previous",
    page: (page: number, pages: number) => `Page ${page} of ${pages}`,
    next: "Next",
  },

  /** What can be done with several links at once. */
  bulk: {
    restore: {
      label: "Make active",
      title: (count: number) => `Make active ${links(count)}`,
      question: (count: number) => `Make active ${links(count)}?`,
      effect: "They will redirect again.",
    },
    delete: {
      label: "Delete",
      title: (count: number) => `Delete ${links(count)}`,
      question: (count: number) => `Delete ${links(count)}?`,
      effect: "Visitors will see “This link does not exist”. You can bring them back at any time.",
    },
    block: {
      label: "Block",
      title: (count: number) => `Block ${links(count)}`,
      question: (count: number) => `Block ${links(count)}?`,
      effect: "Visitors will see “This link was blocked”. Use this for dangerous links.",
    },
    more: (count: number) => `and ${number(count)} more`,
    collect: (count: number) => `Put ${links(count)} into a collection`,
    different:
      "These links are in different collections. Saving moves all of them, and an empty field takes all of them out.",
  },

  link: {
    copy: "Copy the short link",
    open: "Open",
    url: "Leads to",
    /** Between two names or two numbers in a line. */
    comma: ", ",
    /** The old names follow in the same line. Chinese has no space there. */
    oldNames: "Old names that still work: ",
    oldNamesReserved: "Old names, also reserved: ",
    share: "Share",
    qr: (address: string) => `QR code for ${address}`,
    svg: "SVG for print",
    png: "PNG",
    print: (centimeters: string) =>
      `Print it at least ${centimeters} cm wide, dark on light, and scan a test print first. Visits through the code are counted separately.`,
    places: "One address per place you share it",
    noSources: () => (
      <>
        <a href="/sources">Add your sources</a>, such as youtube or discord, to see which one brings the clicks.
      </>
    ),
    copyFor: (source: string) => `Copy the address for ${source}`,
    edit: "Edit",
    name: "Name",
    nameHint: "the old name keeps working",
    note: "Note",
    passAll: "Pass on every value visitors add after “?”",
    passAllHint: () => (
      <>
        Otherwise only campaign values (<code>utm_…</code>) reach the page. Values you set yourself can never be
        replaced.
      </>
    ),
    save: "Save changes",
    delete: "Delete",
    block: "Block as dangerous",
    unblock: "Unblock",
    restore: "Bring back",
    keepsName: "Deleted and blocked links keep their name, so nobody can take over a printed address.",
    history: "History",
    when: "When",
    ledTo: "Led to",
    state: "State",
    passedAll: "Passes all “?…” values on",
    longHistory: "Only the last 100 changes are shown. A backup contains all of them.",
  },

  /** The page for the design of the QR codes, and what a link's page says about it. */
  design: {
    title: "QR code design",
    lead: "All links share one design. Codes that are already printed keep working, whatever you choose here.",
    preview: "Preview",
    previewOf: "An example code with this design",
    example: "This example leads to no link.",
    afterSaving: "JavaScript is off, so the preview changes only after saving.",
    dark: "Squares",
    darkHint: "the dark color",
    light: "Background",
    lightHint: "much lighter",
    image: "Image in the middle",
    imageHint: "simple shapes work best; rings are often refused",
    onlyPng: "JavaScript is off, so the image has to be a PNG of at most 128 × 128 pixels.",
    unreadable: "This file cannot be opened as an image. Try a PNG, JPEG, WebP or SVG.",
    noImage: "No image",
    save: "Save design",
    reset: "Back to plain black",
    saveHint:
      "Saving an image first tests codes of all sizes. If Cloudflare shows an error page instead, nothing was saved. Wait a moment and try again, or use only colors.",
    noHistory: "The history of a link does not show changes of the design.",
    refused: (reason: string) => `Not saved. ${reason}`,
    /** Why a design was refused, and what helps. */
    reasons: {
      color: "Choose two colors, written like #1a2b3c.",
      "light-on-dark":
        "The squares must be darker than the background. Many phones cannot read it the other way around.",
      contrast: "The two colors are too similar. Choose darker squares or a lighter background.",
      "image-is-code":
        "The image is a QR code itself, so a phone could open that one. Choose another image, or only colors.",
      "image-is-corner":
        "The image has a ring with something in it. Phones confuse that with the corners of a QR code. Choose an image without the ring, another one, or only colors.",
      unreadable: "A test code with this image could not be read. Choose a simpler image, or only colors.",
      "too-large": "The image file is too large. It can have at most 67,000 bytes.",
      "not-png": "The image file is not a PNG.",
      size: "The image is too large. It can have at most 128 × 128 pixels.",
      kind: "This kind of PNG does not work here. Save it again in full color with 8 bits, not interlaced.",
      damaged: "The image file is damaged. Save it again, or choose another one.",
    },
    /** On the page of a link. */
    change: "Change how all codes look",
    plainSvg: "Plain SVG",
    plainPng: "Plain PNG",
    pngWithoutImage: "This PNG has the colors but not the image. The SVG has both.",
  },

  statistics: {
    title: "Clicks",
    range: "Range",
    ranges: { "7": "7 days", "28": "28 days", "90": "90 days", all: "All time" },
    otherDays: "Other days",
    from: "From",
    to: "To",
    show: "Show",
    off: "Counting is turned off in the settings. These are older numbers.",
    only: "Only",
    filter: (part: string, value: string) => `${part}: ${value} ×`,
    removeFilter: "Show the others again",
    noMatch: "No clicks match this choice.",
    noClicks: "Once people open the link, their days, countries and devices appear here.",
    total: (clicks: number) => (
      <>
        <strong>{number(clicks)}</strong> {clicks === 1 ? "click" : "clicks"}
      </>
    ),
    average: (clicks: number) => (
      <>
        <strong>{number(clicks)}</strong> a day on average
      </>
    ),
    best: (clicks: number, day: string) => (
      <>
        <strong>{number(clicks)}</strong> on the best day, {day}
      </>
    ),
    throughQr: (clicks: number) => (
      <>
        <strong>{number(clicks)}</strong> through the QR code
      </>
    ),
    /** What a bar of the chart stands for. "Day", "Week" and "Month" are also values in addresses. */
    units: {
      Day: {
        name: "Day",
        tab: "Days",
        chart: (highest: number) => `Clicks per day. The highest is ${highest}. The table below has every number.`,
      },
      Week: {
        name: "Week",
        tab: "Weeks",
        chart: (highest: number) => `Clicks per week. The highest is ${highest}. The table below has every number.`,
      },
      Month: {
        name: "Month",
        tab: "Months",
        chart: (highest: number) => `Clicks per month. The highest is ${highest}. The table below has every number.`,
      },
    },
    unit: "Add up by",
    weekOf: (day: string) => `Week of ${day}`,
    bar: (label: string, clicks: number) => `${label}: ${number(clicks)}`,
    table: "Show as a table",
    clicks: "Clicks",
    more: (count: number) => `${count} more`,
    source: "Source",
    noTag: "No tag",
    unknownTag: "Unknown tag",
    country: "Country",
    unknownCountry: "Unknown",
    tor: "Tor network",
    device: "Device",
    devices: { phone: "Phone", tablet: "Tablet", desktop: "Desktop", other: "Other" },
    via: "Opened through",
    vias: { link: "Short link", qr: "QR address" },
    nameUsed: "Name used",
    /** Visits that are not counted as clicks. */
    kinds: { preview: "Link previews", bot: "Bots", prefetch: "Loaded in advance by a browser" },
    notIncluded: (kinds: string) => `Not included: ${kinds}.`,
    limits: "What these numbers cannot tell you",
    limitsList: (timeZone: string, created: string) => (
      <>
        <li>A click is one visit. The same person clicking twice counts twice.</li>
        <li>
          Bots that pretend to be a person are counted as people, and anyone can open a link many times on purpose.
        </li>
        <li>A few clicks can be missing if the database was busy.</li>
        <li>
          “QR address” means the address inside the code was opened. Someone may have copied it instead of scanning.
        </li>
        <li>
          Days and hours follow the time zone {timeZone}. This link was created on {created}.
        </li>
        <li>YouTube, Google Analytics and others count differently, so their numbers will not match.</li>
      </>
    ),
  },

  sources: {
    title: "Sources",
    lead: () => (
      <>
        A source is a place where you share links. Each link then gets one address per source, such as{" "}
        <code>?tag=discord</code>, and its page shows which one brought the clicks.
      </>
    ),
    name: "New source",
    nameHint: "letters, digits and “-”",
    add: "Add source",
    none: "No sources yet. Common ones are youtube, discord, instagram and newsletter.",
    remove: "Remove",
    removeOne: (source: string) => `Remove ${source}`,
    hint: "Tags that are not on this list are counted together as “Unknown tag”. That way strangers cannot invent a source. Removing a source keeps its old numbers.",
  },

  settings: {
    title: "Settings",
    statistics: "Statistics",
    basic: "Basic",
    basicHint: "Daily counts per link: country, kind of device, your sources, and whether the QR address was used.",
    off: "Off",
    offHint:
      "Nothing about visits to a link is stored. Numbers you already have stay. Only the total of all requests is still estimated.",
    timeZone: "Time zone",
    timeZoneHint: "decides when a day starts, for new clicks only",
    randomLength: "Length of random names",
    randomLengthHint: (shortest: number, longest: number) =>
      `${shortest} to ${longest} characters. Short ones are easier to guess`,
    plan: "Cloudflare plan",
    planHint: "of the account Ginnel runs in",
    free: "Free",
    paid: "Workers Paid",
    searchEngines: "Search engines",
    searchEnginesHint: "may they list your short links?",
    hide: "Ask them not to",
    show: "Allow it",
    language: "Language",
    languageHint: "of these pages, not of what visitors see",
    automatic: "Automatic, from your browser",
    save: "Save settings",
    requests: "Today’s requests",
    requestsPaid: (requests: number) => (
      <>
        About <strong>{number(requests)}</strong> since midnight UTC.
      </>
    ),
    requestsFree: (requests: number, counted: number, limit: number) => (
      <>
        About <strong>{number(requests)}</strong> since midnight UTC. On the free plan, clicks are counted up to about{" "}
        {number(counted)} requests today, and all links stop at {number(limit)}, until the next midnight UTC.
      </>
    ),
    backup: "Backup",
    backupText: () => (
      <>
        In the project folder, <code>npm run backup</code> saves every link, its history and all counts to a file. A
        backup on the same account does not help if the account is lost, so keep the file somewhere else.
      </>
    ),
  },

  /** The level "Full" in the settings, and what a link's page shows with it. */
  details: {
    full: "Full",
    fullHint:
      "Also the time of day, operating system, browser and referring site, each added up on its own. Anyone can invent a referring site, so strangers can put the name of one into your statistics.",
    privacy: () => (
      <>
        Basic and Full only add up numbers for each day and store nothing about a single visit. But on a link that is
        opened once a day, those numbers describe that one visit.{" "}
        <a href="https://github.com/LeoriumDev/ginnel/blob/main/docs/privacy.md">What is stored</a>
      </>
    ),
    level: "Level",
    rows: "Rows per click",
    until: "Requests counted a day, free plan",
    costs: (limit: number, counted: number) =>
      `The free plan of Cloudflare allows ${number(limit)} written rows a day. After that all links stop until midnight UTC, so Ginnel stops counting at about ${number(counted)}. The paid plan has no daily limit.`,
    requestsOff: (requests: number, limit: number) => (
      <>
        About <strong>{number(requests)}</strong> since midnight UTC. On the free plan, all links stop at{" "}
        {number(limit)}, until the next midnight UTC.
      </>
    ),
    requestsStopped: (requests: number, limit: number) => (
      <>
        About <strong>{number(requests)}</strong> since midnight UTC. Clicks are not counted any more today, to keep the
        links working. On the free plan, all links stop at {number(limit)}, until the next midnight UTC.
      </>
    ),
    manyRequestsOff: (requests: number, limit: number) =>
      `About ${number(requests)} requests today. On the free plan all links stop at ${number(limit)}, until midnight UTC.`,

    hour: "Time of day",
    system: "System",
    browser: "Browser",
    site: "Referring site",
    other: "Other",
    inApp: "Inside an app",
    noSite: "None named",
    unknownSite: "Not recognized",
    /** Which clicks a card is about. Details can be missing for some of them. */
    basis: (counted: number, clicks: number) =>
      counted < clicks
        ? `${number(counted)} of ${number(clicks)} clicks`
        : `${number(counted)} ${counted === 1 ? "click" : "clicks"}`,
    firstCounted: (day: string) =>
      `For this link, time of day, systems, browsers and referring sites were first counted on ${day}.`,
    chart: (highest: number) =>
      `Clicks per hour of the day. The highest is ${highest}. The table below has every number.`,
    mostSites: (count: number) => `Only the ${number(count)} most common sites are shown.`,
    turnOn: () => (
      <>
        Time of day, systems, browsers and referring sites are not counted. Choose the level Full in the{" "}
        <a href="/settings">settings</a> to count them from then on.
      </>
    ),
    waiting: "Time of day, systems, browsers and referring sites appear here after the next click.",
    turnedOff:
      "Time of day, systems, browsers and referring sites are turned off in the settings. These are older numbers.",
    none: "On these days, no time of day, system, browser or referring site was counted.",
    notWithFilter:
      "Time of day, systems, browsers and referring sites are hidden while only some clicks are shown. Each is counted on its own, so nobody can tell which of them belong together.",
    lastDays: (days: number) =>
      `Time of day, systems, browsers and referring sites are only shown for the last ${number(days)} days of this range.`,
    limitsList: () => (
      <>
        <li>Many iPads say that they are a Mac, and some browsers, such as Brave, say that they are Chrome.</li>
        <li>
          Many apps and websites do not say where a visitor came from. That counts as “None named”. What a browser does
          say can be invented.
        </li>
        <li>
          “Not recognized” is everything that is not an ordinary web address, and also new sites on a day that already
          has very many.
        </li>
      </>
    ),
  },
};
