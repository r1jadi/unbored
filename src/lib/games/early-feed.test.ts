import { afterEach, describe, expect, it, vi } from "vitest";

import { feedBootScript, fetchGames, MAX_PAGE_SIZE } from "@/lib/games/catalog";

const page = { items: [{ slug: "stack-10", title: "Stack 10" }], nextCursor: null };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>)["__unboredFeed"];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the feed's early first page", () => {
  it("is started by the head script, and the first feed read takes it", async () => {
    const spy = vi.fn(async () => json(page));
    vi.stubGlobal("fetch", spy);

    new Function(feedBootScript())();
    // The router runs head scripts again on mount; the request is not repeated.
    new Function(feedBootScript())();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String((spy.mock.calls[0] as unknown[])[0])).toContain(`/games?limit=${MAX_PAGE_SIZE}`);

    expect(String((spy.mock.calls[0] as unknown[])[0])).toContain("sort=latest");

    // The feed asks with sort=latest, the offline copy without: both share it.
    const list = await fetchGames({ limit: MAX_PAGE_SIZE, sort: "latest" });
    expect(list.items.map((game) => game.slug)).toEqual(["stack-10"]);
    await fetchGames({ limit: MAX_PAGE_SIZE });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("is left alone by any other read", async () => {
    const spy = vi.fn(async () => json(page));
    vi.stubGlobal("fetch", spy);
    new Function(feedBootScript())();

    await fetchGames({ limit: MAX_PAGE_SIZE, category: "puzzle" });
    expect(spy).toHaveBeenCalledTimes(2);
    expect((window as unknown as Record<string, unknown>)["__unboredFeed"]).toBeDefined();
  });

  it("falls back to a normal request when the early one failed", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => (++calls === 1 ? json({ error: { code: "x" } }, 503) : json(page))),
    );
    new Function(feedBootScript())();

    const list = await fetchGames({ limit: MAX_PAGE_SIZE, sort: "latest" });
    expect(list.items).toHaveLength(1);
    expect(calls).toBeGreaterThan(1);
  });

  it("does nothing on screens that don't open on the feed", () => {
    const spy = vi.fn(async () => json(page));
    vi.stubGlobal("fetch", spy);
    window.history.pushState({}, "", "/settings");
    new Function(feedBootScript())();
    window.history.pushState({}, "", "/");
    expect(spy).not.toHaveBeenCalled();
  });
});
