import type { Child, FC } from "hono/jsx";
import { addDays, countDaysBetween, dayIn } from "../clicks/day.ts";
import type { Details, Filter, Share, Statistics } from "../clicks/store.ts";
import { type Browser, type System, UNKNOWN_SITE, UNKNOWN_SOURCE } from "../clicks/visitor.ts";
import type { Change, Link } from "../links/store.ts";
import type { Code } from "../qr/qr.ts";
import type { Settings } from "../settings.ts";
import { type Bar, type Unit, flag, possibleUnits, scaleTop, toBars } from "./format.ts";
import { CopyButton, type Message, Page } from "./layout.tsx";
import { CollectionField } from "./links-page.tsx";
import type { Texts } from "./texts/index.ts";

export const RANGES = ["7", "28", "90", "all"] as const;
type Range = (typeof RANGES)[number];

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

/** Each day can name dozens of sites. Adding up more days than this could take longer than the free plan allows. */
const LONGEST_DETAILS = 366;

/** The days whose details the page shows: the newest of a long range, and none while only some clicks are shown. */
export function detailDays(view: View, { from, to }: Statistics): { from: string; to: string } | undefined {
  if (view.source !== undefined || view.country !== undefined || view.device !== undefined) return undefined;
  const earliest = addDays(to, 1 - LONGEST_DETAILS);
  return { from: from > earliest ? from : earliest, to };
}

export interface EditInput {
  name: string;
  url: string;
  note: string;
  passAll: boolean;
  /** The change the editor was looking at. It stays the same when the form comes back with a problem. */
  previousId: string;
}

/** The code of a link and its downloads. With a design, the plain black one stays available. */
const QrCode: FC<{ t: Texts; link: Link; address: string; code: Code }> = ({ t, link, address, code }) => {
  const file = (type: string, plain = "") => `/links/${link.id}/qr.${type}?change=${link.change_id}${plain}`;
  const hasImage = Boolean(code.design?.image);
  return (
    <div class="qr">
      <img src={file("svg")} alt={t.link.qr(address)} width="200" height="200" />
      <div>
        <p class="row">
          <a class="button secondary" href={file("svg")} download={fileName(link, "svg")}>
            {t.link.svg}
          </a>
          {/* The Worker cannot draw the image into a PNG, so the script draws the picture above, this many squares wide. */}
          <a
            class="button secondary"
            href={file("png")}
            download={fileName(link, "png")}
            data-draw={hasImage ? code.modules.length : undefined}
          >
            {t.link.png}
          </a>
        </p>
        {hasImage && (
          <p class="hint" data-without-script>
            {t.design.pngWithoutImage}
          </p>
        )}
        <p class="hint">{t.link.print((code.smallestMillimeters / 10).toFixed(1))}</p>
        <p class="hint looks">
          <a href="/qr">{t.design.change}</a>
          {code.design && (
            <>
              <a href={file("svg", "&plain")} download={fileName(link, "svg")}>
                {t.design.plainSvg}
              </a>
              <a href={file("png", "&plain")} download={fileName(link, "png")}>
                {t.design.plainPng}
              </a>
            </>
          )}
        </p>
      </div>
    </div>
  );
};

