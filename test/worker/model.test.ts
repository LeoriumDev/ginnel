import { env } from "cloudflare:workers";
import fc from "fast-check";
import { applyD1Migrations, reset } from "cloudflare:test";
import { expect, test } from "vitest";
import { adminPost, edit, open, row, setState } from "../support/site.ts";

interface Expected {
  id: string;
  url: string;
  state: string;
}

const name = fc.constantFrom("a", "b", "c", "d/e");
const step = fc.oneof(
  fc.record({ do: fc.constant("create" as const), name }),
  fc.record({ do: fc.constant("rename" as const), name, to: name }),
  fc.record({ do: fc.constant("edit" as const), name }),
  fc.record({ do: fc.constant("state" as const), name, state: fc.constantFrom("active", "deleted", "blocked") }),
);

// The model is a plain map from every name ever used to its link. Whatever happens, visitors must see the same.
test("any order of creating, renaming, editing, deleting and blocking behaves like the simple model", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 14 }), async (steps) => {
      await reset();
      await applyD1Migrations(env.DB, env.MIGRATIONS);
      const model = new Map<string, Expected>();
      let counter = 0;
      for (const action of steps) {
        const known = model.get(action.name);
        const url = `https://example.com/${counter++}`;
        if (action.do === "create") {
          const id = crypto.randomUUID();
          const answer = await adminPost("/links", {
            link_id: id,
            change_id: crypto.randomUUID(),
            name: action.name,
            url,
            note: "",
          });
          expect(answer.status).toBe(known ? 409 : 303);
          if (!known) model.set(action.name, { id, url, state: "active" });
        } else if (known) {
          const link = await row(known.id);
          if (action.do === "edit") {
            expect((await edit(link, { url })).status).toBe(303);
            known.url = url;
          } else if (action.do === "state") {
            expect((await setState(link, action.state)).status).toBe(303);
            known.state = action.state;
          } else {
            const owner = model.get(action.to);
            const free = owner === undefined || owner === known;
            expect((await edit(link, { name: action.to })).status).toBe(free ? 303 : 409);
            if (free) model.set(action.to, known);
          }
        }
      }
      for (const wanted of ["a", "b", "c", "d/e"]) {
        const link = model.get(wanted);
        const response = await open(`/${wanted}`);
        const expected = { active: 302, deleted: 404, blocked: 410 }[link?.state ?? "deleted"];
        expect(response.status).toBe(expected);
        expect(response.headers.get("location")).toBe(link?.state === "active" ? link.url : null);
      }
    }),
    { numRuns: 60 },
  );
}, 60_000);
