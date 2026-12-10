import { describe, expect, test } from "vitest";
import type { ConvexReactClient } from "convex/react";
import { errorMessage, registerClient, startTailor, updateResume } from "@/lib/store";
import { sizeAt } from "@/lib/size";
import type { Resume } from "@/lib/types";

/*
 * What the resumes list shows the moment a change is made, before the server answers. It must
 * match what the server will say, or the list jumps and snaps back.
 */

const at = (id: string, updatedAt: number) => ({ id, title: id, updatedAt }) as unknown as Resume;

/** The list as it looks right after `updateResume`, from its optimistic update. */
function listAfter(list: Resume[], ...change: Parameters<typeof updateResume>) {
  let shown = list;
  const store = { getQuery: () => list, setQuery: (_q: unknown, _a: unknown, next: Resume[]) => (shown = next) };
  registerClient({
    mutation: (_fn: unknown, _args: unknown, opts: { optimisticUpdate: (s: typeof store) => void }) => {
      opts.optimisticUpdate(store);
      return Promise.resolve(null);
    },
  } as unknown as ConvexReactClient);
  void updateResume(...change);
  return shown.map((r) => r.id);
}

describe("the resumes list, the moment a resume changes", () => {
  const list = [at("newer", 2_000), at("older", 1_000)];

  test("an edit moves the resume to the top", () => {
    expect(listAfter(list, "older", { title: "Renamed" })).toEqual(["older", "newer"]);
  });

  test("the size fitting found isn't an edit: the resume keeps its place", () => {
    expect(listAfter(list, "older", { size: sizeAt(-1) })).toEqual(["newer", "older"]);
  });
});

describe("starting AI", () => {
  const answering = (answer: unknown) => registerClient({ mutation: () => Promise.resolve(answer) } as unknown as ConvexReactClient);

  test("a refusal comes back as the page's usual \"couldn't start\" error, with the server's reason", async () => {
    answering({ refused: "AI is already working on this resume." });
    const err = await startTailor("r1").catch((e: unknown) => e);
    expect(errorMessage(err, "Couldn't start AI.")).toBe("AI is already working on this resume.");
  });

  test("other answers pass through", async () => {
    answering("plan");
    expect(await startTailor("r1")).toBe("plan");
  });
});