export const LinkPage: FC<{
  t: Texts;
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
  /** Missing while only some clicks are shown. */
  details: Details | undefined;
  code: Code;
}> = (props) => {
  const { t, link, input, settings } = props;
  const address = `https://${props.host}/${link.name}`;
  const oldNames = props.history.names.filter((name) => name !== link.name);
  return (
    <Page t={t} title={link.name} section="links" email={props.email} message={props.message}>
      <p class="back">
        <a href="/">{t.list.title}</a>
      </p>
      <div class="title">
        <h1 class={link.state}>
          <span class="host">{props.host}/</span>
          {link.name}
        </h1>
        {link.state !== "active" && <span class={`badge ${link.state}`}>{t.states[link.state]}</span>}
        <div class="actions">
          <CopyButton t={t} text={address} label={t.link.copy} class="" />
          <a class="button secondary" href={address} rel="noreferrer">
            {t.link.open}
          </a>
        </div>
      </div>
      <p class="leads">
        {t.link.url} <a href={link.url}>{link.url}</a>
      </p>
      {oldNames.length > 0 && (
        <p class="hint">
          {link.state === "active" ? t.link.oldNames : t.link.oldNamesReserved}
          {oldNames.map((name, index) => (
            <>
              {index > 0 && t.link.comma}
              <code>/{name}</code>
            </>
          ))}
        </p>
      )}

      <div class="columns">
        <section class="clicks" aria-labelledby="clicks">
          <Numbers
            t={t}
            statistics={props.statistics}
            details={props.details}
            view={props.view}
            today={props.today}
            settings={settings}
            link={link}
          >
            <div class="heading">
              <h2 id="clicks">{t.statistics.title}</h2>
              <nav class="segments" aria-label={t.statistics.range}>
                {RANGES.map((range) => (
                  <a
                    href={viewAddress(link, props.view, { range, from: undefined, to: undefined })}
                    aria-current={range === props.view.range && !isCustom(props.view) ? "true" : undefined}
                  >
                    {t.statistics.ranges[range]}
                  </a>
                ))}
              </nav>
            </div>
            <OtherDays t={t} link={link} view={props.view} today={props.today} />
          </Numbers>
        </section>
        <div class="aside">
          <section class="raised" aria-labelledby="share">
            <h2 id="share">{t.link.share}</h2>
            <QrCode t={t} link={link} address={address} code={props.code} />
            <h3>{t.link.places}</h3>
            {props.sources.length === 0 ? (
              <p class="hint">{t.link.noSources()}</p>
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
                    <CopyButton t={t} text={`${address}?tag=${source}`} label={t.link.copyFor(source)} class="mini" />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section class="raised" aria-labelledby="edit">
            <h2 id="edit">{t.link.edit}</h2>
            <form method="post" action={`/links/${link.id}`} class="stack">
              <input type="hidden" name="previous_id" value={input.previousId} />
              <input type="hidden" name="change_id" value={props.changeId()} />
              <label>
                {t.link.url}
                <input name="url" value={input.url} required inputmode="url" autocapitalize="none" spellcheck={false} />
              </label>
              <label>
                {t.link.name} <small>{t.link.nameHint}</small>
                <input name="name" value={input.name} required autocapitalize="none" spellcheck={false} />
              </label>
              <label>
                {t.link.note}
                <textarea name="note" rows={2}>
                  {input.note}
                </textarea>
              </label>
              <label class="choice">
                <input type="checkbox" name="pass_all" checked={input.passAll} />
                <span>
                  {t.link.passAll}
                  <small>{t.link.passAllHint()}</small>
                </span>
              </label>
              <button type="submit">{t.link.save}</button>
            </form>
            <form method="post" action={`/links/${link.id}/collection`} class="stack">
              <input type="hidden" name="was" value={props.was} />
              <CollectionField t={t} name={props.collection} collections={props.collections} />
              <button type="submit" class="secondary">
                {t.collection.save}
              </button>
            </form>
            <div class="row states">
              {link.state === "active" ? (
                <>
                  <StateButton link={link} changeId={props.changeId()} to="deleted" label={t.link.delete} />
                  <StateButton link={link} changeId={props.changeId()} to="blocked" label={t.link.block} />
                </>
              ) : (
                <StateButton
                  link={link}
                  changeId={props.changeId()}
                  to="active"
                  label={link.state === "blocked" ? t.link.unblock : t.link.restore}
                />
              )}
            </div>
            <p class="hint">{t.link.keepsName}</p>
          </section>
        </div>
        <section class="past raised" aria-labelledby="history">
          <h2 id="history">{t.link.history}</h2>
          <div class="scroll">
            <table class="history">
              <thead>
                <tr>
                  <th>{t.link.when}</th>
                  <th>{t.link.name}</th>
                  <th>{t.link.ledTo}</th>
                  <th>{t.link.state}</th>
                </tr>
              </thead>
              <tbody>
                {props.history.changes.map((change) => (
                  <tr>
                    <td>
                      <span class="when">{t.format.moment(change.changed_at, settings.timeZone)}</span>
                      <span class="note">{change.changed_by}</span>
                    </td>
                    <td data-label={t.link.name}>
                      <code>/{change.name}</code>
                    </td>
                    <td data-label={t.link.ledTo} class="full">
                      {change.url}
                      {change.pass === "all" && <span class="note">{t.link.passedAll}</span>}
                      {change.note !== "" && <span class="note">{change.note}</span>}
                    </td>
                    <td data-label={t.link.state}>{t.states[change.state]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {props.history.changes.length === 100 && <p class="hint">{t.link.longHistory}</p>}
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

const OtherDays: FC<{ t: Texts; link: Link; view: View; today: string }> = ({ t, link, view, today }) => (
  <details open={isCustom(view)}>
    <summary>{t.statistics.otherDays}</summary>
    <form method="get" action={`/links/${link.id}#clicks`} class="row days">
      {(["unit", "source", "country", "device"] as const).map(
        (key) => view[key] !== undefined && <input type="hidden" name={key} value={view[key]} />,
      )}
      <label>
        {t.statistics.from}
        <input type="date" name="from" value={view.from} max={today} />
      </label>
      <label>
        {t.statistics.to}
        <input type="date" name="to" value={view.to} max={today} />
      </label>
      <button type="submit" class="secondary">
        {t.statistics.show}
      </button>
    </form>
  </details>
);

/** The text for a value from the database, or the value itself if an import brought an unusual one. */
const textFor = (texts: { [value: string]: string }, value: string): string =>
  (Object.hasOwn(texts, value) ? texts[value] : undefined) ?? value;

const countryLabel = (t: Texts, code: string): string =>
  code === "" ? t.statistics.unknownCountry : code === "T1" ? t.statistics.tor : t.format.country(code);

const sourceLabel = (t: Texts, value: string): string =>
  value === "" ? t.statistics.noTag : value === UNKNOWN_SOURCE ? t.statistics.unknownTag : value;

/** The parts of the statistics that can be a filter, with the name of each and of its values. */
const FILTERS = [
  { key: "source", label: sourceLabel },
  { key: "country", label: countryLabel },
  { key: "device", label: (t: Texts, value: string) => textFor(t.statistics.devices, value) },
] as const;

const Numbers: FC<{
  t: Texts;
  statistics: Statistics;
  details: Details | undefined;
  view: View;
  today: string;
  settings: Settings;
  link: Link;
  children?: Child;
}> = (props) => {
  const { t, statistics, view, settings, link } = props;
  const filters = FILTERS.filter(({ key }) => view[key] !== undefined);
  const chosen = filters.length > 0 || isCustom(view);
  const machines = statistics.others.reduce((sum, row) => sum + row.clicks, 0);
  return (
    <>
      <div class="raised">
        {props.children}
        {settings.statistics === "off" && <p class="hint">{t.statistics.off}</p>}
        {filters.length > 0 && (
          <p class="row">
            {t.statistics.only}
            {filters.map(({ key, label }) => (
              <a class="badge" href={viewAddress(link, view, { [key]: undefined })} title={t.statistics.removeFilter}>
                {t.statistics.filter(t.statistics[key], label(t, view[key] ?? ""))}
              </a>
            ))}
          </p>
        )}
        <Metrics
          t={t}
          statistics={statistics}
          today={props.today}
          created={dayIn(settings.timeZone, new Date(link.created_at))}
        />
        {statistics.clicks === 0 ? (
          <p class="hint">{chosen ? t.statistics.noMatch : t.statistics.noClicks}</p>
        ) : (
          <Chart t={t} statistics={statistics} link={link} view={view} />
        )}
      </div>
      {statistics.clicks > 0 && (
        <div class="shares">
          <Shares
            t={t}
            title={t.statistics.source}
            rows={statistics.sources}
            total={statistics.clicks}
            label={(source) => sourceLabel(t, source)}
            only={(source) => viewAddress(link, view, { source })}
          />
          <Shares
            t={t}
            title={t.statistics.country}
            rows={statistics.countries}
            total={statistics.clicks}
            label={(country) => countryLabel(t, country)}
            mark={flag}
            only={(country) => viewAddress(link, view, { country })}
          />
          <Shares
            t={t}
            title={t.statistics.device}
            rows={statistics.devices}
            total={statistics.clicks}
            label={(device) => textFor(t.statistics.devices, device)}
            only={(device) => viewAddress(link, view, { device })}
          />
          <Shares
            t={t}
            title={t.statistics.via}
            rows={statistics.vias}
            total={statistics.clicks}
            label={(value) => textFor(t.statistics.vias, value)}
          />
          {statistics.names.length > 1 && (
            <Shares
              t={t}
              title={t.statistics.nameUsed}
              rows={statistics.names}
              total={statistics.clicks}
              label={(value) => `/${value}`}
            />
          )}
        </div>
      )}
      {statistics.clicks > 0 && (
        <DetailCards t={t} details={props.details} statistics={statistics} settings={settings} today={props.today} />
      )}
      {machines > 0 && (
        <p class="hint">
          {t.statistics.notIncluded(
            statistics.others
              .map((row) => `${textFor(t.statistics.kinds, row.value)} ${t.format.number(row.clicks)}`)
              .join(t.link.comma),
          )}
        </p>
      )}
      <details>
        <summary>{t.statistics.limits}</summary>
        <ul>
          {t.statistics.limitsList(settings.timeZone, t.format.moment(link.created_at, settings.timeZone))}
          {props.details !== undefined && props.details.hours.total > 0 && t.details.limitsList()}
        </ul>
      </details>
    </>
  );
};

/** These names are the same in every language. */
const SYSTEMS: Record<Exclude<System, "other">, string> = {
  windows: "Windows",
  ios: "iOS",
  android: "Android",
  chromeos: "ChromeOS",
  macos: "macOS",
  linux: "Linux",
};
const BROWSERS: Record<Exclude<Browser, "app" | "other">, string> = {
  edge: "Edge",
  opera: "Opera",
  samsung: "Samsung Internet",
  firefox: "Firefox",
  chrome: "Chrome",
  safari: "Safari",
};

/** Longer lists only happen when someone invents sites. A page with all of them would load slowly. */
const MOST_SITES = 100;

/**
 * Hours, systems, browsers and referring sites. The database keeps each on its own, so that they never describe one
 * visit together. They can also be missing for some days, so each card has a total of its own.
 */
const DetailCards: FC<{
  t: Texts;
  details: Details | undefined;
  statistics: Statistics;
  settings: Settings;
  today: string;
}> = ({ t, details, statistics, settings, today }) => {
  if (!details) return <p class="hint">{t.details.notWithFilter}</p>;
  const { since, hours, systems, browsers, sites } = details;
  const counting = settings.statistics !== "off";
  if (since === undefined)
    return <p class="hint">{counting && settings.details === "on" ? t.details.waiting : t.details.turnOn()}</p>;
  const longer = countDaysBetween(statistics.from, statistics.to) > LONGEST_DETAILS;
  const basis = (total: number) => t.details.basis(total, statistics.clicks);
  const hourly = hours.shares.map(({ value, clicks }) => ({ label: `${value}:00–${value}:59`, clicks }));
  return (
    <>
      {counting && settings.details === "off" && <p class="hint">{t.details.turnedOff}</p>}
      {longer && <p class="hint">{t.details.lastDays(LONGEST_DETAILS)}</p>}
      {since > statistics.from && (
        <p class="hint">{t.details.firstCounted(t.format.date(since, "UTC", new Date(today)))}</p>
      )}
      {hours.total === 0 ? (
        <p class="hint">{t.details.none}</p>
      ) : (
        <div class="shares">
          <div class="raised hours">
            <h3>{t.details.hour}</h3>
            <p class="hint">{basis(hours.total)}</p>
            <figure>
              <Plot
                t={t}
                bars={hourly}
                rows={hourly}
                name={t.details.hour}
                chart={t.details.chart(Math.max(...hourly.map((bar) => bar.clicks)))}
                tick={(index) => (index % 6 === 0 ? `${hours.shares[index]?.value ?? ""}:00` : undefined)}
              />
            </figure>
          </div>
          <Shares
            t={t}
            title={t.details.system}
            basis={basis(systems.total)}
            rows={systems.shares}
            total={systems.total}
            label={(value) => textFor({ ...SYSTEMS, other: t.details.other }, value)}
          />
          <Shares
            t={t}
            title={t.details.browser}
            basis={basis(browsers.total)}
            rows={browsers.shares}
            total={browsers.total}
            label={(value) => textFor({ ...BROWSERS, app: t.details.inApp, other: t.details.other }, value)}
          />
          {/* Strangers can invent a site, so its name is only text here and never a link. */}
          <Shares
            t={t}
            title={t.details.site}
            basis={basis(sites.total)}
            rows={sites.shares.slice(0, MOST_SITES)}
            total={sites.total}
            label={(site) => (site === "" ? t.details.noSite : site === UNKNOWN_SITE ? t.details.unknownSite : site)}
            rest={sites.shares.length > MOST_SITES ? t.details.mostSites(MOST_SITES) : undefined}
          />
        </div>
      )}
    </>
  );
};

/** The total, and beside it what stands out in the range. */
const Metrics: FC<{ t: Texts; statistics: Statistics; today: string; created: string }> = ({
  t,
  statistics,
  today,
  created,
}) => {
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
      <p class="total">{t.statistics.total(clicks)}</p>
      {clicks > 0 && (
        <>
          <p>{t.statistics.average(Math.round(average * 10) / 10)}</p>
          <p>{t.statistics.best(best.clicks, t.format.date(best.value, "UTC", new Date(today)))}</p>
          <p>{t.statistics.throughQr(qr)}</p>
        </>
      )}
    </div>
  );
};

const PLOT = 200;

const Chart: FC<{ t: Texts; statistics: Statistics; link: Link; view: View }> = ({ t, statistics, link, view }) => {
  const { unit, bars } = toBars(statistics.days, t.format.day, view.unit);
  const full = (label: string): string => (unit === "Week" ? t.statistics.weekOf(label) : label);
  const units = possibleUnits(statistics.days.length);
  const highest = Math.max(...bars.map((bar) => bar.clicks), 1);
  const named = bars.map((bar) => ({ ...bar, label: full(bar.label) }));
  const apart = Math.ceil(bars.length / 4);
  return (
    <figure>
      {units.length > 1 && (
        <nav class="segments" aria-label={t.statistics.unit}>
          {units.map((one) => (
            <a href={viewAddress(link, view, { unit: one })} aria-current={one === unit ? "true" : undefined}>
              {t.statistics.units[one].tab}
            </a>
          ))}
        </nav>
      )}
      <Plot
        t={t}
        bars={named}
        rows={named.toReversed()}
        name={t.statistics.units[unit].name}
        chart={t.statistics.units[unit].chart(highest)}
        tick={(index) => ((bars.length - 1 - index) % apart === 0 ? bars[index]?.label : undefined)}
      />
    </figure>
  );
};

/** Bars on a scale from 0, and the same numbers as a table. */
const Plot: FC<{
  t: Texts;
  bars: Bar[];
  /** The bars in the order of the table. */
  rows: Bar[];
  /** What a bar stands for, such as a day. */
  name: string;
  /** Describes the chart to someone who cannot see it. */
  chart: string;
  /** The text below a bar. Only some bars have room for one. */
  tick: (index: number) => string | undefined;
}> = ({ t, bars, rows, name, chart, tick }) => {
  const top = scaleTop(Math.max(...bars.map((bar) => bar.clicks), 1));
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
  return (
    <>
      <div class="plot">
        <div class="scale" aria-hidden="true">
          <span>{t.format.number(top)}</span>
          <span>{t.format.number(top / 2)}</span>
          <span>0</span>
        </div>
        <svg class="chart" height={PLOT} role="img" aria-label={chart}>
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
                  {t.statistics.bar(bar.label, bar.clicks)}
                </text>
                {tick(index) !== undefined && (
                  <text class="tick" y={PLOT + 20} {...text(index)}>
                    {tick(index)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <details>
        <summary>{t.statistics.table}</summary>
        <table class="plain">
          <thead>
            <tr>
              <th>{name}</th>
              <th class="number">{t.statistics.clicks}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((bar) => (
              <tr>
                <td>{bar.label}</td>
                <td class="number">{t.format.number(bar.clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
};

const SHOWN = 8;
/** Below this many clicks a percentage would look more certain than it is. */
const ENOUGH_FOR_PERCENT = 30;

const Shares: FC<{
  t: Texts;
  title: string;
  rows: Share[];
  total: number;
  label: (value: string) => string;
  /** A small picture in front of the label. */
  mark?: (value: string) => string;
  /** The address that shows only the clicks with this value. */
  only?: (value: string) => string;
  /** Which clicks the numbers are about, if not all. */
  basis?: string;
  /** Said below the list if it is not complete. */
  rest?: string | undefined;
}> = ({ t, title, rows, total, label, mark, only, basis, rest }) => {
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
        {t.format.number(row.clicks)}
        {total >= ENOUGH_FOR_PERCENT && <small> {Math.round((row.clicks / total) * 100)}%</small>}
      </td>
    </tr>
  );
  return (
    <div class="raised">
      <table class="plain">
        <caption>
          {title}
          {basis !== undefined && <small>{basis}</small>}
        </caption>
        <thead class="hidden">
          <tr>
            <th>{title}</th>
            <th>{t.statistics.clicks}</th>
          </tr>
        </thead>
        <tbody>{rows.slice(0, SHOWN).map(line)}</tbody>
      </table>
      {rows.length > SHOWN && (
        <details>
          <summary>{t.statistics.more(rows.length - SHOWN)}</summary>
          <table class="plain">
            <thead class="hidden">
              <tr>
                <th>{title}</th>
                <th>{t.statistics.clicks}</th>
              </tr>
            </thead>
            <tbody>{rows.slice(SHOWN).map(line)}</tbody>
          </table>
          {rest !== undefined && <p class="hint">{rest}</p>}
        </details>
      )}
    </div>
  );
};
