/**
 * One game's board: its types, the read, and the query a route prefetches.
 *
 * Kept apart from `sessions.ts` on purpose. That module carries every game's run
 * engine, and the pages that only show a board (a game's page, the boards, the
 * prefetches every page loads) must not download all of them to do it.
 * `sessions.ts` re-exports everything here, so existing imports keep working.
 */

import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

import { ApiError, apiFetch } from "@/lib/api/client";
import { getAccessToken, getSessionUserId } from "@/lib/auth/session";
import { getQueryClient } from "@/lib/query";
import { t } from "@/lib/settings/language";
import { deviceTimeZone } from "@/lib/time-zone";

/** The contract's board paging and windows. */
export const DEFAULT_BOARD_SIZE = 20;
export type BoardScope = "global" | "friends";
/** `week` is the last seven days; `this-week` the calendar week from Monday 00:00 UTC. */
export type BoardPeriod = "all" | "day" | "week" | "this-week";

/** One row of a board. The caller's own row is returned separately, as `me`. */
export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
  achievedAt: string | null;
  plays: number;
};

/** The caller's own place on the board they asked for. */
export type Standing = {
  rank: number;
  score: number;
  achievedAt: string | null;
  plays: number;
};

export type Leaderboard = {
  gameSlug: string;
  scope: BoardScope;
  period: BoardPeriod;
  entries: LeaderboardEntry[];
  hasMore: boolean;
  /** Null for an anonymous caller, and for one with no scored run in the window. */
  me: Standing | null;
};

const boardRoute = (slug: string) => `/games/${encodeURIComponent(slug)}/leaderboard`;

/**
 * Reads one game's persisted ranking.
 *
 * The period is turned into the same window the server would compute; the board is
 * public, and a token only adds the caller's own standing to the same response.
 */
export function fetchLeaderboard(
  gameSlug: string,
  query: { scope?: BoardScope; period?: BoardPeriod; limit?: number; offset?: number } = {},
  options: { signal?: AbortSignal } = {},
): Promise<Leaderboard> {
  const token = getAccessToken();
  return apiFetch<Leaderboard>(boardRoute(gameSlug), {
    query: {
      scope: query.scope,
      period: query.period,
      limit: query.limit,
      offset: query.offset,
      // "This week" starts at Monday midnight on this device's clock.
      timeZone: query.period === "this-week" ? deviceTimeZone() : undefined,
    },
    token,
    signal: options.signal,
  });
}

/** One game's board, for `useLeaderboard` and for a route that prefetches it. */
export function leaderboardQuery(
  gameSlug: string,
  query: { scope?: BoardScope; period?: BoardPeriod; limit?: number } = {},
) {
  const scope = query.scope ?? "global";
  const period = query.period ?? "all";
  const limit = query.limit ?? DEFAULT_BOARD_SIZE;
  return queryOptions({
    // The response carries the caller's own standing, so the viewer is part of the key.
    queryKey: ["leaderboard", gameSlug, scope, period, limit, getSessionUserId() ?? null] as const,
    queryFn: ({ signal }) => fetchLeaderboard(gameSlug, { scope, period, limit }, { signal }),
    // A score just recorded should show up on the next visit, not a minute later.
    staleTime: 10_000,
  });
}

/**
 * The message to show a person when a session or board call fails.
 *
 * The API writes messages that are safe to display — "That run expired before it
 * was submitted. Start a new one." — so they are passed through. Anything else is a
 * transport failure or a bug and gets a generic sentence rather than a detail.
 */
export function playErrorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : t("Something went wrong. Please try again.");
}

export type LeaderboardState =
  | { status: "loading" }
  | { status: "ready"; board: Leaderboard }
  | { status: "error"; error: ApiError };

/**
 * Reads one game's board.
 *
 * A board with no scores is `ready` and empty — an answer, not an error — and the
 * screen renders its empty state from that. There is no cached board to fall back
 * to, so a failed read is reported as a failure.
 */
export function useLeaderboard(
  gameSlug: string,
  query: { scope?: BoardScope; period?: BoardPeriod; limit?: number } = {},
): LeaderboardState & { retry: () => void } {
  const board = useQuery(
    {
      ...leaderboardQuery(gameSlug, query),
      // No slug, no board: a caller that has nothing to show yet asks for nothing.
      enabled: gameSlug !== "",
    },
    getQueryClient(),
  );
  const { refetch } = board;
  const retry = useCallback(() => void refetch(), [refetch]);

  if (board.data !== undefined) return { status: "ready", board: board.data, retry };
  if (board.isError)
    return {
      status: "error",
      error:
        board.error instanceof ApiError ? board.error : new ApiError(playErrorMessage(board.error)),
      retry,
    };
  return { status: "loading", retry };
}
