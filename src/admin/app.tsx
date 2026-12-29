import { type Context, Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import * as z from "zod";
import { identify } from "../auth/access.ts";
import { addDays, dayIn, isTimeZone } from "../clicks/day.ts";
import { addSource, countDays, listSources, readDetails, readStatistics, removeSource } from "../clicks/store.ts";
import { parseSource } from "../clicks/visitor.ts";
import type { Config } from "../config.ts";
import { parseDestination } from "../links/destination.ts";
import { parseCollection } from "../links/collection-name.ts";
import { getCollections, listCollections, setCollection } from "../links/collections.ts";
import { ID } from "../links/id.ts";
import { RANDOM_LENGTH, looksRandom, parseName, randomName } from "../links/name.ts";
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
import { type DesignProblem, checkDesign } from "../qr/check.ts";
import { type ImageProblem, LARGEST_FILE, cleanImage } from "../qr/image.ts";
import { type Code, type Design, isColor, makeCode, toPng, toSvg } from "../qr/qr.ts";
import { PLAIN, readDesign, saveDesign } from "../qr/store.ts";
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
import { usageToday } from "../usage.ts";
import type { Message } from "./layout.tsx";
import { type EditInput, LinkPage, RANGES, detailDays, fileName } from "./link-page.tsx";
import { ACTIONS, BulkPage, CollectPage, LinksPage, type NewLinkInput } from "./links-page.tsx";
import { QrPage } from "./qr-page.tsx";
import { ProblemPage, SettingsPage, SourcesPage, usageMessage } from "./other-pages.tsx";
import { type Texts, textsFor } from "./texts/index.ts";

interface AdminContext {
  config: Config;
  db: D1Database;
  keys: JWTVerifyGetKey;
  now: () => Date;
  randomBytes: (count: number) => Uint8Array;
  newId: () => string;
}

/** "t" holds the texts in the language of this request. */
type Env = { Bindings: AdminContext; Variables: { email: string; settings: Settings; t: Texts } };

const id = z.string().regex(ID);
const text = (longest: number) => z.string().trim().max(longest);
/** Browsers send a line break as two characters but count it as one. The length is checked with a clear message. */
const note = z.string().transform((value) => value.replaceAll("\r\n", "\n").trim());
const problem = (words: string): Message => ({ kind: "problem", text: words });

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

  // Before the login is checked, and if the settings cannot be read, only the browser says which language to use.
  const asked = c.req.header("accept-language");
  c.set("t", textsFor("auto", asked));
  const identity = await identify(c.req.raw, c.env.config, c.env.keys);
  if ("refused" in identity) {
    if (identity.refused === "unavailable") return c.html(<ProblemPage t={c.var.t} problem="notChecked" />, 503);
    const reason = identity.refused === "person" ? "notOwner" : "noLogin";
    return c.html(<ProblemPage t={c.var.t} problem={reason} />, 403);
  }
  c.set("email", identity.email);

  // Browsers always say where a form was sent from. Other websites must not be able to press buttons here.
  if (
    c.req.method !== "GET" &&
    c.req.method !== "HEAD" &&
    c.req.header("origin") !== `https://${c.env.config.ADMIN_HOST}`
  ) {
    return c.html(<ProblemPage t={c.var.t} problem="notSent" />, 403);
  }
  c.set("settings", await readSettings(c.env.db));
  c.set("t", textsFor(c.var.settings.language, asked));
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
  const { t, settings } = c.var;
  let search: Search = SearchQuery.parse(c.req.query());
  const [found, usage, collections] = await Promise.all([
    searchLinks(db, search, config.LINK_HOST),
    usageToday(db, now()),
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
      t={t}
      email={c.var.email}
      host={config.LINK_HOST}
      message={options.message ?? done(c) ?? usageMessage(t, settings, usage)}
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
  const [, message] = Object.entries(c.var.t.done).find(([key]) => key === c.req.query("done")) ?? [];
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
  const { t, settings } = c.var;
  const form = NewLink.safeParse(await c.req.parseBody());
  if (!form.success) return badForm(c);
  const input: NewLinkInput = {
    url: form.data.url,
    name: form.data.name,
    note: form.data.note,
    linkId: form.data.link_id,
    changeId: form.data.change_id,
  };
  const refuse = (words: string, status: 400 | 409 = 400) =>
    linksPage(c, {
      message: problem(words),
      input: { ...input, linkId: newId(), changeId: newId() },
      status,
    });

  const destination = parseDestination(input.url, [config.LINK_HOST, config.ADMIN_HOST]);
  if ("problem" in destination) return refuse(t.destinationProblems[destination.problem]);
  if (input.note.length > LONGEST_NOTE) return refuse(t.problems.note);

  const random = input.name.trim() === "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const parsed = parseName(random ? randomName(settings.randomLength, randomBytes) : input.name);
    if ("problem" in parsed) return refuse(t.nameProblems[parsed.problem]);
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
    if (outcome.reason === "stale") return refuse(t.problems.formUsed, 409);
    if (!random) return refuse(t.problems.taken, 409);
  }
  return refuse(t.problems.noRandomName, 409);
});

