import type { FC } from "hono/jsx";
import { RANDOM_LENGTH } from "../links/name.ts";
import { SETTING_KEYS, type SettingValues, type Settings } from "../settings.ts";
import { FREE_COUNTED_REQUESTS, FREE_DAILY_REQUESTS, type Usage, requestsAt } from "../usage.ts";
import { type Message, Page } from "./layout.tsx";
import { LANGUAGES, type Texts } from "./texts/index.ts";

export const SourcesPage: FC<{
  t: Texts;
  email: string;
  message?: Message | undefined;
  sources: string[];
}> = ({ t, ...props }) => (
  <Page t={t} title={t.sources.title} section="sources" email={props.email} message={props.message}>
    <h1>{t.sources.title}</h1>
    <p class="lead">{t.sources.lead()}</p>
    <form method="post" action="/sources" class="inline raised">
      <label>
        {t.sources.name} <small>{t.sources.nameHint}</small>
        <input name="name" required autocapitalize="none" spellcheck={false} />
      </label>
      <button type="submit" name="action" value="add">
        {t.sources.add}
      </button>
    </form>
    {props.sources.length === 0 ? (
      <p class="empty raised">{t.sources.none}</p>
    ) : (
      <ul class="sources panel">
        {props.sources.map((source) => (
          <li>
            <code>{source}</code>
            <form method="post" action="/sources">
              <input type="hidden" name="name" value={source} />
              <button type="submit" name="action" value="remove" class="quiet" aria-label={t.sources.removeOne(source)}>
                {t.sources.remove}
              </button>
            </form>
          </li>
        ))}
      </ul>
    )}
    <p class="hint">{t.sources.hint}</p>
  </Page>
);

/** Requests, or written rows, from which the owner is warned. The free plan has the same daily limit for both. */
const WARN_FROM = FREE_DAILY_REQUESTS / 2;

