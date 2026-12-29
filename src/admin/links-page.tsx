import type { FC } from "hono/jsx";
import { type Link, type ListedLink, PAGE_SIZE, type Search } from "../links/store.ts";
import { LONGEST_URL, type State } from "../links/values.ts";
import { CopyButton, Bars, type Message, Name, Page } from "./layout.tsx";
import type { Texts } from "./texts/index.ts";

export interface NewLinkInput {
  url: string;
  name: string;
  note: string;
  linkId: string;
  changeId: string;
}

/** What can be done with several links at once, and the state it gives them. */
export const ACTIONS = { restore: "active", delete: "deleted", block: "blocked" } as const satisfies Record<
  string,
  State
>;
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
  t: Texts;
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
  const { t, search, input } = props;
  const pages = Math.max(1, Math.ceil(props.total / PAGE_SIZE));
  const empty = props.counts.active + props.counts.deleted + props.counts.blocked === 0;
  return (
    <Page t={t} title={t.list.title} section="links" email={props.email} message={props.message}>
      <div class="title">
        <h1>{t.list.title}</h1>
        {!props.formOpen && <NewLinkButton t={t} />}
      </div>
      <form
        method="post"
        action="/links"
        id="new"
        class="create raised"
        aria-label={t.list.newLink}
        popover={props.formOpen ? undefined : "auto"}
      >
        <h2>{t.list.newLink}</h2>
        <input type="hidden" name="link_id" value={input.linkId} />
        <input type="hidden" name="change_id" value={input.changeId} />
        {/* No "maxlength": browsers silently cut a pasted text off there, and the link would lead somewhere else. */}
        <label>
          {t.list.url}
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
          {t.list.name} <small>{t.list.nameHint}</small>
          <span class="prefixed">
            <span aria-hidden="true">{props.host}/</span>
            <input name="name" value={input.name} autocapitalize="none" autocomplete="off" spellcheck={false} />
          </span>
        </label>
        <label>
          {t.list.note} <small>{t.list.noteHint}</small>
          <input name="note" value={input.note} autocomplete="off" />
        </label>
        <div class="buttons">
          {props.formOpen ? (
            <a class="button secondary" href="/">
              {t.list.cancel}
            </a>
          ) : (
            <button type="button" class="secondary" popovertarget="new" popovertargetaction="hide">
              {t.list.cancel}
            </button>
          )}
          <button type="submit">{t.list.create}</button>
        </div>
      </form>

      <div class="toolbar">
        <nav class="segments" aria-label={t.list.tabs}>
          {(["active", "deleted", "blocked"] as const).map((state) => (
            <a href={searchAddress(search, { state })} aria-current={state === search.state ? "true" : undefined}>
              {t.states[state]} <span class="count">{t.format.number(props.counts[state])}</span>
            </a>
          ))}
        </nav>
        <form method="get" action="/" class="search" role="search">
          <label>
            <span class="hidden">{t.list.search}</span>
            <input type="search" name="text" value={search.text} maxlength={LONGEST_URL} placeholder={t.list.search} />
          </label>
          {(props.collections.length > 0 || search.collection !== "") && (
            <label>
              <span class="hidden">{t.collection.label}</span>
              <select name="collection" data-submit>
                <option value="">{t.list.allCollections}</option>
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
            <span class="hidden">{t.list.sort}</span>
            <select name="sort" data-submit>
              <option value="newest" selected={search.sort === "newest"}>
                {t.list.newest}
              </option>
              <option value="changed" selected={search.sort === "changed"}>
                {t.list.changed}
              </option>
              <option value="name" selected={search.sort === "name"}>
                {t.list.byName}
              </option>
            </select>
          </label>
          {search.state !== "active" && <input type="hidden" name="state" value={search.state} />}
          <button type="submit" class="secondary" data-without-script>
            {t.list.search}
          </button>
        </form>
      </div>

      {props.links.length === 0 ? (
        <div class="empty raised">
          {empty && search.text === "" && search.collection === "" ? (
            <>
              <h2>{t.list.noLinks}</h2>
              <p>{t.list.noLinksHint}</p>
              {!props.formOpen && <NewLinkButton t={t} />}
            </>
          ) : search.text === "" && search.collection === "" ? (
            <h2>{t.list.none[search.state]}</h2>
          ) : (
            <>
              <h2>{t.list.noMatch}</h2>
              <p>{t.list.noMatchHint}</p>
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
                      <input type="checkbox" data-select-all aria-label={t.list.selectPage} />
                      <span aria-hidden="true">{t.list.selectAll}</span>
                    </label>
                  </th>
                  <th>{t.list.link}</th>
                  <th class="remark">{t.list.note}</th>
                  <th class="date">{t.list.created}</th>
                  <th class="number">{t.list.clicks}</th>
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
                        aria-label={t.list.select(link.name)}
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
                          <CopyButton
                            t={t}
                            text={`https://${props.host}/${link.name}`}
                            label={t.list.copy(link.name)}
                            class="mini"
                          />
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
                    <td class="date">{t.format.date(link.created_at, props.timeZone, props.now)}</td>
                    <td class="number" data-label={t.list.clicks}>
                      <span class="week">
                        <Bars values={props.clicks.get(link.id) ?? [0, 0, 0, 0, 0, 0, 0]} />
                        <span>
                          {t.format.number((props.clicks.get(link.id) ?? []).reduce((sum, day) => sum + day, 0))}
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
              <label htmlFor="action">{t.list.selected}</label>
              <select id="action" name="action">
                {(Object.keys(ACTIONS) as Action[])
                  .filter((action) => ACTIONS[action] !== search.state)
                  .map((action) => (
                    <option value={action}>{t.bulk[action].label}</option>
                  ))}
                <option value="collect">{t.list.collect}</option>
              </select>
              <button type="submit">{t.list.continue}</button>
            </div>
            {pages > 1 && (
              <nav class="pages" aria-label={t.list.pages}>
                {search.page > 1 && <a href={searchAddress(search, { page: search.page - 1 })}>{t.list.previous}</a>}
                <span>{t.list.page(search.page, pages)}</span>
                {search.page < pages && <a href={searchAddress(search, { page: search.page + 1 })}>{t.list.next}</a>}
              </nav>
            )}
          </div>
        </form>
      )}
    </Page>
  );
};

const NewLinkButton: FC<{ t: Texts }> = ({ t }) => (
  <button type="button" popovertarget="new">
    <i class="icon plus" />
    {t.list.newLink}
  </button>
);

/** The first letter of the site a link leads to, which makes rows easier to tell apart. */
const initial = (url: string): string => /^https?:\/\/(?:www\.)?(.)/u.exec(url)?.[1]?.toUpperCase() ?? "";

const EXAMPLES = 5;

export const BulkPage: FC<{
  t: Texts;
  email: string;
  action: Action;
  links: { link: Link; changeId: string }[];
}> = ({ t, ...props }) => {
  const texts = t.bulk[props.action];
  const count = props.links.length;
  return (
    <Page t={t} title={texts.title(count)} section="links" email={props.email}>
      <div class="raised narrow">
        <h1>{texts.question(count)}</h1>
        <p>{texts.effect}</p>
        <ul class="chosen">
          {props.links.slice(0, EXAMPLES).map(({ link }) => (
            <li>
              <Name name={link.name} state={link.state} />{" "}
              {link.state !== "active" && <span class={`badge ${link.state}`}>{t.states[link.state]}</span>}
            </li>
          ))}
        </ul>
        {count > EXAMPLES && <p>{t.bulk.more(count - EXAMPLES)}</p>}
        <form method="post" action="/bulk/confirm" class="row">
          <input type="hidden" name="action" value={props.action} />
          {props.links.map(({ link, changeId }) => (
            <input type="hidden" name="change" value={`${link.id} ${link.change_id} ${changeId}`} />
          ))}
          <button type="submit" class={props.action === "restore" ? "" : "danger"}>
            {texts.title(count)}
          </button>
          <a class="button secondary" href="/">
            {t.list.cancel}
          </a>
        </form>
      </div>
    </Page>
  );
};

/** Asks which collection the selected links should be in. */
export const CollectPage: FC<{
  t: Texts;
  email: string;
  message?: Message | undefined;
  links: Link[];
  /** The collection each link is in now, by its ID. */
  was: Map<string, string>;
  collections: string[];
  /** What was typed, if it was refused. */
  name: string | undefined;
}> = ({ t, ...props }) => {
  const [first = "", ...others] = new Set(props.links.map((link) => props.was.get(link.id) ?? ""));
  return (
    <Page t={t} title={t.collection.label} section="links" email={props.email} message={props.message}>
      <div class="raised narrow">
        <h1>{t.bulk.collect(props.links.length)}</h1>
        <ul class="chosen">
          {props.links.slice(0, EXAMPLES).map((link) => (
            <li>
              <Name name={link.name} state={link.state} />
            </li>
          ))}
        </ul>
        {props.links.length > EXAMPLES && <p>{t.bulk.more(props.links.length - EXAMPLES)}</p>}
        <form method="post" action="/bulk/collect" class="stack">
          {props.links.map((link) => (
            <input type="hidden" name="link" value={`${link.id} ${props.was.get(link.id) ?? ""}`} />
          ))}
          {others.length > 0 && <p>{t.bulk.different}</p>}
          <CollectionField
            t={t}
            name={props.name ?? (others.length > 0 ? "" : first)}
            collections={props.collections}
          />
          <div class="row">
            <button type="submit">{t.collection.save}</button>
            <a class="button secondary" href="/">
              {t.list.cancel}
            </a>
          </div>
        </form>
      </div>
    </Page>
  );
};

export const CollectionField: FC<{ t: Texts; name: string; collections: string[] }> = ({ t, name, collections }) => (
  <label>
    {t.collection.label} <small>{t.collection.hint}</small>
    <input name="collection" value={name} list="collections" autocomplete="off" />
    <datalist id="collections">
      {collections.map((one) => (
        <option value={one}>{one}</option>
      ))}
    </datalist>
  </label>
);