// --- One link

const day = z.iso.date().optional().catch(undefined);
const onlyValue = z.string().max(100).optional().catch(undefined);
const LinkQuery = z.object({
  range: z.enum(RANGES).catch("28"),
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
  const { settings } = c.var;
  const view = LinkQuery.parse(c.req.query());
  const [history, sources, own, collections, design] = await Promise.all([
    getHistory(db, known.id),
    listSources(db),
    getCollections(db, [known.id]),
    listCollections(db),
    readDesign(db),
  ]);
  // The link can have changed since it was first read. The page must not mix two moments.
  const link = history.link ?? known;
  const today = dayIn(settings.timeZone, now());
  const statistics = await readStatistics(db, link.id, { ...chosenDays(view, today), today }, view);
  const days = detailDays(view, statistics);
  const details = days && (await readDetails(db, link.id, days));
  const code = makeCode(qrAddress(config, link), design);
  return c.html(
    <LinkPage
      t={c.var.t}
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
      details={details}
      code={code}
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

/** The code with the design of all codes, or black on white if the address says "plain". */
async function wantedCode(c: Context<Env>, link: Link): Promise<Code> {
  const design = c.req.query("plain") === undefined ? await readDesign(c.env.db) : null;
  return makeCode(qrAddress(c.env.config, link), design);
}

admin.get("/links/:id/qr.svg", async (c) => {
  const link = await shownLink(c);
  if (!link) return c.notFound();
  return c.body(toSvg(await wantedCode(c, link)), 200, download("image/svg+xml", fileName(link, "svg")));
});

admin.get("/links/:id/qr.png", async (c) => {
  const link = await shownLink(c);
  if (!link) return c.notFound();
  return c.body(await toPng(await wantedCode(c, link)), 200, download("image/png", fileName(link, "png")));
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
  const { t } = c.var;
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
  const refuse = (words: string) => linkPage(c, link, { message: problem(words), input, status: 400 });

  const destination = parseDestination(input.url, [config.LINK_HOST, config.ADMIN_HOST]);
  if ("problem" in destination) return refuse(t.destinationProblems[destination.problem]);
  if (input.note.length > LONGEST_NOTE) return refuse(t.problems.note);
  const name = parseName(input.name);
  if ("problem" in name) return refuse(t.nameProblems[name.problem]);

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

const NewCollection = z.object({ collection: z.string(), was: z.string() });

admin.post("/links/:id/collection", async (c) => {
  const [link, form] = [await wantedLink(c), NewCollection.safeParse(await c.req.parseBody())];
  if (!link) return c.notFound();
  if (!form.success) return badForm(c);
  const { collection, was } = form.data;
  const { problems } = c.var.t;
  const name = parseCollection(collection);
  if (name === undefined) return linkPage(c, link, { message: problem(problems.collection), collection, status: 400 });
  if (!(await setCollection(c.env.db, [{ id: link.id, was }], name))) {
    return linkPage(c, link, { message: problem(problems.collectionStale(name)), status: 409 });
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
    return collectPage(c, links, { message: problem(c.var.t.problems.collection), name: collection });
  }
  if (!(await setCollection(c.env.db, link, name))) {
    return linksPage(c, { message: problem(c.var.t.problems.changedMeanwhile), status: 409 });
  }
  // All of them come from one list, which only shows links of one state.
  const [first] = link;
  const state = (first && (await getLink(c.env.db, first.id)))?.state ?? "active";
  return c.redirect(`/?${new URLSearchParams({ state, collection: name, done: "collection" }).toString()}`, 303);
});

async function collectPage(c: Context<Env>, links: Link[], refused?: { message: Message; name: string }) {
  const [was, collections] = [
    await getCollections(
      c.env.db,
      links.map((link) => link.id),
    ),
    await listCollections(c.env.db),
  ];
  return c.html(
    <CollectPage
      t={c.var.t}
      email={c.var.email}
      message={refused?.message}
      links={links}
      was={was}
      name={refused?.name}
      collections={collections}
    />,
    refused ? 400 : 200,
  );
}

async function savedMessage(c: Context<Env>, link: Link): Promise<Message | undefined> {
  const change = c.req.query("change");
  if (change === link.change_id) return done(c);
  return change !== undefined && (await getChange(c.env.db, link.id, change))
    ? problem(c.var.t.problems.changedSince)
    : undefined;
}

/** The message is tied to the change it is about, so an old address cannot claim something that is no longer true. */
function savedAddress(linkId: string, message: string, changeId: string): string {
  return `/links/${linkId}?done=${message}&change=${changeId}`;
}

function valuesOf(link: Link): Values {
  return Object.fromEntries(VALUES.map((key) => [key, link[key]])) as unknown as Values;
}

async function save(c: Context<Env>, link: Link, change: NewChange, message: string, input?: EditInput) {
  const { problems } = c.var.t;
  const outcome = await saveChanges(c.env.db, [change]);
  if (outcome.ok) return c.redirect(savedAddress(link.id, message, change.changeId), 303);
  if (outcome.reason === "taken" && input) {
    return linkPage(c, link, { message: problem(problems.taken), input, status: 409 });
  }
  const saved = await getChange(c.env.db, link.id, change.changeId);
  // The back button brings back a form with a used ID. Its new content was not saved, only the old.
  if (
    saved &&
    (input ? sameValues({ ...saved, state: change.values.state }, change.values) : saved.state === change.values.state)
  ) {
    return linkPage(c, link, { message: problem(problems.changedSince), status: 409 });
  }
  const pass = input?.passAll ? problems.passedAll : problems.passedCampaign;
  const mine = input ? [problems.yours, input.name, input.url, input.note, pass] : [];
  return linkPage(c, link, { message: problem([problems.stale, ...mine].join("\n")), status: 409 });
}

// --- The design of the QR codes

/** Shows the saved design, with what was typed on top of it if that was refused. */
async function designPage(
  c: Context<Env>,
  refused?: { reason: DesignProblem | ImageProblem; typed?: Partial<Design> },
) {
  const { t } = c.var;
  const saved = await readDesign(c.env.db);
  return c.html(
    <QrPage
      t={t}
      email={c.var.email}
      host={c.env.config.LINK_HOST}
      message={refused ? problem(t.design.refused(t.design.reasons[refused.reason])) : done(c)}
      design={{ ...PLAIN, ...saved, ...refused?.typed }}
      saved={saved !== null}
    />,
    refused ? 400 : 200,
  );
}

admin.get("/qr", (c) => designPage(c));

/** A new file and the image that is saved, which is a third longer as text, with some room for the rest of the form. */
const LARGEST_FORM = LARGEST_FILE * 2.5;

const DesignForm = z.object({
  dark: z.string().toLowerCase(),
  light: z.string().toLowerCase(),
  /** The image the page already had, or the one its script made from the chosen file. */
  image: z.base64(),
  /** Only without the script. Browsers send an empty file if none was chosen. */
  file: z.instanceof(File).or(z.literal("")).optional(),
  no_image: z.literal("on").optional(),
  plain: z.literal("yes").optional(),
});

admin.post("/qr", async (c) => {
  // Reading a photo of many megabytes would take more computing time than the free plan allows.
  if (Number(c.req.header("content-length")) > LARGEST_FORM) return designPage(c, { reason: "too-large" });
  const form = DesignForm.safeParse(await c.req.parseBody());
  if (!form.success) return badForm(c);
  const { dark, light, image, file, no_image, plain } = form.data;
  if (!plain) {
    if (!isColor(dark) || !isColor(light)) return designPage(c, { reason: "color" });
    const design: Design = { dark, light, image: null };
    let bytes: Uint8Array | undefined;
    if (file instanceof File && file.size > 0) bytes = new Uint8Array(await file.arrayBuffer());
    else if (!no_image && image !== "") bytes = Uint8Array.from(atob(image), (letter) => letter.charCodeAt(0));
    if (bytes) {
      const cleaned = await cleanImage(bytes);
      if (cleaned.problem) return designPage(c, { reason: cleaned.problem, typed: { dark, light } });
      design.image = cleaned.image;
    }
    const reason = await checkDesign(design);
    if (reason) return designPage(c, { reason, typed: design });
    await saveDesign(c.env.db, design);
  } else await saveDesign(c.env.db, PLAIN);
  return c.redirect("/qr?done=saved", 303);
});

// --- Several links at once

const actionName = z.enum(Object.keys(ACTIONS) as [keyof typeof ACTIONS]);
/** Each selected link with the change that was on the page, so a link that changed since is noticed. */
const ids = <T extends [typeof id, ...(typeof id)[]]>(shape: T) =>
  z
    .string()
    .transform((value) => value.split(" "))
    .pipe(z.tuple(shape));
const Bulk = z.object({ action: actionName.or(z.literal("collect")), link: z.array(ids([id, id])).max(50) });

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
    return linksPage(c, { message: problem(c.var.t.problems.changedMeanwhile), status: 409 });
  }
  const links = action === "collect" ? found : found.filter((link) => link.state !== ACTIONS[action]);
  if (links.length === 0) return linksPage(c, { message: problem(c.var.t.problems.nothingSelected), status: 400 });
  if (action === "collect") return collectPage(c, links);
  return c.html(
    <BulkPage
      t={c.var.t}
      email={c.var.email}
      action={action}
      links={links.map((link) => ({ link, changeId: c.env.newId() }))}
    />,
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
  const state = ACTIONS[form.data.action];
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
  return linksPage(c, { message: problem(c.var.t.problems.changedMeanwhile), status: 409 });
});

// --- Sources and settings

async function sourcesPage(c: Context<Env>, message: Message | undefined, status: 200 | 400 = 200) {
  const sources = await listSources(c.env.db);
  return c.html(<SourcesPage t={c.var.t} email={c.var.email} message={message} sources={sources} />, status);
}

admin.get("/sources", (c) => sourcesPage(c, done(c)));

admin.post("/sources", async (c) => {
  const form = z.object({ name: z.string(), action: z.enum(["add", "remove"]) }).safeParse(await c.req.parseBody());
  if (!form.success) return badForm(c);
  const name = parseSource(form.data.name);
  if (name === undefined) return sourcesPage(c, problem(c.var.t.problems.source), 400);
  await (form.data.action === "add" ? addSource : removeSource)(c.env.db, name);
  return c.redirect(`/sources?done=${form.data.action === "add" ? "added" : "removed"}`, 303);
});

async function settingsPage(
  c: Context<Env>,
  message: Message | undefined,
  typed?: { settings: Settings; was: SettingValues },
) {
  const { settings } = c.var;
  return c.html(
    <SettingsPage
      t={c.var.t}
      email={c.var.email}
      message={message}
      settings={typed?.settings ?? settings}
      stored={settings}
      was={typed?.was ?? toValues(settings)}
      usage={await usageToday(c.env.db, c.env.now())}
      zones={Intl.supportedValuesOf("timeZone")}
    />,
    typed ? 400 : 200,
  );
}

admin.get("/settings", (c) => settingsPage(c, done(c)));

const SettingsForm = z.object({
  // "full" is stored as "basic" with details, because a version before 0.3 would read any other word as "off".
  statistics: z.enum(["off", "basic", "full"]),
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
  const { time_zone } = form.data;
  const before = SETTING_KEYS.map((key) => [key, body[`was_${key}`]]).filter(([, value]) => typeof value === "string");
  const was = Object.fromEntries(before) as Partial<SettingValues>;
  const statistics = form.data.statistics === "off" ? "off" : "basic";
  if (form.data.statistics === "full") form.data.details = "on";
  form.data.statistics = statistics;
  // A page that knows the details offers them as a level, so choosing another one is a clear no.
  if (was.details !== undefined) form.data.details ??= "off";
  // Details count only after a clear yes. Choosing a level without naming them turns them off, and so does "off":
  // otherwise they would come back unasked when statistics are turned on again.
  const levelChosen =
    statistics !== was.statistics || (form.data.details !== undefined && form.data.details !== was.details);
  if (levelChosen) form.data.details ??= "off";
  if (statistics === "off" && form.data.details !== undefined) form.data.details = "off";
  if (!isTimeZone(time_zone)) {
    // What the form did not send stays as it is stored.
    const stored = toValues(c.var.settings);
    const typed = Object.fromEntries(Object.entries(form.data).filter(([, value]) => value !== undefined));
    return settingsPage(c, problem(c.var.t.problems.timeZone), {
      settings: { ...toSettings({ ...stored, ...typed }), timeZone: time_zone },
      was: { ...stored, ...was },
    });
  }
  // Only what was changed in this form, so an old tab cannot turn statistics back on by accident.
  const sent = SETTING_KEYS.filter((key) => form.data[key] !== undefined);
  // Both keys are one choice. Saved apart, two tabs could store details for statistics that are off.
  const level = levelChosen ? ["statistics", "details"] : [];
  const changed = sent.filter((key) => form.data[key] !== was[key] || level.includes(key));
  await saveSettings(c.env.db, Object.fromEntries(changed.map((key) => [key, form.data[key]])));
  const stored = toValues(await readSettings(c.env.db));
  const merged = sent.some((key) => stored[key] !== form.data[key]);
  return c.redirect(`/settings?done=${merged ? "merged" : "settings"}`, 303);
});

function badForm(c: Context<Env>) {
  return c.html(<ProblemPage t={c.var.t} problem="badForm" email={c.var.email} />, 400);
}

admin.notFound((c) => c.html(<ProblemPage t={c.var.t} problem="notFound" email={c.var.email} />, 404));

admin.onError((error, c) => {
  console.error("Admin page failed:", error.message);
  return c.html(<ProblemPage t={c.var.t} problem="broken" />, 500);
});
