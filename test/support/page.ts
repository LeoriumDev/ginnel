import { ADMIN, type Options, adminGet, adminPost } from "./site.ts";

interface Node {
  tag: string;
  attributes: Map<string, string>;
  children: (Node | string)[];
  parent: Node | undefined;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
const decode = (text: string): string =>
  text.replaceAll(/&(#?\w+);/g, (entity, name: string) => ENTITIES[name] ?? entity);
const EMPTY = new Set(["input", "meta", "link", "img", "br", "rect", "line", "path", "ellipse"]);

async function parse(response: Response): Promise<Node> {
  const root: Node = { tag: "", attributes: new Map(), children: [], parent: undefined };
  let place = root;
  await new HTMLRewriter()
    .on("*", {
      element(element) {
        const attributes = new Map([...element.attributes].map(([name, value]) => [name!, decode(value!)]));
        const node: Node = { tag: element.tagName, attributes, children: [], parent: place };
        place.children.push(node);
        if (EMPTY.has(node.tag)) return;
        place = node;
        element.onEndTag(() => {
          place = node.parent!;
        });
      },
    })
    .onDocument({
      text(chunk) {
        place.children.push(chunk.text);
      },
    })
    .transform(response)
    .text();
  return root;
}

/** Every element with this tag inside a node, in the order of the page. */
function all(node: Node, tag: string): Node[] {
  return node.children.flatMap((child) =>
    typeof child === "string" ? [] : [...(child.tag === tag ? [child] : []), ...all(child, tag)],
  );
}

/** What a person can read. Pieces from different elements are separated by a space. */
function words(node: Node): string {
  const collect = (part: Node | string): string => {
    if (typeof part === "string") return part;
    if (part.attributes.has("hidden") || part.attributes.get("aria-hidden") === "true") return " ";
    if (["script", "style"].includes(part.tag)) return " ";
    return ` ${part.children.map(collect).join("")} `;
  };
  return decode(node.children.map(collect).join("")).replaceAll(/\s+/g, " ").trim();
}

const label = (node: Node): string => node.attributes.get("aria-label") ?? words(node);

type Values = Record<string, string | boolean | string[]>;

/** A page as a person without scripts uses it: only forms, fields, buttons and links that are really on it work. */
export class Page {
  readonly status: number;
  /** Where the last redirect led, or the address that was asked for. */
  readonly path: string;
  readonly #root: Node;

  private constructor(status: number, path: string, root: Node) {
    this.status = status;
    this.path = path;
    this.#root = root;
  }

  static async from(response: Response, path: string): Promise<Page> {
    const next = response.headers.get("location");
    if (next !== null) {
      // Only this status makes every browser continue with GET, so reloading does not send the form again.
      if (response.status !== 303) throw new Error(`${path} redirects with status ${response.status}.`);
      return Page.open(next);
    }
    return new Page(response.status, path, await parse(response));
  }

  static async open(path: string, options: Options = {}): Promise<Page> {
    return Page.from(await adminGet(path, options), path);
  }

  get text(): string {
    return words(this.#root);
  }

  /** The one element with this tag for which the test is true. */
  #only(tag: string, what: string, matches: (node: Node) => boolean): Node {
    const found = all(this.#root, tag).filter(matches);
    if (found.length !== 1) throw new Error(`${this.path} has ${found.length} of: ${what}`);
    return found[0]!;
  }

  follow(link: string): Promise<Page> {
    return Page.open(this.#only("a", `link ${link}`, (node) => label(node) === link).attributes.get("href") ?? "");
  }

  /** The current link of a group, such as the tab that is open. */
  current(group: string): string {
    const nav = this.#only("nav", `group ${group}`, (node) => node.attributes.get("aria-label") === group);
    return all(nav, "a")
      .filter((node) => node.attributes.has("aria-current"))
      .map(words)
      .join();
  }

  message(): string {
    return words(this.#only("p", "message", (node) => node.attributes.has("role")));
  }

  /** The body rows of the tables with this class, caption or first heading, each as the texts of its cells. */
  rows(table: string): string[][] {
    const found = all(this.#root, "table").filter((node) => {
      const [title] = [...all(node, "caption"), ...all(node, "th")];
      return node.attributes.get("class") === table || (title !== undefined && words(title) === table);
    });
    if (found.length === 0) throw new Error(`${this.path} has no table ${table}.`);
    return found
      .flatMap((node) => all(node, "tr"))
      .map((row) => all(row, "td").map(words))
      .filter((cells) => cells.length > 0);
  }

  /** The texts of every element with this class. */
  each(tag: string, name: string): string[] {
    return all(this.#root, tag)
      .filter((node) => (node.attributes.get("class") ?? "").split(" ").includes(name))
      .map(words);
  }

  attribute(tag: string, name: string): string[] {
    return all(this.#root, tag).flatMap((node) => node.attributes.get(name) ?? []);
  }

  #form(button: string): { form: Node; pressed: Node } {
    const pressed = this.#only(
      "button",
      `button ${button}`,
      (node) => node.attributes.get("type") === "submit" && label(node) === button,
    );
    let form = pressed.parent;
    while (form && form.tag !== "form") form = form.parent;
    if (!form) throw new Error(`The button ${button} is outside a form.`);
    return { form, pressed };
  }

  /** What the form with this button would send, after filling in some of its fields. */
  fields(button: string, values: Values = {}): [string, string][] {
    const { form, pressed } = this.#form(button);
    const unused = new Set(Object.keys(values));
    const sent: [string, string][] = [];
    for (const field of ["input", "select", "textarea"].flatMap((tag) => all(form, tag))) {
      const name = field.attributes.get("name");
      if (name === undefined) continue;
      const type = field.attributes.get("type") ?? "text";
      const own = field.attributes.get("value");
      const wanted = values[name];
      if (wanted !== undefined && type === "hidden") throw new Error(`Nobody can type into the hidden field ${name}.`);
      if (type === "checkbox" || type === "radio") {
        const value = own ?? "on";
        const chosen =
          wanted === undefined
            ? field.attributes.has("checked")
            : typeof wanted === "boolean"
              ? wanted
              : wanted.includes(value);
        if (chosen) sent.push([name, value]);
        if (chosen || typeof wanted === "boolean") unused.delete(name);
      } else if (field.tag === "select") {
        const options = all(field, "option");
        const option =
          wanted === undefined
            ? (options.find((one) => one.attributes.has("selected")) ?? options[0])
            : options.find((one) => words(one) === wanted);
        if (!option) throw new Error(`${name} does not offer ${String(wanted)}.`);
        sent.push([name, option.attributes.get("value") ?? words(option)]);
        unused.delete(name);
      } else {
        const typed =
          field.tag === "textarea"
            ? decode(field.children.filter((child) => typeof child === "string").join(""))
            : (own ?? "");
        sent.push([name, typeof wanted === "string" ? wanted : typed]);
        unused.delete(name);
      }
    }
    if (unused.size > 0) throw new Error(`${this.path} has no field for ${[...unused].join()}.`);
    const name = pressed.attributes.get("name");
    if (name !== undefined) sent.push([name, pressed.attributes.get("value") ?? ""]);
    return sent;
  }

  /** The longest text each field of the form with this button takes, for fields that have a limit. */
  limits(button: string): Record<string, string> {
    const { form } = this.#form(button);
    const fields = ["input", "textarea"].flatMap((tag) => all(form, tag)).map((field) => field.attributes);
    return Object.fromEntries(
      fields.flatMap((field) => (field.has("maxlength") ? [[field.get("name") ?? "", field.get("maxlength")!]] : [])),
    );
  }

  /** Fills in the form that has this button, presses it, and goes where that leads. */
  async press(button: string, values: Values = {}, options: Options = {}): Promise<Page> {
    const { form } = this.#form(button);
    const sent = this.fields(button, values);
    const { pathname } = new URL(form.attributes.get("action") ?? this.path, ADMIN);
    if (form.attributes.get("method") === "get")
      return Page.open(`${pathname}?${new URLSearchParams(sent).toString()}`, options);
    return Page.from(await adminPost(pathname, sent, options), pathname);
  }
}
