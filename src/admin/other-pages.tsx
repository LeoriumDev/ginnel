import type { FC } from "hono/jsx";
import { RANDOM_LENGTH } from "../links/name.ts";
import { SETTING_KEYS, type SettingValues, type Settings } from "../settings.ts";
import { FREE_COUNTED_REQUESTS, FREE_DAILY_REQUESTS } from "../usage.ts";
import { formatNumber } from "./format.ts";
import { type Message, Page } from "./layout.tsx";

export const SourcesPage: FC<{ email: string; message?: Message | undefined; sources: string[] }> = (props) => (
  <Page title="Sources" section="sources" email={props.email} message={props.message}>
    <h1>Sources</h1>
    <p class="lead">
      A source is a place where you share links. Each link then gets one address per source, such as{" "}
      <code>?tag=discord</code>, and its page shows which one brought the clicks.
    </p>
    <form method="post" action="/sources" class="inline raised">
      <label>
        New source <small>letters, digits and “-”</small>
        <input name="name" required autocapitalize="none" spellcheck={false} />
      </label>
      <button type="submit" name="action" value="add">
        Add source
      </button>
    </form>
    {props.sources.length === 0 ? (
      <p class="empty raised">No sources yet. Common ones are youtube, discord, instagram and newsletter.</p>
    ) : (
      <ul class="sources panel">
        {props.sources.map((source) => (
          <li>
            <code>{source}</code>
            <form method="post" action="/sources">
              <input type="hidden" name="name" value={source} />
              <button type="submit" name="action" value="remove" class="quiet" aria-label={`Remove ${source}`}>
                Remove
              </button>
            </form>
          </li>
        ))}
      </ul>
    )}
    <p class="hint">
      Tags that are not on this list are counted together as “Unknown tag”. That way strangers cannot write text into
      your statistics. Removing a source keeps its old numbers.
    </p>
  </Page>
);

export const SettingsPage: FC<{
  email: string;
  message?: Message | undefined;
  /** What the form shows. */
  settings: Settings;
  /** What was stored when the owner opened the form. */
  was: SettingValues;
  requests: number;
  zones: readonly string[];
}> = (props) => {
  return (
    <Page title="Settings" section="settings" email={props.email} message={props.message}>
      <h1>Settings</h1>
      <form method="post" action="/settings" class="options raised">
        {SETTING_KEYS.map((key) => (
          <input type="hidden" name={`was_${key}`} value={props.was[key]} />
        ))}
        <fieldset>
          <legend>Statistics</legend>
          <label class="choice tile">
            <input type="radio" name="statistics" value="basic" checked={props.settings.statistics === "basic"} />
            <span>
              Basic
              <small>
                Daily counts per link: country, kind of device, your sources, and whether the QR address was used.
                Nothing about single visits.
              </small>
            </span>
          </label>
          <label class="choice tile">
            <input type="radio" name="statistics" value="off" checked={props.settings.statistics === "off"} />
            <span>
              Off
              <small>
                Nothing about visits to a link is stored. Numbers you already have stay. Only the total of all requests
                is still estimated.
              </small>
            </span>
          </label>
        </fieldset>
        <label>
          Time zone <small>decides when a day starts, for new clicks only</small>
          <input
            name="time_zone"
            value={props.settings.timeZone}
            list="zones"
            required
            autocomplete="off"
            spellcheck={false}
          />
          <datalist id="zones">
            {props.zones.map((zone) => (
              <option value={zone}>{zone}</option>
            ))}
          </datalist>
        </label>
        <label>
          Length of random names{" "}
          <small>
            {RANDOM_LENGTH.shortest} to {RANDOM_LENGTH.longest} characters. Short ones are easier to guess
          </small>
          <input
            type="number"
            name="random_length"
            value={String(props.settings.randomLength)}
            min={RANDOM_LENGTH.shortest}
            max={RANDOM_LENGTH.longest}
            required
          />
        </label>
        <label>
          Cloudflare plan <small>of the account Ginnel runs in</small>
          <select name="plan">
            <option value="free" selected={props.settings.plan === "free"}>
              Free
            </option>
            <option value="paid" selected={props.settings.plan === "paid"}>
              Workers Paid
            </option>
          </select>
        </label>
        <label>
          Search engines <small>may they list your short links?</small>
          <select name="search_engines">
            <option value="hide" selected={props.settings.searchEngines === "hide"}>
              Ask them not to
            </option>
            <option value="show" selected={props.settings.searchEngines === "show"}>
              Allow it
            </option>
          </select>
        </label>
        <button type="submit">Save settings</button>
      </form>

      <section class="raised setting">
        <h2 id="requests">Today’s requests</h2>
        <p>
          About <strong>{formatNumber(props.requests)}</strong> since midnight UTC.
          {props.settings.plan === "free" &&
            ` On the free plan, clicks are counted up to about ${formatNumber(FREE_COUNTED_REQUESTS)} requests a day, and all links stop at ${formatNumber(FREE_DAILY_REQUESTS)}, until the next midnight UTC.`}
        </p>
        {props.settings.plan === "free" && (
          <meter
            aria-labelledby="requests"
            min={0}
            max={FREE_DAILY_REQUESTS}
            low={FREE_DAILY_REQUESTS / 2}
            high={FREE_COUNTED_REQUESTS}
            optimum={0}
            value={props.requests}
          >
            {Math.round((props.requests / FREE_DAILY_REQUESTS) * 100)}%
          </meter>
        )}
      </section>

      <section class="raised setting">
        <h2>Backup</h2>
        <p>
          In the project folder, <code>npm run backup</code> saves every link, its history and all counts to a file. A
          backup on the same account does not help if the account is lost, so keep the file somewhere else.
        </p>
      </section>
    </Page>
  );
};

/** Warns the owner once the free plan's limits come close. */
export function usageMessage(settings: Settings, requests: number): Message | undefined {
  if (settings.plan === "paid" || requests < FREE_DAILY_REQUESTS / 2) return undefined;
  const counting =
    requests < FREE_COUNTED_REQUESTS
      ? `Clicks are counted up to about ${formatNumber(FREE_COUNTED_REQUESTS)}.`
      : "Clicks are not counted any more today, to keep the links working.";
  return {
    kind: "problem",
    text: `About ${formatNumber(requests)} requests today. ${counting} On the free plan all links stop at ${formatNumber(FREE_DAILY_REQUESTS)}, until midnight UTC.`,
  };
}

export const ProblemPage: FC<{ title: string; text: string; email?: string }> = ({ title, text, email }) => (
  <Page title={title} {...(email === undefined ? {} : { email })}>
    <h1>{title}</h1>
    <p>{text}</p>
  </Page>
);