export const SettingsPage: FC<{
  t: Texts;
  email: string;
  message?: Message | undefined;
  /** What the form shows. */
  /** What the form shows, which is what the owner typed if that was refused. */
  settings: Settings;
  /** What is stored now. */
  stored: Settings;
  /** What was stored when the owner opened the form. */
  was: SettingValues;
  usage: Usage;
  zones: readonly string[];
}> = ({ t, ...props }) => {
  const { statistics, details, plan } = props.stored;
  const { requests } = props.usage;
  const typed = props.settings;
  const level = typed.details === "on" && typed.statistics === "basic" ? "full" : typed.statistics;
  const countedUntil = requestsAt(FREE_COUNTED_REQUESTS, props.usage, details);
  return (
    <Page t={t} title={t.settings.title} section="settings" email={props.email} message={props.message}>
      <h1>{t.settings.title}</h1>
      <form method="post" action="/settings" class="options raised">
        {SETTING_KEYS.map((key) => (
          <input type="hidden" name={`was_${key}`} value={props.was[key]} />
        ))}
        <fieldset>
          <legend>{t.settings.statistics}</legend>
          <label class="choice tile">
            <input type="radio" name="statistics" value="off" checked={level === "off"} />
            <span>
              {t.settings.off}
              <small>{t.settings.offHint}</small>
            </span>
          </label>
          <label class="choice tile">
            <input type="radio" name="statistics" value="basic" checked={level === "basic"} />
            <span>
              {t.settings.basic}
              <small>{t.settings.basicHint}</small>
            </span>
          </label>
          <label class="choice tile">
            <input type="radio" name="statistics" value="full" checked={level === "full"} />
            <span>
              {t.details.full}
              <small>{t.details.fullHint}</small>
            </span>
          </label>
          <p class="hint">{t.details.privacy()}</p>
          {typed.plan === "free" && (
            <>
              <table class="plain costs">
                <thead>
                  <tr>
                    <th>{t.details.level}</th>
                    <th class="number">{t.details.rows}</th>
                    <th class="number">{t.details.until}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{t.settings.basic}</td>
                    <td class="number">1</td>
                    <td class="number">{t.format.number(FREE_COUNTED_REQUESTS)}</td>
                  </tr>
                  <tr>
                    <td>{t.details.full}</td>
                    <td class="number">2</td>
                    <td class="number">{t.format.number(FREE_COUNTED_REQUESTS / 2)}</td>
                  </tr>
                </tbody>
              </table>
              <p class="hint">{t.details.costs(FREE_DAILY_REQUESTS, FREE_COUNTED_REQUESTS)}</p>
            </>
          )}
        </fieldset>
        <label>
          {t.settings.timeZone} <small>{t.settings.timeZoneHint}</small>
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
          {t.settings.randomLength}{" "}
          <small>{t.settings.randomLengthHint(RANDOM_LENGTH.shortest, RANDOM_LENGTH.longest)}</small>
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
          {t.settings.plan} <small>{t.settings.planHint}</small>
          <select name="plan">
            <option value="free" selected={props.settings.plan === "free"}>
              {t.settings.free}
            </option>
            <option value="paid" selected={props.settings.plan === "paid"}>
              {t.settings.paid}
            </option>
          </select>
        </label>
        <label>
          {t.settings.searchEngines} <small>{t.settings.searchEnginesHint}</small>
          <select name="search_engines">
            <option value="hide" selected={props.settings.searchEngines === "hide"}>
              {t.settings.hide}
            </option>
            <option value="show" selected={props.settings.searchEngines === "show"}>
              {t.settings.show}
            </option>
          </select>
        </label>
        <label>
          {t.settings.language} <small>{t.settings.languageHint}</small>
          <select name="language">
            <option value="auto" selected={props.settings.language === "auto"}>
              {t.settings.automatic}
            </option>
            {/* Each language is called what its readers call it, so everyone finds theirs. */}
            {Object.entries(LANGUAGES).map(([language, { name }]) => (
              <option value={language} selected={props.settings.language === language}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">{t.settings.save}</button>
      </form>

      <section class="raised setting">
        <h2 id="requests">{t.settings.requests}</h2>
        <p>
          {plan === "paid"
            ? t.settings.requestsPaid(requests)
            : statistics === "off"
              ? t.details.requestsOff(requests, FREE_DAILY_REQUESTS)
              : props.usage.rows < FREE_COUNTED_REQUESTS
                ? t.settings.requestsFree(requests, countedUntil, FREE_DAILY_REQUESTS)
                : t.details.requestsStopped(requests, FREE_DAILY_REQUESTS)}
        </p>
        {plan === "free" && (
          <meter
            aria-labelledby="requests"
            min={0}
            max={FREE_DAILY_REQUESTS}
            low={statistics === "off" ? WARN_FROM : requestsAt(WARN_FROM, props.usage, details)}
            high={statistics === "off" ? FREE_DAILY_REQUESTS : countedUntil}
            optimum={0}
            value={requests}
          >
            {Math.round((requests / FREE_DAILY_REQUESTS) * 100)}%
          </meter>
        )}
      </section>

      <section class="raised setting">
        <h2>{t.settings.backup}</h2>
        <p>{t.settings.backupText()}</p>
      </section>
    </Page>
  );
};

/** Warns the owner once the free plan's limits come close. With details, that is after fewer requests. */
export function usageMessage(t: Texts, settings: Settings, today: Usage): Message | undefined {
  const { requests, rows } = today;
  const counting = settings.statistics !== "off";
  if (settings.plan === "paid" || (counting ? rows : requests) < WARN_FROM) return undefined;
  const text = !counting
    ? t.details.manyRequestsOff(requests, FREE_DAILY_REQUESTS)
    : rows < FREE_COUNTED_REQUESTS
      ? t.problems.manyRequests(
          requests,
          requestsAt(FREE_COUNTED_REQUESTS, today, settings.details),
          FREE_DAILY_REQUESTS,
        )
      : t.problems.tooManyRequests(requests, FREE_DAILY_REQUESTS);
  return { kind: "problem", text };
}

export const ProblemPage: FC<{ t: Texts; problem: keyof Texts["problemPages"]; email?: string | undefined }> = ({
  t,
  problem,
  email,
}) => {
  const { title, text } = t.problemPages[problem];
  return (
    <Page t={t} title={title} {...(email === undefined ? {} : { email })}>
      <h1>{title}</h1>
      <p>{text}</p>
    </Page>
  );
};
