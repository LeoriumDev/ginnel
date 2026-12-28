import type { Child, FC } from "hono/jsx";
import { countDaysBetween, dayIn } from "../clicks/day.ts";
import type { Filter, Share, Statistics } from "../clicks/store.ts";
import { UNKNOWN_SOURCE } from "../clicks/visitor.ts";
import type { Change, Link } from "../links/store.ts";
import type { Settings } from "../settings.ts";
import {
  type Unit,
  flag,
  formatCountry,
  formatDate,
  formatMoment,
  formatNumber,
  possibleUnits,
  scaleTop,
  toBars,
} from "./format.ts";
import { CopyButton, type Message, Page } from "./layout.tsx";
import { CollectionField, STATE_LABEL } from "./links-page.tsx";

export const RANGES = { "7": "7 days", "28": "28 days", "90": "90 days", all: "All time" } as const;
type Range = keyof typeof RANGES;

/** Which clicks the page shows, and how. All of it is in the address. Two days count more than the range. */
export interface View extends Filter {
  range: Range;
  from?: string | undefined;
  to?: string | undefined;
  unit?: Unit | undefined;
}

const isCustom = (view: View): boolean => view.from !== undefined || view.to !== undefined;

/** The address of the same view with some of it changed. */
function viewAddress(link: Link, view: View, change: Partial<View>): string {
  const next = { ...view, ...change };
  const query = new URLSearchParams();
  if (!isCustom(next)) query.set("range", next.range);
  for (const key of ["from", "to", "unit", "source", "country", "device"] as const) {
    if (next[key] !== undefined) query.set(key, next[key]);
  }
  return `/links/${link.id}?${query.toString()}#clicks`;
}

export interface EditInput {
  name: string;
  url: string;
  note: string;
  passAll: boolean;
  /** The change the editor was looking at. It stays the same when the form comes back with a problem. */
  previousId: string;
}

