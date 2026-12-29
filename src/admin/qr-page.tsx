import type { FC } from "hono/jsx";
import { type Design, makeCode, toSvg } from "../qr/qr.ts";
import { PLAIN } from "../qr/store.ts";
import { type Message, Page } from "./layout.tsx";
import type { Texts } from "./texts/index.ts";

export const QrPage: FC<{
  t: Texts;
  email: string;
  host: string;
  message?: Message | undefined;
  /** What the form shows. */
  design: Design;
  /** Whether a design is saved, so that there is something to go back from. */
  saved: boolean;
}> = ({ t, design, ...props }) => {
  // No link can have the name "q/", so the example never leads to somebody's page and counts no click.
  const example = (look: Design) => toSvg(makeCode(`https://${props.host}/q/`, look));
  return (
    <Page t={t} title={t.design.title} section="links" email={props.email} message={props.message}>
      <p class="back">
        <a href="/">{t.list.title}</a>
      </p>
      <h1>{t.design.title}</h1>
      <p class="lead">{t.design.lead}</p>
      <div class="design">
        <section class="raised" aria-labelledby="preview">
          <h2 id="preview">{t.design.preview}</h2>
          <div class="qr">
            <img
              src={`data:image/svg+xml,${encodeURIComponent(example(design))}`}
              alt={t.design.previewOf}
              width="200"
              height="200"
            />
          </div>
          <p class="hint">{t.design.example}</p>
          <p class="hint" data-without-script>
            {t.design.afterSaving}
          </p>
        </section>
        {/* The script draws the preview from these two codes. It puts the chosen colors and image in place of theirs. */}
        <form
          method="post"
          action="/qr"
          enctype="multipart/form-data"
          class="stack raised"
          data-plain={example(PLAIN)}
          data-with-image={example({ ...PLAIN, image: "AAAA" })}
          data-unreadable={t.design.unreadable}
        >
          <div class="pair">
            <label>
              {t.design.dark} <small>{t.design.darkHint}</small>
              <input type="color" name="dark" value={design.dark} />
            </label>
            <label>
              {t.design.light} <small>{t.design.lightHint}</small>
              <input type="color" name="light" value={design.light} />
            </label>
          </div>
          <div>
            {/* The image as it is now. Without it, a refused form would lose it, because a page cannot fill in a file. */}
            <input type="hidden" name="image" value={design.image ?? ""} />
            <label>
              {t.design.image} <small>{t.design.imageHint}</small>
              <input type="file" name="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" />
            </label>
            <p class="hint" data-without-script>
              {t.design.onlyPng}
            </p>
          </div>
          <label class="choice">
            <input type="checkbox" name="no_image" checked={design.image === null} />
            <span>{t.design.noImage}</span>
          </label>
          <div class="row">
            <button type="submit">{t.design.save}</button>
            {props.saved && (
              <button type="submit" name="plain" value="yes" class="secondary" formnovalidate>
                {t.design.reset}
              </button>
            )}
          </div>
          <p class="hint">{t.design.saveHint}</p>
          <p class="hint">{t.design.noHistory}</p>
        </form>
      </div>
    </Page>
  );
};
