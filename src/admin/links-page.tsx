import type { FC } from "hono/jsx";
import { type Link, type ListedLink, PAGE_SIZE, type Search } from "../links/store.ts";
import { LONGEST_URL, type State } from "../links/values.ts";
import { formatDate, formatNumber } from "./format.ts";
import { CopyButton, Bars, type Message, Name, Page } from "./layout.tsx";

export interface NewLinkInput {
  url: string;
  name: string;
  note: string;
  linkId: string;
  changeId: string;
}

export const STATE_LABEL: Record<State, string> = { active: "Active", deleted: "Deleted", blocked: "Blocked" };

export const ACTIONS = {
  restore: { state: "active", label: "Make active", effect: "They will redirect again." },
  delete: {
    state: "deleted",
    label: "Delete",
    effect: "Visitors will see “This link does not exist”. You can bring them back at any time.",
  },
  block: {
    state: "blocked",
    label: "Block",
    effect: "Visitors will see “This link was blocked”. Use this for dangerous links.",
  },
} as const satisfies Record<string, { state: State; label: string; effect: string }>;
export type Action = keyof typeof ACTIONS;

function searchAddress(search: Search, change: Partial<Search>): string {
  const next = { ...search, page: 1, ...change };
  const query = new URLSearchParams();
  if (next.text !== "") query.set("text", next.text);
  if (next.state !== "active") query.set("state", next.state);
  if (next.collection !== "") query.set("collection", next.collection);
  if (next.sort !== "newest") query.set("sort", next.sort);
  if (next.page !== 1) query.set("page", String(next.page));
  return query.size === 0 ? "/" : `/?${query.toString()}`;
}