export const LinkPage: FC<{
  email: string;
  host: string;
  message?: Message | undefined;
  link: Link;
  input: EditInput;
  /** A new random ID for each form on the page. */
  changeId: () => string;
  history: { changes: Change[]; names: string[] };
  sources: string[];
  /** The collection the link is in, and what the form shows. */
  was: string;
  collection: string;
  /** The names of all collections. */
  collections: string[];
  settings: Settings;
  view: View;
  today: string;
  statistics: Statistics;
  qr: { svg: string; smallestMillimeters: number };
}> = (props) => {
  const { link, input, settings } = props;
  const address = `https://${props.host}/${link.name}`;
  const oldNames = props.history.names.filter((name) => name !== link.name);
  return (
    <Page title={link.name} section="links" email={props.email} message={props.message}>
      <p class="back">
        <a href="/">Links</a>
      </p>
      <div class="title">
        <h1 class={link.state}>
          <span class="host">{props.host}/</span>
          {link.name}
        </h1>
        {link.state !== "active" && <span class={`badge ${link.state}`}>{STATE_LABEL[link.state]}</span>}
        <div class="actions">
          <CopyButton text={address} label="the short link" class="" />
          <a class="button secondary" href={address} rel="noreferrer">
            Open
          </a>
        </div>
      </div>
      <p class="leads">
        Leads to <a href={link.url}>{link.url}</a>
      </p>
      {oldNames.length > 0 && (
        <p class="hint">
          {link.state === "active" ? "Old names that still work:" : "Old names, also reserved:"}{" "}
          {oldNames.map((name, index) => (
            <>
              {index > 0 && ", "}
              <code>/{name}</code>
            </>
          ))}
        </p>
      )}

      <div class="columns">
        <section class="clicks" aria-labelledby="clicks">
          <Numbers statistics={props.statistics} view={props.view} today={props.today} settings={settings} link={link}>
            <div class="heading">
              <h2 id="clicks">Clicks</h2>
              <nav class="segments" aria-label="Range">
                {(Object.keys(RANGES) as Range[])
                  .toSorted((a, b) => (Number(a) || 1e9) - (Number(b) || 1e9))
                  .map((range) => (
                    <a
                      href={viewAddress(link, props.view, { range, from: undefined, to: undefined })}
                      aria-current={range === props.view.range && !isCustom(props.view) ? "true" : undefined}
                    >
                      {RANGES[range]}
                    </a>
                  ))}
              </nav>
            </div>
            <OtherDays link={link} view={props.view} today={props.today} />
          </Numbers>
        </section>
        <div class="aside">
          <section class="raised" aria-labelledby="share">
            <h2 id="share">Share</h2>
            <div class="qr">
              <img
                src={`data:image/svg+xml,${encodeURIComponent(props.qr.svg)}`}
                alt={`QR code for ${address}`}
                width="200"
                height="200"
              />
              <div>
                <p class="row">
                  <a
                    class="button secondary"
                    href={`/links/${link.id}/qr.svg?change=${link.change_id}`}
                    download={fileName(link, "svg")}
                  >
                    SVG for print
                  </a>
                  <a
                    class="button secondary"
                    href={`/links/${link.id}/qr.png?change=${link.change_id}`}
                    download={fileName(link, "png")}
                  >
                    PNG
                  </a>
                </p>
                <p class="hint">
                  Print it at least {(props.qr.smallestMillimeters / 10).toFixed(1)} cm wide, dark on light, and scan a
                  test print first. Visits through the code are counted separately.
                </p>
              </div>
            </div>
            <h3>One address per place you share it</h3>
            {props.sources.length === 0 ? (
              <p class="hint">
                <a href="/sources">Add your sources</a>, such as youtube or discord, to see which one brings the clicks.
              </p>
            ) : (
              <ul class="addresses">
                {props.sources.map((source) => (
                  <li>
                    <span>
                      <strong>{source}</strong>
                      <code>
                        {props.host}/{link.name}?tag={source}
                      </code>
                    </span>
                    <CopyButton text={`${address}?tag=${source}`} label={`the address for ${source}`} class="mini" />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section class="raised" aria-labelledby="edit">
            <h2 id="edit">Edit</h2>
            <form method="post" action={`/links/${link.id}`} class="stack">
              <input type="hidden" name="previous_id" value={input.previousId} />
              <input type="hidden" name="change_id" value={props.changeId()} />
              <label>
                Leads to
                <input name="url" value={input.url} required inputmode="url" autocapitalize="none" spellcheck={false} />
              </label>
              <label>
                Name <small>the old name keeps working</small>
                <input name="name" value={input.name} required autocapitalize="none" spellcheck={false} />
              </label>
              <label>
                Note
                <textarea name="note" rows={2}>
                  {input.note}
                </textarea>
              </label>
              <label class="choice">
                <input type="checkbox" name="pass_all" checked={input.passAll} />
                <span>
                  Pass on every value visitors add after “?”
                  <small>
                    Otherwise only campaign values (<code>utm_…</code>) reach the page. Values you set yourself can
                    never be replaced.
                  </small>
                </span>
              </label>
              <button type="submit">Save changes</button>
            </form>
            <form method="post" action={`/links/${link.id}/collection`} class="stack">
              <input type="hidden" name="was" value={props.was} />
              <CollectionField name={props.collection} collections={props.collections} />
              <button type="submit" class="secondary">
                Save collection
              </button>
            </form>
            <div class="row states">
              {link.state === "active" ? (
                <>
                  <StateButton link={link} changeId={props.changeId()} to="deleted" label="Delete" />
                  <StateButton link={link} changeId={props.changeId()} to="blocked" label="Block as dangerous" />
                </>
              ) : (
                <StateButton
                  link={link}
                  changeId={props.changeId()}
                  to="active"
                  label={link.state === "blocked" ? "Unblock" : "Bring back"}
                />
              )}
            </div>
            <p class="hint">Deleted and blocked links keep their name, so nobody can take over a printed address.</p>
          </section>
        </div>
        <section class="past raised" aria-labelledby="history">
          <h2 id="history">History</h2>
          <div class="scroll">
            <table class="history">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Name</th>
                  <th>Led to</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {props.history.changes.map((change) => (
                  <tr>
                    <td>
                      <span class="when">{formatMoment(change.changed_at, settings.timeZone)}</span>
                      <span class="note">{change.changed_by}</span>
                    </td>
                    <td data-label="Name">
                      <code>/{change.name}</code>
                    </td>
                    <td data-label="Led to" class="full">
                      {change.url}
                      {change.pass === "all" && <span class="note">Passes all “?…” values on</span>}
                      {change.note !== "" && <span class="note">{change.note}</span>}
                    </td>
                    <td data-label="State">{STATE_LABEL[change.state]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {props.history.changes.length === 100 && (
            <p class="hint">Only the last 100 changes are shown. A backup contains all of them.</p>
          )}
        </section>
      </div>
    </Page>
  );
};

export function fileName(link: Link, extension: string): string {
  return `${link.name.replaceAll("/", "-")}-qr.${extension}`;
}

const StateButton: FC<{ link: Link; changeId: string; to: string; label: string }> = ({
  link,
  changeId,
  to,
  label,
}) => (
  <form method="post" action={`/links/${link.id}/state`}>
    <input type="hidden" name="previous_id" value={link.change_id} />
    <input type="hidden" name="change_id" value={changeId} />
    <button type="submit" name="state" value={to} class={to === "active" ? "secondary" : "secondary danger"}>
      {label}
    </button>
  </form>
);

const OtherDays: FC<{ link: Link; view: View; today: string }> = ({ link, view, today }) => (
  <details open={isCustom(view)}>
    <summary>Other days</summary>
    <form method="get" action={`/links/${link.id}#clicks`} class="row days">
      {(["unit", "source", "country", "device"] as const).map(
        (key) => view[key] !== undefined && <input type="hidden" name={key} value={view[key]} />,
      )}
      <label>
        From
        <input type="date" name="from" value={view.from} max={today} />
      </label>
      <label>
        To
        <input type="date" name="to" value={view.to} max={today} />
      </label>
      <button type="submit" class="secondary">
        Show
      </button>
    </form>
  </details>
);

const KIND_LABEL: Record<string, string> = {
  preview: "Link previews",
  bot: "Bots",
  prefetch: "Loaded in advance by a browser",
};
const VIA_LABEL: Record<string, string> = { link: "Short link", qr: "QR address" };
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const sourceLabel = (value: string): string =>
  value === "" ? "No tag" : value === UNKNOWN_SOURCE ? "Unknown tag" : value;

const FILTERS = [
  { key: "source", title: "Source", label: sourceLabel },
  { key: "country", title: "Country", label: formatCountry },
  { key: "device", title: "Device", label: capital },
] as const;

const Numbers: FC<{
  statistics: Statistics;
  view: View;
  today: string;
  settings: Settings;
  link: Link;
  children?: Child;
}> = (props) => {
  const { statistics, view, settings, link } = props;
  const filters = FILTERS.filter(({ key }) => view[key] !== undefined);
  const chosen = filters.length > 0 || isCustom(view);
  const machines = statistics.others.reduce((sum, row) => sum + row.clicks, 0);
  return (
    <>
      <div class="raised">
        {props.children}
        {settings.statistics === "off" && (
          <p class="hint">Counting is turned off in the settings. These are older numbers.</p>
        )}
        {filters.length > 0 && (
          <p class="row">
            Only
            {filters.map(({ key, title, label }) => (
              <a class="badge" href={viewAddress(link, view, { [key]: undefined })} title="Show the others again">
                {title}: {label(view[key] ?? "")} ×
              </a>
            ))}
          </p>
        )}
        <Metrics
          statistics={statistics}
          today={props.today}
          created={dayIn(settings.timeZone, new Date(link.created_at))}
        />
        {statistics.clicks === 0 ? (
          <p class="hint">
            {chosen
              ? "No clicks match this choice."
              : "Once people open the link, their days, countries and devices appear here."}
          </p>
        ) : (
          <Chart statistics={statistics} link={link} view={view} />
        )}
      </div>
      {statistics.clicks > 0 && (
        <div class="shares">
          <Shares
            title="Source"
            rows={statistics.sources}
            total={statistics.clicks}
            label={sourceLabel}
            only={(source) => viewAddress(link, view, { source })}
          />
          <Shares
            title="Country"
            rows={statistics.countries}
            total={statistics.clicks}
            label={formatCountry}
            mark={flag}
            only={(country) => viewAddress(link, view, { country })}
          />
          <Shares
            title="Device"
            rows={statistics.devices}
            total={statistics.clicks}
            label={capital}
            only={(device) => viewAddress(link, view, { device })}
          />
          <Shares
            title="Opened through"
            rows={statistics.vias}
            total={statistics.clicks}
            label={(value) => VIA_LABEL[value] ?? value}
          />
          {statistics.names.length > 1 && (
            <Shares
              title="Name used"
              rows={statistics.names}
              total={statistics.clicks}
              label={(value) => `/${value}`}
            />
          )}
        </div>
      )}
      {machines > 0 && (
        <p class="hint">
          Not included:{" "}
          {statistics.others
            .map((row) => `${KIND_LABEL[row.value] ?? row.value} ${formatNumber(row.clicks)}`)
            .join(", ")}
          .
        </p>
      )}
      <details>
        <summary>What these numbers cannot tell you</summary>
        <ul>
          <li>A click is one visit. The same person clicking twice counts twice.</li>
          <li>
            Bots that pretend to be a person are counted as people, and anyone can open a link many times on purpose.
          </li>
          <li>A few clicks can be missing if the database was busy.</li>
          <li>
            “QR address” means the address inside the code was opened. Someone may have copied it instead of scanning.
          </li>
          <li>
            Days follow the time zone {settings.timeZone}. This link was created on{" "}
            {formatMoment(link.created_at, settings.timeZone)}.
          </li>
          <li>YouTube, Google Analytics and others count differently, so their numbers will not match.</li>
        </ul>
      </details>
    </>
  );
};

/** The total, and beside it what stands out in the range. */
const Metrics: FC<{ statistics: Statistics; today: string; created: string }> = ({ statistics, today, created }) => {
  const { clicks, days, from, to, sinceFirst } = statistics;
  const best = days.reduce((most, day) => (day.clicks > most.clicks ? day : most), { value: "", clicks: 0 });
  const qr = statistics.vias.find((row) => row.value === "qr")?.clicks ?? 0;
  // Days before the link existed would make the average too low. A range without a first day starts with the first click, not with the link.
  const start = sinceFirst || created > from ? created : from;
  // After the time zone was moved, the first click can belong to a day before the link's.
  const first = days.find((day) => day.clicks > 0)?.value ?? start;
  const average = clicks / countDaysBetween(first < start ? first : start, to);
  return (
    <div class="metrics">
      <p class="total">
        <strong>{formatNumber(clicks)}</strong> {clicks === 1 ? "click" : "clicks"}
      </p>
      {clicks > 0 && (
        <>
          <p>
            <strong>{formatNumber(Math.round(average * 10) / 10)}</strong> a day on average
          </p>
          <p>
            <strong>{formatNumber(best.clicks)}</strong> on the best day,{" "}
            {formatDate(best.value, "UTC", new Date(today))}
          </p>
          <p>
            <strong>{formatNumber(qr)}</strong> through the QR code
          </p>
        </>
      )}
    </div>
  );
};

const PLOT = 200;

const Chart: FC<{ statistics: Statistics; link: Link; view: View }> = ({ statistics, link, view }) => {
  const { unit, bars } = toBars(statistics.days, view.unit);
  const units = possibleUnits(statistics.days.length);
  const highest = Math.max(...bars.map((bar) => bar.clicks), 1);
  const top = scaleTop(highest);
  const slot = 100 / bars.length;
  const percent = (value: number) => `${value.toFixed(3)}%`;
  // Few bars would become very wide, so they get a fixed width around the middle of their place.
  const place = (index: number) =>
    bars.length <= 14
      ? { x: percent((index + 0.5) * slot), width: "24", transform: "translate(-12 0)" }
      : { x: percent((index + 0.15) * slot), width: percent(slot * 0.7) };
  // Text near an edge grows away from it.
  const text = (index: number) => {
    const middle = (index + 0.5) * slot;
    if (middle < 12) return { x: percent(index * slot), "text-anchor": "start" };
    if (middle > 88) return { x: percent((index + 1) * slot), "text-anchor": "end" };
    return { x: percent(middle), "text-anchor": "middle" };
  };
  const apart = Math.ceil(bars.length / 4);
  return (
    <figure>
      {units.length > 1 && (
        <nav class="segments" aria-label="Add up by">
          {units.map((one) => (
            <a href={viewAddress(link, view, { unit: one })} aria-current={one === unit ? "true" : undefined}>
              {one}s
            </a>
          ))}
        </nav>
      )}
      <div class="plot">
        <div class="scale" aria-hidden="true">
          <span>{formatNumber(top)}</span>
          <span>{formatNumber(top / 2)}</span>
          <span>0</span>
        </div>
        <svg
          class="chart"
          height={PLOT}
          role="img"
          aria-label={`Clicks per ${unit.toLowerCase()}. The highest is ${highest}. The table below has every number.`}
        >
          {[0, PLOT / 2, PLOT].map((y) => (
            <line x1="0" x2="100%" y1={y} y2={y} />
          ))}
          {bars.map((bar, index) => {
            const size = bar.clicks === 0 ? 0 : Math.max(3, (bar.clicks / top) * PLOT);
            return (
              <g>
                <rect class="place" x={percent(index * slot)} width={percent(slot)} height={PLOT} />
                <rect class="value" {...place(index)} y={(PLOT - size).toFixed(1)} height={size.toFixed(1)} rx="2" />
                <text class="tip" y="-10" {...text(index)}>
                  {`${bar.label}: ${formatNumber(bar.clicks)}`}
                </text>
                {(bars.length - 1 - index) % apart === 0 && (
                  <text class="tick" y={PLOT + 20} {...text(index)}>
                    {bar.label.replace("Week of ", "")}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <details>
        <summary>Show as a table</summary>
        <table class="plain">
          <thead>
            <tr>
              <th>{unit}</th>
              <th class="number">Clicks</th>
            </tr>
          </thead>
          <tbody>
            {bars.toReversed().map((bar) => (
              <tr>
                <td>{bar.label}</td>
                <td class="number">{formatNumber(bar.clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
};

const SHOWN = 8;
/** Below this many clicks a percentage would look more certain than it is. */
const ENOUGH_FOR_PERCENT = 30;

const Shares: FC<{
  title: string;
  rows: Share[];
  total: number;
  label: (value: string) => string;
  /** A small picture in front of the label. */
  mark?: (value: string) => string;
  /** The address that shows only the clicks with this value. */
  only?: (value: string) => string;
}> = ({ title, rows, total, label, mark, only }) => {
  const most = Math.max(...rows.map((row) => row.clicks), 1);
  const line = (row: Share) => (
    <tr>
      <td class="share">
        <svg class="bar" aria-hidden="true">
          <rect width={`${((row.clicks / most) * 100).toFixed(1)}%`} height="100%" rx="4" />
        </svg>
        <span>
          {mark && <i aria-hidden="true">{mark(row.value)}</i>}
          {only ? <a href={only(row.value)}>{label(row.value)}</a> : label(row.value)}
        </span>
      </td>
      <td class="number">
        {formatNumber(row.clicks)}
        {total >= ENOUGH_FOR_PERCENT && <small> {Math.round((row.clicks / total) * 100)}%</small>}
      </td>
    </tr>
  );
  return (
    <div class="raised">
      <table class="plain">
        <caption>{title}</caption>
        <thead class="hidden">
          <tr>
            <th>{title}</th>
            <th>Clicks</th>
          </tr>
        </thead>
        <tbody>{rows.slice(0, SHOWN).map(line)}</tbody>
      </table>
      {rows.length > SHOWN && (
        <details>
          <summary>{rows.length - SHOWN} more</summary>
          <table class="plain">
            <thead class="hidden">
              <tr>
                <th>{title}</th>
                <th>Clicks</th>
              </tr>
            </thead>
            <tbody>{rows.slice(SHOWN).map(line)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
};
