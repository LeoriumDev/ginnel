import { type Context, Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import * as z from "zod";
import { identify } from "../auth/access.ts";
import { addDays, dayIn, isTimeZone } from "../clicks/day.ts";
import { addSource, countDays, listSources, readStatistics, removeSource } from "../clicks/store.ts";
import { parseSource } from "../clicks/visitor.ts";
import type { Config } from "../config.ts";
import { type DestinationProblem, parseDestination } from "../links/destination.ts";
import { parseCollection } from "../links/collection-name.ts";
import { getCollections, listCollections, setCollection } from "../links/collections.ts";
import { ID } from "../links/id.ts";
import { type NameProblem, RANDOM_LENGTH, looksRandom, parseName, randomName } from "../links/name.ts";
import {
  type Link,
  type NewChange,
  SORTS,
  PAGE_SIZE,
  type Search,
  getChange,
  getHistory,
  getLink,
  getLinks,
  saveChanges,
  searchLinks,
} from "../links/store.ts";
import { makeCode, toPng, toSvg } from "../qr/qr.ts";
import { LONGEST_NOTE, LONGEST_URL, VALUES, type Values, sameValues } from "../links/values.ts";
import {
  SETTING_KEYS,
  type SettingValues,
  type Settings,
  readSettings,
  saveSettings,
  toSettings,
  toValues,
} from "../settings.ts";
import { requestsToday } from "../usage.ts";
import type { Message } from "./layout.tsx";
import { type EditInput, LinkPage, RANGES, fileName } from "./link-page.tsx";
import { ACTIONS, BulkPage, CollectPage, LinksPage, type NewLinkInput } from "./links-page.tsx";
import { ProblemPage, SettingsPage, SourcesPage, usageMessage } from "./other-pages.tsx";

interface AdminContext {
  config: Config;
  db: D1Database;
  keys: JWTVerifyGetKey;
  now: () => Date;
  randomBytes: (count: number) => Uint8Array;
  newId: () => string;
}

type Env = { Bindings: AdminContext; Variables: { email: string } };

const id = z.string().regex(ID);
const text = (longest: number) => z.string().trim().max(longest);
/** Browsers send a line break as two characters but count it as one. The length is checked with a clear message. */
const note = z.string().transform((value) => value.replaceAll("\r\n", "\n").trim());
const NOTE_PROBLEM = "The note can have at most 1,000 characters.";

const DONE: Record<string, string> = {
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
};

const NAME_PROBLEM: Record<NameProblem, string> = {
  empty: "Enter a name.",
  long: "The name can have at most 100 characters.",
  characters:
    "The name can use the letters a to z, digits and “-” between them. Use “/” for folders, as in docs/setup.",
  reserved: "This name is used by the system. Names cannot be, or start with, “q/” or “cdn-cgi/”.",
};

const DESTINATION_PROBLEM: Record<DestinationProblem, string> = {
  empty: "Enter the address the link should lead to.",
  long: "The address is too long. The limit is 4,096 characters.",
  invalid: "This is not a complete web address. An example is https://example.com/page.",
  scheme: "Only addresses that start with http:// or https:// are allowed.",
  login: "Remove the user name or password from the address. Such addresses are often used to deceive people.",
  loop: "This address belongs to this link shortener itself, so the link would lead back here.",
};

const REFUSED: Record<string, string> = {
  taken: "Another link has or once had this name. Names are never given to a second link.",
  stale:
    "Someone changed this link after you opened the page, so nothing was saved. The page now shows the current values.",
};

export const admin = new Hono<Env>();

admin.use(async (c, next) => {
  c.header("cache-control", "no-store");
  c.header(
    "content-security-policy",
    "default-src 'none'; style-src 'self'; script-src 'self' 'inline-speculation-rules'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  c.header("x-content-type-options", "nosniff");
  c.header("x-frame-options", "DENY");
  c.header("referrer-policy", "same-origin");
  c.header("cross-origin-opener-policy", "same-origin");
  c.header("cross-origin-resource-policy", "same-origin");
  c.header("strict-transport-security", "max-age=31536000");

  const identity = await identify(c.req.raw, c.env.config, c.env.keys);
  if ("refused" in identity) {
    if (identity.refused === "unavailable") {
      return c.html(
        <ProblemPage
          title="Try again in a moment"
          text="Your login could not be checked, because Cloudflare did not answer."
        />,
        503,
      );
    }
    const reason =
      identity.refused === "person"
        ? "You are logged in, but this address is not in the OWNER_EMAILS setting."
        : "This page needs a login through Cloudflare Access. If you did not see a login page, Access does not protect this address yet.";
    return c.html(<ProblemPage title="No access" text={reason} />, 403);
  }
  c.set("email", identity.email);

  // Browsers always say where a form was sent from. Other websites must not be able to press buttons here.
  if (
    c.req.method !== "GET" &&
    c.req.method !== "HEAD" &&
    c.req.header("origin") !== `https://${c.env.config.ADMIN_HOST}`
  ) {
    return c.html(<ProblemPage title="Not sent" text="This request did not come from the admin page." />, 403);
  }
  await next();
  return undefined;
});

// --- All links

const SearchQuery = z.object({
  text: text(LONGEST_URL).catch(""),
  state: z.enum(["active", "deleted", "blocked"]).catch("active"),
  collection: z
    .string()
    .catch("")
    .transform((value) => parseCollection(value) ?? ""),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS]).catch("newest"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

async function linksPage(
  c: Context<Env>,
  options: { message?: Message; input?: NewLinkInput; status?: 200 | 400 | 409 } = {},
) {
  const { db, now, config, newId } = c.env;
  let search: Search = SearchQuery.parse(c.req.query());
  const [found, settings, requests, collections] = await Promise.all([
    searchLinks(db, search, config.LINK_HOST),
    readSettings(db),
    requestsToday(db, now()),
    listCollections(db),
  ]);
  let { links, total, counts } = found;
  if (links.length === 0 && total > 0) {
    // The address names a page after the last one, for example because links on it were deleted.
    search = { ...search, page: Math.ceil(total / PAGE_SIZE) };
    ({ links, total, counts } = await searchLinks(db, search, config.LINK_HOST));
  }
  const today = dayIn(settings.timeZone, now());
  const week = [-6, -5, -4, -3, -2, -1, 0].map((offset) => addDays(today, offset));
  const clicks = await countDays(
    db,
    links.map((link) => link.id),
    week,
  );
  return c.html(
    <LinksPage
      email={c.var.email}
      host={config.LINK_HOST}
      message={options.message ?? done(c) ?? usageMessage(settings, requests)}
      input={options.input ?? { url: "", name: "", note: "", linkId: newId(), changeId: newId() }}
      formOpen={options.input !== undefined}
      timeZone={settings.timeZone}
      now={now()}
      search={search}
      links={links}
      collections={collections}
      total={total}
      counts={counts}
      clicks={clicks}
    />,
    options.status ?? 200,
  );
}

function done(c: Context<Env>): Message | undefined {
  const key = c.req.query("done") ?? "";
  const message = Object.hasOwn(DONE, key) ? DONE[key] : undefined;
  return message === undefined ? undefined : { kind: "done", text: message };
}

admin.get("/", (c) => linksPage(c));

// These addresses only take forms. After a login that ended, Cloudflare Access leads back to them without the form.
for (const address of ["/links", "/bulk", "/bulk/confirm", "/bulk/collect"])
  admin.get(address, (c) => c.redirect("/", 303));
for (const form of ["state", "collection"]) {
  admin.get(`/links/:id/${form}`, async (c) => {
    const link = await wantedLink(c);
    return link ? c.redirect(`/links/${link.id}`, 303) : c.notFound();
  });
}

const NewLink = z.object({ link_id: id, change_id: id, url: z.string(), name: z.string(), note });

admin.post("/links", async (c) => {
  const { db, config, newId, now, randomBytes } = c.env;
  const form = NewLink.safeParse(await c.req.parseBody());
  if (!form.success) return badForm(c);
  const input: NewLinkInput = {
    url: form.data.url,
    name: form.data.name,
    note: form.data.note,
    linkId: form.data.link_id,
    changeId: form.data.change_id,
  };
  const refuse = (problem: string, status: 400 | 409 = 400) =>
    linksPage(c, {
      message: { kind: "problem", text: problem },
      input: { ...input, linkId: newId(), changeId: newId() },
      status,
    });

  const destination = parseDestination(input.url, [config.LINK_HOST, config.ADMIN_HOST]);
  if ("problem" in destination) return refuse(DESTINATION_PROBLEM[destination.problem]);
  if (input.note.length > LONGEST_NOTE) return refuse(NOTE_PROBLEM);

  const random = input.name.trim() === "";
  const { randomLength } = await readSettings(db);
  for (let attempt = 0; attempt < 5; attempt++) {
    const parsed = parseName(random ? randomName(randomLength, randomBytes) : input.name);
    if ("problem" in parsed) return refuse(NAME_PROBLEM[parsed.problem]);
    const outcome = await saveChanges(db, [
      {
        linkId: input.linkId,
        changeId: input.changeId,
        previousId: null,
        by: c.var.email,
        at: now(),
        values: { name: parsed.name, url: destination.url, note: input.note, state: "active", pass: "utm" },
      },
    ]);
    if (outcome.ok) return c.redirect(savedAddress(input.linkId, "created", input.changeId), 303);
    // After a double click, the first try saved the link under another random name than this one.
    const saved = random && outcome.reason === "stale" ? await getChange(db, input.linkId, input.changeId) : undefined;
    if (saved && looksRandom(saved.name) && saved.url === destination.url && saved.note === input.note) {
      return c.redirect(savedAddress(input.linkId, "repeated", input.changeId), 303);
    }
    if (outcome.reason === "stale")
      return refuse("This form was already used for a different link. Check the values and send it again.", 409);
    if (!random) return refuse(REFUSED["taken"] ?? "", 409);
  }
  return refuse("No free random name was found. Try again, or choose a name.", 409);
});

// --- One link

const CHANGED_SINCE: Message = {
  kind: "problem",
  text: "This change was saved, but the link was changed again since. The page shows the current values.",
};

const day = z.iso.date().optional().catch(undefined);
const onlyValue = z.string().max(100).optional().catch(undefined);
const LinkQuery = z.object({
  range: z.enum(Object.keys(RANGES) as [keyof typeof RANGES]).catch("28"),
  from: day,
  to: day,
  unit: z.enum(["Day", "Week", "Month"]).optional().catch(undefined),
  source: onlyValue,
  country: onlyValue,
  device: onlyValue,
});

/** The days to show, with two days typed in the wrong order turned around. */
function chosenDays({ range, from, to }: z.infer<typeof LinkQuery>, today: string) {
  if (from === undefined && to === undefined) {
    return { from: range === "all" ? undefined : addDays(today, 1 - Number(range)) };
  }
  return from !== undefined && to !== undefined && from > to ? { from: to, to: from } : { from, to };
}

async function linkPage(
  c: Context<Env>,
  known: Link,
  options: { message?: Message; input?: EditInput; collection?: string; status?: 200 | 400 | 409 } = {},
) {
  const { db, config, now, newId } = c.env;
  const view = LinkQuery.parse(c.req.query());
  const [history, sources, settings, own, collections] = await Promise.all([
    getHistory(db, known.id),
    listSources(db),
    readSettings(db),
    getCollections(db, [known.id]),
    listCollections(db),
  ]);
  // The link can have changed since it was first read. The page must not mix two moments.
  const link = history.link ?? known;
  const today = dayIn(settings.timeZone, now());
  const statistics = await readStatistics(db, link.id, { ...chosenDays(view, today), today }, view);
  const code = makeCode(qrAddress(config, link));
  return c.html(
    <LinkPage
      email={c.var.email}
      host={config.LINK_HOST}
      message={options.message ?? (await savedMessage(c, link))}
      link={link}
      input={
        options.input ?? {
          name: link.name,
          url: link.url,
          note: link.note,
          passAll: link.pass === "all",
          previousId: link.change_id,
        }
      }
      changeId={newId}
      history={history}
      sources={sources}
      was={own.get(link.id) ?? ""}
      collection={options.collection ?? own.get(link.id) ?? ""}
      collections={collections}
      settings={settings}
      view={view}
      today={today}
      statistics={statistics}
      qr={{ svg: toSvg(code), smallestMillimeters: code.smallestMillimeters }}
    />,
    options.status ?? 200,
  );
}

/** Lower case on purpose: some Android apps do not open addresses that start with "HTTPS://". */
function qrAddress(config: Config, link: Link): string {
  return `https://${config.LINK_HOST}/q/${link.name}`;
}

async function wantedLink(c: Context<Env>): Promise<Link | undefined> {
  const parsed = id.safeParse(c.req.param("id"));
  return parsed.success ? getLink(c.env.db, parsed.data) : undefined;
}

/** The link under the name its page showed, although another tab may have renamed it since. */
async function shownLink(c: Context<Env>): Promise<Link | undefined> {
  const link = await wantedLink(c);
  const change = id.safeParse(c.req.query("change"));
  const shown = link && change.success ? await getChange(c.env.db, link.id, change.data) : undefined;
  return link && shown ? { ...link, name: shown.name } : link;
}

admin.get("/links/:id", async (c) => {
  const link = await wantedLink(c);
  return link ? linkPage(c, link) : c.notFound();
});

admin.get("/links/:id/qr.svg", async (c) => {
  const link = await shownLink(c);
  if (!link) return c.notFound();
  return c.body(toSvg(makeCode(qrAddress(c.env.config, link))), 200, download("image/svg+xml", fileName(link, "svg")));
});

admin.get("/links/:id/qr.png", async (c) => {
  const link = await shownLink(c);
  if (!link) return c.notFound();
  return c.body(
    await toPng(makeCode(qrAddress(c.env.config, link))),
    200,
    download("image/png", fileName(link, "png")),
  );
});

function download(type: string, name: string): Record<string, string> {
  return { "content-type": type, "content-disposition": `attachment; filename="${name}"` };
}

const Edit = z.object({
  previous_id: id,
  change_id: id,
  url: z.string(),
  name: z.string(),
  note,
  pass_all: z.literal("on").optional(),
});

admin.post("/links/:id", async (c) => {
  const { config, now } = c.env;
  const [link, form] = [await wantedLink(c), Edit.safeParse(await c.req.parseBody())];
  if (!link) return c.notFound();
  if (!form.success) return badForm(c);
  const input: EditInput = {
    url: form.data.url,
    name: form.data.name,
    note: form.data.note,
    passAll: form.data.pass_all === "on",
    previousId: form.data.previous_id,
  };
  const refuse = (problem: string) =>
    linkPage(c, link, { message: { kind: "problem", text: problem }, input, status: 400 });

  const destination = parseDestination(input.url, [config.LINK_HOST, config.ADMIN_HOST]);
  if ("problem" in destination) return refuse(DESTINATION_PROBLEM[destination.problem]);
  if (input.note.length > LONGEST_NOTE) return refuse(NOTE_PROBLEM);
  const name = parseName(input.name);
  if ("problem" in name) return refuse(NAME_PROBLEM[name.problem]);

  return save(
    c,
    link,
    {
      linkId: link.id,
      changeId: form.data.change_id,
      previousId: form.data.previous_id,
      by: c.var.email,
      at: now(),
      values: {
        name: name.name,
        url: destination.url,
        note: input.note,
        state: link.state,
        pass: input.passAll ? "all" : "utm",
      },
    },
    "saved",
    input,
  );
});

const NewState = z.object({ previous_id: id, change_id: id, state: z.enum(["active", "deleted", "blocked"]) });

admin.post("/links/:id/state", async (c) => {
  const [link, form] = [await wantedLink(c), NewState.safeParse(await c.req.parseBody())];
  if (!link) return c.notFound();
  if (!form.success) return badForm(c);
  return save(
    c,
    link,
    {
      linkId: link.id,
      changeId: form.data.change_id,
      previousId: form.data.previous_id,
      by: c.var.email,
      at: c.env.now(),
      values: { ...valuesOf(link), state: form.data.state },
    },
    form.data.state,
  );
});

const COLLECTION_PROBLEM: Message = {
  kind: "problem",
  text: "The name of a collection can have at most 50 characters.",
};

const NewCollection = z.object({ collection: z.string(), was: z.string() });

admin.post("/links/:id/collection", async (c) => {
  const [link, form] = [await wantedLink(c), NewCollection.safeParse(await c.req.parseBody())];
  if (!link) return c.notFound();
  if (!form.success) return badForm(c);
  const { collection, was } = form.data;
  const name = parseCollection(collection);
  if (name === undefined) return linkPage(c, link, { message: COLLECTION_PROBLEM, collection, status: 400 });
  if (!(await setCollection(c.env.db, [{ id: link.id, was }], name))) {
    const message: Message = {
      kind: "problem",
      text: `Not saved: the collection was changed elsewhere since. The page shows it as it is now. You chose “${name}”.`,
    };
    return linkPage(c, link, { message, status: 409 });
  }
  return c.redirect(savedAddress(link.id, "collection", link.change_id), 303);
});

/** The ID of a link, a space, and the collection it was in. */
const collected = z
  .string()
  .transform((value) => ({ id: value.slice(0, value.indexOf(" ")), was: value.slice(value.indexOf(" ") + 1) }))
  .pipe(z.object({ id, was: z.string() }));
const Collect = z.object({ collection: z.string(), link: z.array(collected).min(1).max(50) });

admin.post("/bulk/collect", async (c) => {
  const body = await c.req.parseBody({ all: true });
  const form = Collect.safeParse({ collection: body["collection"], link: [body["link"] ?? []].flat() });
  if (!form.success) return badForm(c);
  const { collection, link } = form.data;
  const name = parseCollection(collection);
  if (name === undefined) {
    const links = await getLinks(
      c.env.db,
      link.map((one) => one.id),
    );
    return collectPage(c, links, { message: COLLECTION_PROBLEM, name: collection });
  }
  if (!(await setCollection(c.env.db, link, name))) {
    return linksPage(c, { message: CHANGED_MEANWHILE, status: 409 });
  }
  // All of them come from one list, which only shows links of one state.
  const [first] = link;
  const state = (first && (await getLink(c.env.db, first.id)))?.state ?? "active";
  return c.redirect(`/?${new URLSearchParams({ state, collection: name, done: "collection" }).toString()}`, 303);
});

async function collectPage(c: Context<Env>, links: Link[], problem?: { message: Message; name: string }) {
  const [was, collections] = [
    await getCollections(
      c.env.db,
      links.map((link) => link.id),
    ),
    await listCollections(c.env.db),
  ];
  return c.html(
    <CollectPage
      email={c.var.email}
      message={problem?.message}
      links={links}
      was={was}
      name={problem?.name}
      collections={collections}
    />,
    problem ? 400 : 200,
  );
}

async function savedMessage(c: Context<Env>, link: Link): Promise<Message | undefined> {
  const change = c.req.query("change");
  if (change === link.change_id) return done(c);
  return change !== undefined && (await getChange(c.env.db, link.id, change)) ? CHANGED_SINCE : undefined;
}

/** The message is tied to the change it is about, so an old address cannot claim something that is no longer true. */
function savedAddress(linkId: string, message: string, changeId: string): string {
  return `/links/${linkId}?done=${message}&change=${changeId}`;
}

function valuesOf(link: Link): Values {
  return Object.fromEntries(VALUES.map((key) => [key, link[key]])) as unknown as Values;
}

async function save(c: Context<Env>, link: Link, change: NewChange, message: string, input?: EditInput) {
  const outcome = await saveChanges(c.env.db, [change]);
  if (outcome.ok) return c.redirect(savedAddress(link.id, message, change.changeId), 303);
  if (outcome.reason === "taken" && input) {
    return linkPage(c, link, { message: { kind: "problem", text: REFUSED["taken"] ?? "" }, input, status: 409 });
  }
  const saved = await getChange(c.env.db, link.id, change.changeId);
  // The back button brings back a form with a used ID. Its new content was not saved, only the old.
  if (
    saved &&
    (input ? sameValues({ ...saved, state: change.values.state }, change.values) : saved.state === change.values.state)
  ) {
    return linkPage(c, link, { message: CHANGED_SINCE, status: 409 });
  }
  const pass = `Pass on every value visitors add after “?”: ${input?.passAll ? "yes" : "no"}`;
  const mine = input ? `\nYour version was:\n${input.name}\n${input.url}\n${input.note}\n${pass}` : "";
  return linkPage(c, link, { message: { kind: "problem", text: `${REFUSED["stale"]}${mine}` }, status: 409 });
}

// --- Several links at once

const actionName = z.enum(Object.keys(ACTIONS) as [keyof typeof ACTIONS]);
/** Each selected link with the change that was on the page, so a link that changed since is noticed. */
const ids = <T extends [typeof id, ...(typeof id)[]]>(shape: T) =>
  z
    .string()
    .transform((value) => value.split(" "))
    .pipe(z.tuple(shape));
const Bulk = z.object({ action: actionName.or(z.literal("collect")), link: z.array(ids([id, id])).max(50) });
const CHANGED_MEANWHILE: Message = {
  kind: "problem",
  text: "One of these links was changed or is gone, so nothing was changed just now. Check the list and select them again.",
};

admin.post("/bulk", async (c) => {
  const body = await c.req.parseBody({ all: true });
  const form = Bulk.safeParse({ action: body["action"], link: [body["link"] ?? []].flat() });
  if (!form.success) return badForm(c);
  const { action } = form.data;
  const found = await getLinks(
    c.env.db,
    form.data.link.map(([linkId]) => linkId),
  );
  const seen = new Map(form.data.link);
  if (found.length !== seen.size || found.some((link) => seen.get(link.id) !== link.change_id)) {
    return linksPage(c, { message: CHANGED_MEANWHILE, status: 409 });
  }
  const links = action === "collect" ? found : found.filter((link) => link.state !== ACTIONS[action].state);
  if (links.length === 0)
    return linksPage(c, { message: { kind: "problem", text: "Select at least one link first." }, status: 400 });
  if (action === "collect") return collectPage(c, links);
  return c.html(
    <BulkPage email={c.var.email} action={action} links={links.map((link) => ({ link, changeId: c.env.newId() }))} />,
  );
});

const BulkConfirm = z.object({
  action: actionName,
  change: z
    .array(ids([id, id, id]))
    .min(1)
    .max(50),
});

admin.post("/bulk/confirm", async (c) => {
  const { db, now } = c.env;
  const body = await c.req.parseBody({ all: true });
  const form = BulkConfirm.safeParse({ action: body["action"], change: [body["change"] ?? []].flat() });
  if (!form.success) return badForm(c);
  const { state } = ACTIONS[form.data.action];
  const links = new Map(
    (
      await getLinks(
        db,
        form.data.change.map(([linkId]) => linkId),
      )
    ).map((link) => [link.id, link]),
  );
  const changes = form.data.change.flatMap(([linkId, previousId, changeId]) => {
    const link = links.get(linkId);
    // A repeated request finds its own change here. Any other one is newer than the page.
    return link && [previousId, changeId].includes(link.change_id)
      ? [{ linkId, changeId, previousId, by: c.var.email, at: now(), values: { ...valuesOf(link), state } }]
      : [];
  });
  const saved = changes.length === form.data.change.length && (await saveChanges(db, changes)).ok;
  if (saved) return c.redirect(`/?state=${state}&done=bulk`, 303);
  return linksPage(c, { message: CHANGED_MEANWHILE, status: 409 });
});

// --- Sources and settings

admin.get("/sources", async (c) =>
  c.html(<SourcesPage email={c.var.email} message={done(c)} sources={await listSources(c.env.db)} />),
);

admin.post("/sources", async (c) => {
  const form = z.object({ name: z.string(), action: z.enum(["add", "remove"]) }).safeParse(await c.req.parseBody());
  if (!form.success) return badForm(c);
  const name = parseSource(form.data.name);
  if (name === undefined) {
    const message: Message = {
      kind: "problem",
      text: "A source can use the letters a to z, digits and “-”, at most 32 characters.",
    };
    return c.html(<SourcesPage email={c.var.email} message={message} sources={await listSources(c.env.db)} />, 400);
  }
  await (form.data.action === "add" ? addSource : removeSource)(c.env.db, name);
  return c.redirect(`/sources?done=${form.data.action === "add" ? "added" : "removed"}`, 303);
});

async function settingsPage(
  c: Context<Env>,
  message: Message | undefined,
  typed?: { settings: Settings; was: SettingValues },
) {
  const [settings, requests] = await Promise.all([readSettings(c.env.db), requestsToday(c.env.db, c.env.now())]);
  return c.html(
    <SettingsPage
      email={c.var.email}
      message={message}
      settings={typed?.settings ?? settings}
      was={typed?.was ?? toValues(settings)}
      requests={requests}
      zones={Intl.supportedValuesOf("timeZone")}
    />,
    typed ? 400 : 200,
  );
}

admin.get("/settings", (c) => settingsPage(c, done(c)));

const SettingsForm = z.object({
  statistics: z.enum(["off", "basic"]),
  time_zone: text(64),
  random_length: z.coerce.number().int().min(RANDOM_LENGTH.shortest).max(RANDOM_LENGTH.longest).transform(String),
  plan: z.enum(["free", "paid"]),
  // Missing in a tab that was opened before this setting existed.
  search_engines: z.enum(["hide", "show"]).optional(),
  details: z.enum(["off", "on"]).optional(),
  language: z.enum(["auto", "en", "zh-TW"]).optional(),
});

admin.post("/settings", async (c) => {
  const body = await c.req.parseBody();
  const form = SettingsForm.safeParse(body);
  if (!form.success) return badForm(c);
  const { time_zone, statistics } = form.data;
  const before = SETTING_KEYS.map((key) => [key, body[`was_${key}`]]).filter(([, value]) => typeof value === "string");
  const was = Object.fromEntries(before) as SettingValues;
  // Details count only after a clear yes. Choosing a level without naming them turns them off, and so does "off":
  // otherwise they would come back unasked when statistics are turned on again.
  const levelChosen = statistics !== was.statistics;
  if (levelChosen) form.data.details ??= "off";
  if (statistics === "off" && form.data.details !== undefined) form.data.details = "off";
  if (!isTimeZone(time_zone)) {
    // What the form did not send stays as it is stored.
    const stored = toValues(await readSettings(c.env.db));
    const typed = Object.fromEntries(Object.entries(form.data).filter(([, value]) => value !== undefined));
    return settingsPage(
      c,
      { kind: "problem", text: "This time zone is not known. An example is Asia/Taipei." },
      { settings: { ...toSettings({ ...stored, ...typed }), timeZone: time_zone }, was: { ...stored, ...was } },
    );
  }
  // Only what was changed in this form, so an old tab cannot turn statistics back on by accident.
  const sent = SETTING_KEYS.filter((key) => form.data[key] !== undefined);
  const changed = sent.filter((key) => form.data[key] !== was[key] || (key === "details" && levelChosen));
  await saveSettings(c.env.db, Object.fromEntries(changed.map((key) => [key, form.data[key]])));
  const stored = toValues(await readSettings(c.env.db));
  const merged = sent.some((key) => stored[key] !== form.data[key]);
  return c.redirect(`/settings?done=${merged ? "merged" : "settings"}`, 303);
});

function badForm(c: Context<Env>) {
  return c.html(
    <ProblemPage
      title="Not saved"
      text="The form was incomplete. Go back, reload the page and try again."
      email={c.var.email}
    />,
    400,
  );
}

admin.notFound((c) =>
  c.html(
    <ProblemPage title="Page not found" text="Nothing is here." {...(c.var.email ? { email: c.var.email } : {})} />,
    404,
  ),
);

admin.onError((error, c) => {
  console.error("Admin page failed:", error.message);
  return c.html(
    <ProblemPage
      title="Something went wrong"
      text="Nothing may have been saved. Go back, reload the page and check before trying again."
    />,
    500,
  );
});
