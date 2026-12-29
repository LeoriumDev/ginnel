import { clockIn } from "../clicks/day.ts";
import { countClick } from "../clicks/store.ts";
import { browserOf, countryOf, deviceOf, kindOf, siteOf, sourceOf, systemOf } from "../clicks/visitor.ts";
import { readPath } from "../links/name.ts";
import type { State } from "../links/values.ts";
import { toSettings } from "../settings.ts";
import { FREE_COUNTED_REQUESTS, utcDay } from "../usage.ts";
import { quietly, within } from "../waiting.ts";
import { type Pass, addQuery } from "./query.ts";
import { type Notice, noticePage } from "./notice.ts";

export interface VisitContext {
  db: D1Database;
  now: Date;
  /** Finishes work that the visitor does not wait for. Only its start, up to the first wait, delays the answer. */
  later: (work: Promise<unknown>) => void;
  /** How long to wait for the database before answering "try again". */
  patience: number;
}

interface Found {
  link_id: string | null;
  url: string | null;
  state: State | null;
  pass: Pass | null;
  statistics: string | null;
  time_zone: string | null;
  plan: string | null;
  search_engines: string | null;
  details: string | null;
}

/** Answers a request on the link hostname. */
export async function visit(request: Request, context: VisitContext): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD") return notice(request, "method");

  const place = readPath(url.pathname);
  if (!place) return notice(request, "missing");

  let found: Found | null;
  try {
    found = await within(context.patience, find(context.db, place.name));
  } catch {
    // Without the database nobody knows whether the name exists, so this must not look like 404.
    return notice(request, "unavailable");
  }
  if (!found?.link_id || !found.url || !found.state) return notice(request, "missing");
  if (found.state === "blocked") return notice(request, "blocked");
  if (found.state === "deleted") return notice(request, "missing");

  const settings = toSettings({ ...found, random_length: undefined, language: undefined });
  if (request.method === "GET" && settings.statistics !== "off") {
    const linkId = found.link_id;
    context.later(
      quietly(() => {
        const { day, hour } = clockIn(settings.timeZone, context.now);
        const kind = kindOf(request.headers);
        return countClick(context.db, {
          linkId,
          day,
          name: place.name,
          via: place.via,
          kind,
          source: sourceOf(url.searchParams),
          country: countryOf(request),
          device: deviceOf(request.headers),
          details:
            settings.details === "on" && kind === "person"
              ? {
                  hour,
                  system: systemOf(request.headers),
                  browser: browserOf(request.headers),
                  site: siteOf(request.headers, url.hostname),
                }
              : undefined,
          countedUntil:
            settings.plan === "paid" ? undefined : { day: utcDay(context.now), rows: FREE_COUNTED_REQUESTS },
        });
      }),
    );
  }
  const headers = new Headers({ ...HEADERS, location: addQuery(found.url, url.search, found.pass ?? "utm") });
  if (settings.searchEngines === "show") headers.delete("x-robots-tag");
  return new Response(null, { status: 302, headers });
}

/** Everything a redirect needs, in one question. Each part finds its row through a primary key. */
export const LOOKUP = `
  SELECT l.id AS link_id, l.url, l.state, l.pass,
         (SELECT value FROM settings WHERE key = 'statistics') AS statistics,
         (SELECT value FROM settings WHERE key = 'time_zone') AS time_zone,
         (SELECT value FROM settings WHERE key = 'plan') AS plan,
         (SELECT value FROM settings WHERE key = 'search_engines') AS search_engines,
         (SELECT value FROM settings WHERE key = 'details') AS details
  FROM names AS n JOIN links AS l ON l.id = n.link_id WHERE n.name = ?1`;

function find(db: D1Database, name: string): Promise<Found | null> {
  return db.prepare(LOOKUP).bind(name).first<Found>();
}

// "no-store" everywhere: a stored answer would outlive an edit, a block, or a name created a minute later.
const HEADERS = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "x-content-type-options": "nosniff",
};

const STATUS: Record<Notice, number> = { missing: 404, method: 405, blocked: 410, unavailable: 503 };

function notice(request: Request, kind: Notice): Response {
  const headers = new Headers({
    ...HEADERS,
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  });
  if (kind === "method") headers.set("allow", "GET, HEAD");
  if (kind === "unavailable") headers.set("retry-after", "30");
  return new Response(request.method === "HEAD" ? null : noticePage(kind), { status: STATUS[kind], headers });
}