export const LinksPage: FC<{
  email: string;
  host: string;
  message?: Message | undefined;
  input: NewLinkInput;
  /** Shows the form at once, because what was typed has a problem. */
  formOpen: boolean;
  timeZone: string;
  now: Date;
  search: Search;
  links: ListedLink[];
  /** The names of all collections. */
  collections: string[];
  total: number;
  counts: Record<State, number>;
  /** Clicks per day of the last week, the oldest first. */
  clicks: Map<string, number[]>;
}> = (props) => {
  const { search, input } = props;
  const pages = Math.max(1, Math.ceil(props.total / PAGE_SIZE));
  const empty = props.counts.active + props.counts.deleted + props.counts.blocked === 0;
  return (
    <Page title="Links" section="links" email={props.email} message={props.message}>
      <div class="title">
        <h1>Links</h1>
        {!props.formOpen && <NewLinkButton />}
      </div>
      <form
        method="post"
        action="/links"
        id="new"
        class="create raised"
        aria-label="New link"
        popover={props.formOpen ? undefined : "auto"}
      >
        <h2>New link</h2>
        <input type="hidden" name="link_id" value={input.linkId} />
        <input type="hidden" name="change_id" value={input.changeId} />
        {/* No "maxlength": browsers silently cut a pasted text off there, and the link would lead somewhere else. */}
        <label>
          Where should it lead?
          <input
            name="url"
            value={input.url}
            required
            autofocus
            inputmode="url"
            autocapitalize="none"
            autocomplete="off"
            spellcheck={false}
            placeholder="https://example.com/a-long-address"
          />
        </label>
        <label>
          Name <small>leave empty for a random one</small>
          <span class="prefixed">
            <span aria-hidden="true">{props.host}/</span>
            <input name="name" value={input.name} autocapitalize="none" autocomplete="off" spellcheck={false} />
          </span>
        </label>
        <label>
          Note <small>only you see it</small>
          <input name="note" value={input.note} autocomplete="off" />
        </label>
        <div class="buttons">
          {props.formOpen ? (
            <a class="button secondary" href="/">
              Cancel
            </a>
          ) : (
            <button type="button" class="secondary" popovertarget="new" popovertargetaction="hide">
              Cancel
            </button>
          )}
          <button type="submit">Create link</button>
        </div>
      </form>

      <div class="toolbar">
        <nav class="segments" aria-label="Show links that are">
          {(["active", "deleted", "blocked"] as const).map((state) => (
            <a href={searchAddress(search, { state })} aria-current={state === search.state ? "true" : undefined}>
              {STATE_LABEL[state]} <span class="count">{formatNumber(props.counts[state])}</span>
            </a>
          ))}
        </nav>
        <form method="get" action="/" class="search" role="search">
          <label>
            <span class="hidden">Search</span>
            <input type="search" name="text" value={search.text} maxlength={LONGEST_URL} placeholder="Search" />
          </label>
          {(props.collections.length > 0 || search.collection !== "") && (
            <label>
              <span class="hidden">Collection</span>
              <select name="collection" data-submit>
                <option value="">All collections</option>
                {[...new Set([...props.collections, ...(search.collection === "" ? [] : [search.collection])])].map(
                  (name) => (
                    <option value={name} selected={name === search.collection}>
                      {name}
                    </option>
                  ),
                )}
              </select>
            </label>
          )}
          <label>
            <span class="hidden">Sort by</span>
            <select name="sort" data-submit>
              <option value="newest" selected={search.sort === "newest"}>
                Newest
              </option>
              <option value="changed" selected={search.sort === "changed"}>
                Last changed
              </option>
              <option value="name" selected={search.sort === "name"}>
                Name
              </option>
            </select>
          </label>
          {search.state !== "active" && <input type="hidden" name="state" value={search.state} />}
          <button type="submit" class="secondary" data-without-script>
            Search
          </button>
        </form>
      </div>

      {props.links.length === 0 ? (
        <div class="empty raised">
          {empty && search.text === "" && search.collection === "" ? (
            <>
              <h2>No links yet</h2>
              <p>A short link leads to a long address, and you can change where it leads at any time.</p>
              {!props.formOpen && <NewLinkButton />}
            </>
          ) : search.text === "" && search.collection === "" ? (
            <h2>No {STATE_LABEL[search.state].toLowerCase()} links</h2>
          ) : (
            <>
              <h2>No links match</h2>
              <p>Try another word, or look under the other two tabs.</p>
            </>
          )}
        </div>
      ) : (
        <form method="post" action="/bulk">
          <div class="panel">
            <table class="links">
              <thead>
                <tr>
                  <th class="check">
                    <label class="all" hidden>
                      <input type="checkbox" data-select-all aria-label="Select all links on this page" />
                      <span aria-hidden="true">Select all</span>
                    </label>
                  </th>
                  <th>Link</th>
                  <th class="remark">Note</th>
                  <th class="date">Created</th>
                  <th class="number">Clicks, 7 days</th>
                </tr>
              </thead>
              <tbody>
                {props.links.map((link) => (
                  <tr>
                    <td class="check">
                      <input
                        type="checkbox"
                        name="link"
                        value={`${link.id} ${link.change_id}`}
                        aria-label={`Select ${link.name}`}
                      />
                    </td>
                    <td class="link">
                      <span class="site" aria-hidden="true">
                        {initial(link.url)}
                      </span>
                      <span class="lines">
                        <span class="named">
                          <a href={`/links/${link.id}`}>
                            <Name name={link.name} state={link.state} />
                          </a>
                          <CopyButton text={`https://${props.host}/${link.name}`} label={link.name} class="mini" />
                          {link.collection !== null && <span class="badge">{link.collection}</span>}
                        </span>
                        <span class="target cut" title={link.url}>
                          {link.url.replace(/^https?:\/\/(?:www\.)?/, "")}
                        </span>
                      </span>
                    </td>
                    <td class="remark">
                      <span class="cut" title={link.note}>
                        {link.note}
                      </span>
                    </td>
                    <td class="date">{formatDate(link.created_at, props.timeZone, props.now)}</td>
                    <td class="number" data-label="Clicks, 7 days">
                      <span class="week">
                        <Bars values={props.clicks.get(link.id) ?? [0, 0, 0, 0, 0, 0, 0]} />
                        <span>
                          {formatNumber((props.clicks.get(link.id) ?? []).reduce((sum, day) => sum + day, 0))}
                        </span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div class="below">
            <div class="bulk raised">
              <label htmlFor="action">Selected links</label>
              <select id="action" name="action">
                {(Object.keys(ACTIONS) as Action[])
                  .filter((action) => ACTIONS[action].state !== search.state)
                  .map((action) => (
                    <option value={action}>{ACTIONS[action].label}</option>
                  ))}
                <option value="collect">Put into a collection</option>
              </select>
              <button type="submit">Continue</button>
            </div>
            {pages > 1 && (
              <nav class="pages" aria-label="Pages">
                {search.page > 1 && <a href={searchAddress(search, { page: search.page - 1 })}>Previous</a>}
                <span>
                  Page {search.page} of {pages}
                </span>
                {search.page < pages && <a href={searchAddress(search, { page: search.page + 1 })}>Next</a>}
              </nav>
            )}
          </div>
        </form>
      )}
    </Page>
  );
};

const NewLinkButton: FC = () => (
  <button type="button" popovertarget="new">
    <i class="icon plus" />
    New link
  </button>
);

/** The first letter of the site a link leads to, which makes rows easier to tell apart. */
const initial = (url: string): string => /^https?:\/\/(?:www\.)?(.)/u.exec(url)?.[1]?.toUpperCase() ?? "";

const EXAMPLES = 5;

export const BulkPage: FC<{ email: string; action: Action; links: { link: Link; changeId: string }[] }> = (props) => {
  const { label, effect } = ACTIONS[props.action];
  const count = props.links.length;
  const what = count === 1 ? "1 link" : `${formatNumber(count)} links`;
  return (
    <Page title={`${label} ${what}`} section="links" email={props.email}>
      <div class="raised narrow">
        <h1>
          {label} {what}?
        </h1>
        <p>{effect}</p>
        <ul class="chosen">
          {props.links.slice(0, EXAMPLES).map(({ link }) => (
            <li>
              <Name name={link.name} state={link.state} />{" "}
              {link.state !== "active" && <span class={`badge ${link.state}`}>{STATE_LABEL[link.state]}</span>}
            </li>
          ))}
        </ul>
        {count > EXAMPLES && <p>and {formatNumber(count - EXAMPLES)} more</p>}
        <form method="post" action="/bulk/confirm" class="row">
          <input type="hidden" name="action" value={props.action} />
          {props.links.map(({ link, changeId }) => (
            <input type="hidden" name="change" value={`${link.id} ${link.change_id} ${changeId}`} />
          ))}
          <button type="submit" class={props.action === "restore" ? "" : "danger"}>
            {label} {what}
          </button>
          <a class="button secondary" href="/">
            Cancel
          </a>
        </form>
      </div>
    </Page>
  );
};

/** Asks which collection the selected links should be in. */
export const CollectPage: FC<{
  email: string;
  message?: Message | undefined;
  links: Link[];
  /** The collection each link is in now, by its ID. */
  was: Map<string, string>;
  collections: string[];
  /** What was typed, if it was refused. */
  name: string | undefined;
}> = (props) => {
  const [first = "", ...others] = new Set(props.links.map((link) => props.was.get(link.id) ?? ""));
  return (
    <Page title="Collection" section="links" email={props.email} message={props.message}>
      <div class="raised narrow">
        <h1>
          Put {props.links.length === 1 ? "1 link" : `${formatNumber(props.links.length)} links`} into a collection
        </h1>
        <ul class="chosen">
          {props.links.slice(0, EXAMPLES).map((link) => (
            <li>
              <Name name={link.name} state={link.state} />
            </li>
          ))}
        </ul>
        {props.links.length > EXAMPLES && <p>and {formatNumber(props.links.length - EXAMPLES)} more</p>}
        <form method="post" action="/bulk/collect" class="stack">
          {props.links.map((link) => (
            <input type="hidden" name="link" value={`${link.id} ${props.was.get(link.id) ?? ""}`} />
          ))}
          {others.length > 0 && (
            <p>
              These links are in different collections. Saving moves all of them, and an empty field takes all of them
              out.
            </p>
          )}
          <CollectionField name={props.name ?? (others.length > 0 ? "" : first)} collections={props.collections} />
          <div class="row">
            <button type="submit">Save collection</button>
            <a class="button secondary" href="/">
              Cancel
            </a>
          </div>
        </form>
      </div>
    </Page>
  );
};

export const CollectionField: FC<{ name: string; collections: string[] }> = ({ name, collections }) => (
  <label>
    Collection <small>choose one or type a new name; leave empty for none</small>
    <input name="collection" value={name} list="collections" autocomplete="off" />
    <datalist id="collections">
      {collections.map((one) => (
        <option value={one}>{one}</option>
      ))}
    </datalist>
  </label>
);
